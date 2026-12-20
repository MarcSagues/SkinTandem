import json
from playwright.sync_api import sync_playwright
out={}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",headless=True,args=["--no-sandbox"])
    for w,h in ((1440,920),(375,812)):
        pg=b.new_page(viewport={"width":w,"height":h});errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.goto("http://127.0.0.1:3000");pg.get_by_role("button",name="Alice",exact=False).first.click()
        pg.get_by_role("heading",name="Market",exact=True).wait_for()
        if w<700: pg.locator(".mobile-nav").get_by_role("button",name="Inventory").click()
        else: pg.get_by_role("navigation",name="Primary").get_by_role("button",name="Inventory").click()
        pg.get_by_role("heading",name="Inventory",exact=True).wait_for();pg.wait_for_timeout(800)
        out[w]={"stats":[s.inner_text().replace('\n',' | ') for s in pg.locator(".invstats .stat").all()],"vulcan_price":pg.locator("article,div").filter(has_text="Vulcan").locator(".no-price").first.inner_text(),"errors":errs}
        pg.locator(".invstats").screenshot(path=f"stats-{w}.png")
print(json.dumps(out,indent=1,ensure_ascii=False))
