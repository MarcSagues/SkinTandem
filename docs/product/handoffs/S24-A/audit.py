"""S24-A audit: Any / Any knife / Any glove requests, matching in both directions, Make offer prefill at 1440 and 375 px.
Demo data only (fictional). Requires a fresh demo database (API on :4000, web on :3000)."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

WEB = os.environ.get("URL", "http://127.0.0.1:3000"); API = os.environ.get("API", "http://127.0.0.1:4000/api/v1")
OUT = Path(os.environ.get("OUT", "s24a-shots")); OUT.mkdir(parents=True, exist_ok=True)
TARGETS = {"Any skin": {"kind": "any"}, "Any knife": {"kind": "category", "category": "knife"}, "Any glove": {"kind": "category", "category": "glove"}}

def demo_session(p, actor):
    ctx = p.request.new_context(extra_http_headers={"origin": WEB})
    r = ctx.post(API + "/auth/demo", data={"actor": actor}); assert r.ok, (r.status, r.text())
    token = r.json()["csrfToken"]; ctx.dispose()
    # Same cookie jar is needed: re-create with the session cookie and CSRF header on every call.
    cookie = [c for c in r.headers_array if c["name"].lower() == "set-cookie"][0]["value"].split(";")[0]
    return p.request.new_context(extra_http_headers={"origin": WEB, "x-csrf-token": token, "cookie": cookie}), token

def nav(page, width, tab):
    if width < 700: page.locator("nav.mobile-nav").get_by_role("button", name=tab).click()
    else: page.get_by_role("navigation", name="Primary").get_by_role("button", name=tab, exact=True).click()

def room_items(page):
    """Titles in the draft room: 'You offer' and 'You receive' columns."""
    page.get_by_role("heading", name="You offer").wait_for()
    page.wait_for_timeout(1200)
    cols = {}
    for side in ("You offer", "You receive"):
        col = page.locator("section.tradecol").filter(has=page.get_by_role("heading", name=side))
        cols[side] = sorted({t.strip() for t in col.locator("strong, h3").all_inner_texts() if "|" in t})
    return cols

report = {"setup": {}}
with sync_playwright() as p:
    # Alice creates one request per broad target, offering her Karambit (listed, tradable).
    alice, csrf = demo_session(p, "alice")
    for label, target in TARGETS.items():
        r = alice.post(API + "/requests", headers={"x-csrf-token": csrf}, data={"target": target, "offeredAssetIds": ["a-knife"], "wear": None, "phase": None, "maxFloat": 1, "tolerance": 10})
        report["setup"][label] = r.status
    # API view of both directions.
    reqs = alice.get(API + "/requests").json()
    report["api_alice_matches"] = {}
    for r in reqs:
        m = alice.get(API + f"/requests/{r['id']}/matches").json()
        label = "Any skin" if r["target_kind"] == "any" else "Any " + r["target_category"]
        report["api_alice_matches"][label] = {"matches": [(x["id"], x["category"], x["twoWayMatch"]) for x in m["matches"]], "near": [(x["id"], round(x["deltaPercentage"], 1)) for x in m["nearMatches"]]}
    report["api_alice_community"] = [(r["owner_id"], r["target_kind"], r["target_category"], r["canFulfill"], r["fulfillAssetIds"], [a["id"] for a in r["offeredAssets"]]) for r in alice.get(API + "/requests/community").json()]
    bob, bcsrf = demo_session(p, "bob")
    report["api_bob_community"] = [(r["owner_id"], "Any skin" if r["target_kind"] == "any" else "Any " + str(r["target_category"]), r["canFulfill"], r["fulfillAssetIds"]) for r in bob.get(API + "/requests/community").json()]
    breq = bob.get(API + "/requests").json()[0]
    bm = bob.get(API + f"/requests/{breq['id']}/matches").json()
    report["api_bob_matches"] = {"matches": [(x["id"], x["twoWayMatch"]) for x in bm["matches"]], "near": [x["id"] for x in bm["nearMatches"]]}

    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for width, height in ((1440, 920), (375, 812)):
        res = report[str(width)] = {}
        ctx = browser.new_context(viewport={"width": width, "height": height})
        page = ctx.new_page(); page.set_default_timeout(15000)
        errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(WEB); page.get_by_role("button", name="Alice", exact=False).first.click()
        page.get_by_role("heading", name="Market", exact=True).wait_for()
        # Own requests: select each, read matches, Make offer on the first match.
        for label in TARGETS:
            nav(page, width, "Looking for"); page.get_by_role("heading", name="Looking for").wait_for()
            page.locator("button.lf-request-select").filter(has_text=label).first.click()
            page.wait_for_function("()=>!document.body.innerText.includes('Finding matches')")
            page.wait_for_timeout(500)
            rows = page.locator("article.lf-match-row")
            seen = [{"title": r.locator(".lf-detail strong").inner_text(), "twoWay": r.locator(".lf-badge.lf-good").count() > 0, "outside": r.locator(".lf-badge.lf-neutral").count() > 0} for r in rows.all()]
            entry = {"rows": seen}
            if label == "Any glove": page.screenshot(path=str(OUT / f"{width}-own-{label.replace(' ', '-')}.png"))
            first = rows.filter(has=page.get_by_role("button", name="Make offer")).first
            if first.count():
                expected = first.locator(".lf-detail strong").inner_text()
                btn = first.get_by_role("button", name="Make offer"); btn.scroll_into_view_if_needed()
                box = btn.bounding_box(); entry["button_in_viewport"] = 0 <= box["x"] and box["x"] + box["width"] <= width
                btn.click()
                entry["expected_receive"] = expected; entry["room"] = room_items(page)
                page.screenshot(path=str(OUT / f"{width}-room-{label.replace(' ', '-')}.png"))
                page.get_by_role("button", name="← Back").click()
            res[label] = entry
        # Community: Bob wants Any knife and offers his Sport Gloves; Alice can fulfill with her Karambit.
        nav(page, width, "Looking for"); page.get_by_role("button", name="Community requests").click()
        row = page.locator("article.lf-community-row").filter(has_text="Any knife").first; row.wait_for()
        res["community"] = {"text": row.inner_text().replace("\n", " | "), "fulfill_badge": row.locator(".lf-badge.lf-good").count() > 0}
        page.screenshot(path=str(OUT / f"{width}-community.png"))
        row.get_by_role("button", name="Make offer").click()
        res["community"]["room"] = room_items(page)
        page.screenshot(path=str(OUT / f"{width}-room-community.png"))
        res["errors"] = errors
        ctx.close()
    browser.close()
json.dump(report, sys.stdout, indent=1, ensure_ascii=False)
