"""S24-A: an 'Any rifle' request (accepted by the API) keeps its category after Edit → Save in the UI (375 px)."""
import json, os, sys
from playwright.sync_api import sync_playwright
WEB=os.environ.get("URL","http://127.0.0.1:3000");API=os.environ.get("API","http://127.0.0.1:4000/api/v1")
with sync_playwright() as p:
    c=p.request.new_context(extra_http_headers={"origin":WEB});r=c.post(API+"/auth/demo",data={"actor":"alice"});tok=r.json()["csrfToken"]
    ck=[h for h in r.headers_array if h["name"].lower()=="set-cookie"][0]["value"].split(";")[0]
    a=p.request.new_context(extra_http_headers={"origin":WEB,"x-csrf-token":tok,"cookie":ck})
    rid=a.post(API+"/requests",data={"target":{"kind":"category","category":"rifle"},"offeredAssetIds":["a-vulcan"],"wear":None,"phase":None,"maxFloat":1,"tolerance":10}).json()["id"]
    b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),headless=True,args=["--no-sandbox"])
    pg=b.new_page(viewport={"width":375,"height":812});errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto(WEB);pg.get_by_role("button",name="Alice",exact=False).first.click();pg.get_by_role("heading",name="Market",exact=True).wait_for()
    pg.locator("nav.mobile-nav").get_by_role("button",name="Looking for").click()
    row=pg.locator("article.lf-request-row").filter(has_text="Any rifle").first;row.get_by_role("button",name="Edit").click()
    form=pg.get_by_role("region",name="Edit request");form.wait_for()
    out={"selected_text":form.get_by_text("Selected: Any rifle").count()>0,"chips_pressed":[x.inner_text() for x in form.locator(".lf-chip[aria-pressed=true]").all()]}
    pg.screenshot(path=os.environ.get("OUT","shots")+"/375-edit-any-rifle.png")
    form.get_by_role("button",name="Save request").click();pg.wait_for_timeout(1500)
    saved=[x for x in a.get(API+"/requests").json() if x["id"]==rid][0]
    out.update({"after_save":[saved["target_kind"],saved["target_category"]],"errors":errs})
    print(json.dumps(out))
