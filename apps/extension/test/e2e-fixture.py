"""SkinTandem Helper · end-to-end check against a SYNTHETIC Steam page (test/fixture/tradeoffer.html).

Loads the unpacked extension in Chromium and intercepts every request, so nothing reaches Steam or the network.
Run: python3 apps/extension/test/e2e-fixture.py   (needs: pip install playwright && playwright install chromium)
A pass shows the helper's own logic; it does not prove it works on the real Steam page (that needs a real account).
"""
import base64, json, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright

EXT = pathlib.Path(__file__).resolve().parents[1]
FIXTURE = (EXT / 'test/fixture/tradeoffer.html').read_text()
OFFERS = (EXT / 'test/fixture/tradeoffers.html').read_text()
VERSION = __import__('json').loads((EXT / 'manifest.json').read_text())['version']
ORIGIN = 'https://skintandem.com'

def frag(give, receive):
    d = {'v': 1, 'trade': 't-fixture', 'code': 'ST-FIXTURE1', 'origin': ORIGIN, 'give': give, 'receive': receive}
    return '#skintandem=' + base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')

def open_from_site(ctx, url):
    """Press a real link on the (synthetic) SkinTandem page, as a user does, and return the Steam tab it opens."""
    site = ctx.new_page(); site.goto(ORIGIN + '/trades/t-fixture'); site.wait_for_timeout(300)
    site.evaluate("u => { const a = document.createElement('a'); a.id = 'go'; a.href = u; a.target = '_blank'; a.textContent = 'Open trade offer on Steam'; document.body.append(a) }", url)
    with ctx.expect_page() as opened: site.click('#go')
    page = opened.value; page.wait_for_load_state(); page.wait_for_timeout(300); site.close()
    return page

with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
    ctx = p.chromium.launch_persistent_context(profile, channel='chromium', headless=True, args=[
        f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-sandbox'])
    sent = []
    def route(r):
        url = r.request.url
        if url.startswith('https://steamcommunity.com/tradeoffer/new/send'):
            sent.append(url); return r.fulfill(status=200, content_type='application/json', body='{"tradeofferid":"5550001","needs_mobile_confirmation":true}')
        if url.startswith('https://steamcommunity.com/id/fixture/tradeoffers'):
            return r.fulfill(status=200, content_type='text/html', body=OFFERS)
        if url.startswith('https://steamcommunity.com/tradeoffer/new/'):
            return r.fulfill(status=200, content_type='text/html', body=FIXTURE)
        if url.startswith(ORIGIN):
            return r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>site</title><p>site</p>')
        return r.abort()
    ctx.route('**/*', route)
    ok = True
    def check(cond, label):
        global ok
        print(('PASS ' if cond else 'FAIL ') + label); ok = ok and cond

    # 1. The site sees the helper.
    pg = ctx.new_page(); pg.goto(ORIGIN + '/trades/t-fixture'); pg.wait_for_timeout(500)
    check(pg.evaluate("document.documentElement.getAttribute('data-skintandem-extension')") == VERSION, 'site detects the helper (data-skintandem-extension)')

    # 2. Without the fragment, the helper stays out of Steam's page.
    pg.goto('https://steamcommunity.com/tradeoffer/new/?partner=1&token=x'); pg.wait_for_timeout(800)
    check(pg.locator('#skintandem-helper').count() == 0, 'no panel on a trade window not opened from SkinTandem')

    # 3. Opened from SkinTandem: the agreed items are added by themselves on both sides, note filled (S15-E).
    pg = open_from_site(ctx, 'https://steamcommunity.com/tradeoffer/new/?partner=1&token=x3' + frag(['1000001', '1000003'], ['2000002']))
    pg.locator('#skintandem-helper').wait_for(state='attached', timeout=5000)
    check(pg.evaluate('g_moves.length') == 0, 'panel shown; waits for Steam to start and load both inventories')
    check(not pg.locator('#skintandem-helper .report').is_visible(), 'no report button before an offer exists')
    pg.wait_for_function('g_moves.length === 3', timeout=10000); pg.locator('#skintandem-helper').get_by_text('3 agreed items added').wait_for(timeout=5000)
    check(pg.evaluate('g_loads') == 2, 'each inventory asked for once')
    check(not pg.locator('#skintandem-helper .select').is_visible(), 'nothing left to press in the panel')
    check(sorted(pg.evaluate('g_moves')) == ['item730_2_1000001', 'item730_2_1000003', 'item730_2_2000002'], 'exactly the agreed items moved')
    check(pg.locator('#trade_offer_note').input_value() == 'SkinTandem trade ST-FIXTURE1', 'offer message carries the trade code')
    check(len(sent) == 0, 'the helper did not send the offer')
    msg = pg.locator('#skintandem-helper').get_by_role('status').inner_text()
    check('3 agreed items added' in msg, 'panel confirms the selection: ' + msg)

    # 4. The user presses Send (fixture button): the helper shows the offer number and a link back to the trade room.
    pg.click('#fixture_send'); pg.wait_for_timeout(600)
    report = pg.locator('#skintandem-helper').get_by_role('button', name='Report offer 5550001 to SkinTandem')
    check(report.is_visible(), 'offer number captured after the user sends')
    with ctx.expect_page() as newp: report.click()
    back = newp.value; back.wait_for_load_state()
    check(back.url == ORIGIN + '/trades/t-fixture#steamOffer=5550001', 'report opens the trade room with the offer number: ' + back.url)

    # 5. Fail closed: an agreed item that is not in their inventory → nothing is moved.
    pg2 = open_from_site(ctx, 'https://steamcommunity.com/tradeoffer/new/?partner=1&token=x5' + frag(['1000001'], ['2999999']))
    pg2.locator('#skintandem-helper').get_by_text('was not found').wait_for(timeout=30000)  # the helper waits up to 20 s for Steam to load
    check(pg2.evaluate('g_moves.length') == 0, 'missing item: nothing added (fail closed): ' + pg2.locator('#skintandem-helper').get_by_role('status').inner_text())

    check(pg2.locator('#skintandem-helper').get_by_role('button', name='Try again').is_visible(), 'a failure can be retried')
    # 6. Foreign origin in the fragment → silent.
    bad = base64.urlsafe_b64encode(json.dumps({'v': 1, 'trade': 't', 'code': 'ST-ABCDEFGH', 'origin': 'https://evil.example', 'give': ['1000001'], 'receive': []}).encode()).decode().rstrip('=')
    pg2.goto('https://steamcommunity.com/tradeoffer/new/?partner=1&token=y#skintandem=' + bad); pg2.wait_for_timeout(800)
    check(pg2.locator('#skintandem-helper').count() == 0, 'fragment for another site is ignored')
    # 6b. S15-C: a forged link (never pressed on SkinTandem), and the same trade redirected to another account → warning, no panel.
    for label, url in (('forged link', '?partner=9&token=evil' + frag(['1000001'], ['2000001'])), ('same items, another recipient', '?partner=9&token=x3' + frag(['1000001', '1000003'], ['2000002']))):
        f = ctx.new_page(); f.goto('https://steamcommunity.com/tradeoffer/new/' + url); f.wait_for_timeout(4500)
        check(f.locator('#skintandem-helper').count() == 0 and f.locator('#skintandem-helper-warning').count() == 1 and f.evaluate('g_moves.length') == 0, label + ': warned, nothing selected')
        f.close()
    # 7. Phase 3: the offers page notes SkinTandem offers (by code in the message, or by the offer id remembered at
    #    step 4) and the site receives them when it asks; unrelated offers are ignored.
    pg3 = ctx.new_page(); pg3.goto('https://steamcommunity.com/id/fixture/tradeoffers/'); pg3.wait_for_timeout(1200)
    site = ctx.new_page(); site.goto(ORIGIN + '/trades'); site.wait_for_timeout(400)
    got = site.evaluate('''() => new Promise(res => { addEventListener('message', e => { if (e.data && e.data.source === 'skintandem-ext' && e.data.type === 'OBSERVATIONS') res(e.data.items) });
      postMessage({source:'skintandem-web',type:'GET_OBSERVATIONS'}, location.origin) })''')
    pairs = sorted((x['offerId'], x['code'], x['state']) for x in got)
    check(pairs == [('5550001', 'ST-FIXTURE1', 'ACCEPTED'), ('5550002', 'ST-FIXTURE2', 'ACTIVE')], 'site receives the noted offers: ' + str(pairs))
    site.evaluate('items => postMessage({source:"skintandem-web",type:"OBSERVATIONS_ACK",items}, location.origin)', got); site.wait_for_timeout(400)
    left = site.evaluate('''() => new Promise(res => { addEventListener('message', e => { if (e.data && e.data.type === 'OBSERVATIONS') res(e.data.items) });
      postMessage({source:'skintandem-web',type:'GET_OBSERVATIONS'}, location.origin) })''')
    check(left == [], 'acknowledged sightings are dropped')
    ctx.close()
print('E2E fixture: ' + ('all passed' if ok else 'FAILED'))
sys.exit(0 if ok else 1)
