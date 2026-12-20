"""S10-A audit (run: see README in docs/product/handoffs/S10-A.md)

S10-A audit: artwork overlays vs the inspect/zoom buttons, zoom, and focus return. Fictional data only."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = os.environ.get("URL", "http://127.0.0.1:3000")
OUT = Path(os.environ.get("OUT", "s10a-shots")); OUT.mkdir(parents=True, exist_ok=True)
TAG = os.environ.get("TAG", "before")
CASES = {"four-plus-charm": "Sticker · Fictional Holo", "five": "Sticker · Fictional Echo", "none": None}

def overlap(a, b):
    if not a or not b: return 0
    w = min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"])
    h = min(a["y"] + a["height"], b["y"] + b["height"]) - max(a["y"], b["y"])
    return max(0, w) * max(0, h)

def card(page, case):
    sel = CASES[case]
    cards = page.locator("article.item")
    if sel:
        return cards.filter(has=page.get_by_role("img", name=sel)).first
    # AK-47 | Redline without accessories (b-plain)
    return cards.filter(has_text="0.12000000").first

report = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for width, height in ((1440, 920), (375, 812)):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2 if width == 375 else 1)
        page = ctx.new_page(); page.set_default_timeout(15000)
        errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        page.get_by_role("button", name="Alice", exact=False).first.click()
        page.get_by_role("heading", name="Market", exact=True).wait_for()
        page.wait_for_timeout(1200)
        for case in CASES:
            c = card(page, case); c.evaluate("e=>e.scrollIntoView({block:'center'})"); page.wait_for_timeout(400)
            vis = c.locator(".itemvisual")
            art = vis.locator(".st-artwork")
            btn = vis.locator(".st-preview")
            r = {"artwork": art.count() > 0}
            vb, bb = vis.bounding_box(), btn.bounding_box()
            decals = [d.bounding_box() for d in vis.locator(".st-decal").all()]
            r["decals"] = len(decals)
            r["decal_px"] = sorted({round(d["width"]) for d in decals})
            r["decal_button_overlap_px2"] = round(sum(overlap(d, bb) for d in decals))
            r["decals_outside_card"] = sum(1 for d in decals if d["x"] < vb["x"] - 1 or d["x"] + d["width"] > vb["x"] + vb["width"] + 1 or d["y"] + d["height"] > vb["y"] + vb["height"] + 1)
            # Is the button actually clickable at its centre (topmost element)?
            r["button_hit"] = page.evaluate("([x,y])=>{const e=document.elementFromPoint(x,y);return !!e&&!!e.closest('.st-preview')}", [bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2])
            c.screenshot(path=str(OUT / f"{TAG}-{width}-card-{case}.png"))
            # Inspector
            btn.focus(); btn.click()
            dlg = page.locator("dialog.st-inspector"); dlg.wait_for()
            page.wait_for_function("()=>document.querySelector('.st-stage img')?.complete", timeout=8000)
            page.wait_for_timeout(400)
            stage = dlg.locator(".st-stage")
            zb = stage.locator(":scope > button")
            sd = [d.bounding_box() for d in stage.locator(".st-decal").all()]
            zbb = zb.bounding_box() if zb.count() else None
            sb = stage.bounding_box()
            r["stage_decal_px"] = sorted({round(d["width"]) for d in sd})
            r["stage_decal_zoom_overlap_px2"] = round(sum(overlap(d, zbb) for d in sd)) if zbb else None
            r["stage_decals_outside"] = sum(1 for d in sd if d["x"] + d["width"] > sb["x"] + sb["width"] + 1 or d["y"] + d["height"] > sb["y"] + sb["height"] + 1)
            r["zoom_button"] = zbb is not None
            dlg.screenshot(path=str(OUT / f"{TAG}-{width}-inspector-{case}.png"))
            if zbb:
                zb.click(); page.wait_for_timeout(300)
                st = page.evaluate("()=>{const s=document.querySelector('.st-stage');return {zoomed:s.classList.contains('is-zoomed'),sl:s.scrollLeft,st:s.scrollTop,sw:s.scrollWidth,cw:s.clientWidth,sh:s.scrollHeight,ch:s.clientHeight,focus:document.activeElement?.getAttribute('aria-label')}}")
                zb2 = stage.locator(":scope > button").bounding_box()
                st["button_in_view"] = bool(zb2) and zb2["y"] + zb2["height"] <= sb["y"] + sb["height"] + 1 and zb2["x"] + zb2["width"] <= sb["x"] + sb["width"] + 1
                r["zoom"] = st
                dlg.screenshot(path=str(OUT / f"{TAG}-{width}-inspector-{case}-zoom.png"))
                zb.click(); page.wait_for_timeout(200)
            # Close three ways, check focus each time
            focus = {}
            for how in ("escape", "close-button", "backdrop"):
                if how != "escape":
                    btn.click(); dlg.wait_for(); page.wait_for_timeout(250)
                if how == "escape": page.keyboard.press("Escape")
                elif how == "close-button": dlg.get_by_role("button", name="Close preview").click()
                else: page.mouse.click(3, 3)
                page.wait_for_timeout(350)
                focus[how] = page.evaluate("()=>({open:!!document.querySelector('dialog.st-inspector'),active:document.activeElement?.className||document.activeElement?.tagName,overflow:document.body.style.overflow})")
            r["close"] = focus
            report[f"{width}/{case}"] = r
        report[f"{width}/errors"] = errors
        if width == 1440: page.screenshot(path=str(OUT / f"{TAG}-{width}-market.png"))
        else: page.screenshot(path=str(OUT / f"{TAG}-{width}-market.png"), full_page=False)
        ctx.close()
    browser.close()
json.dump(report, sys.stdout, indent=1, ensure_ascii=False)
