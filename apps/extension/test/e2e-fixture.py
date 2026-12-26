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

    # 3. Opened from SkinTandem: nothing moves until the button is pressed; then the agreed items are added on both sides, note filled (S26-K).
    pg = open_from_site(ctx, 'https://steamcommunity.com/tradeoffer/new/?partner=1&token=x3' + frag(['1000001', '1000003'], ['2000002']))
    pg.locator('#skintandem-helper').wait_for(state='attached', timeout=5000)
    pg.wait_for_timeout(1500)
    check(pg.evaluate('g_moves.length') == 0, 'panel shown; nothing is added before the press')
    add = pg.locator('#skintandem-helper').get_by_role('button', name='Add the agreed items')
    check(add.is_visible(), 'the button to add them is there'); add.click()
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
    pg2.locator('#skintandem-helper').get_by_role('button', name='Add the agreed items').click()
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
    # 8. S16-D, S26-K: connected, it asks SkinTandem by itself and Steam only after a press. Network calls of the service worker are replaced by a synthetic SkinTandem and Steam.
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    sw.evaluate('''html => { globalThis.calls = []; globalThis.watching = [{code:'ST-FIXTURE1',side:'sent'}]; globalThis.done = []; globalThis.steam = 'ok'; globalThis.gone = false;
      const json = (o, status = 200) => new Response(JSON.stringify(o), {status});
      globalThis.fetch = async (url, o) => { calls.push({url: String(url), method: o.method || 'GET', credentials: o.credentials, auth: o.headers && o.headers.authorization, body: o.body ? JSON.parse(o.body) : null});
        if (String(url).startsWith('https://steamcommunity.com/')) { const r = new Response(html); Object.defineProperty(r, 'url', {value: steam === 'ok' ? 'https://steamcommunity.com/id/fixture/tradeoffers/' : 'https://steamcommunity.com/login/home/?goto=x'}); return r; }
        if (gone) return json({}, 401);
        if (String(url).includes('/extension/watch')) return json({items: String(url).endsWith('?look=1') ? watching : [], completed: done, nextMinutes: 15});
        return json({accepted: [], ignored: []}); } }''', OFFERS)
    ask = '''m => new Promise(res => { const on = e => { if (e.data && e.data.type === 'LINK') { removeEventListener('message', on); res(e.data) } }; addEventListener('message', on); postMessage({source:'skintandem-web', ...m}, location.origin) })'''
    first = site.evaluate(ask, {'type': 'LINK_STATUS'})
    check(first['on'] and first['account'] is None, 'not connected until the signed-in site connects it')
    link = site.evaluate(ask, {'type': 'LINK_CONNECT', 'token': 'T' * 43, 'account': 'user-1'})
    check(link['account'] == 'user-1' and 'T' * 43 not in json.dumps(link), 'connected; the key is never handed back to a page')
    site.wait_for_timeout(600); sw.evaluate('run()'); site.wait_for_timeout(400)
    check(not [c for c in sw.evaluate('calls') if 'steamcommunity.com' in c['url']], 'an agreed trade is pending and Steam is not touched by itself')
    pressed = site.evaluate(ask, {'type': 'CHECK_NOW'})
    check(pressed['canCheck'] and pressed['lastCheck']['result'] == 'OK' and pressed['lastCheck'].get('looked'), 'pressing "Check on Steam" looks once and says how it went')
    site.evaluate(ask, {'type': 'CHECK_NOW'})
    calls = sw.evaluate('calls')
    posts = [c for c in calls if c['method'] == 'POST']
    check(len(posts) == 1 and [(i['code'], i['offerId'], i['state']) for i in posts[0]['body']['items']] == [('ST-FIXTURE1', '5550001', 'ACCEPTED')], 'it reports only the watched offer: ' + str(posts[0]['body'] if posts else None))
    steam = [c for c in calls if 'steamcommunity.com' in c['url']]
    check([c['url'] for c in steam] == ['https://steamcommunity.com/my/tradeoffers/sent/?history=1'] and all(c['method'] == 'GET' and not c['auth'] for c in steam), 'one Steam page read, also when pressed twice in a row; our key never goes to Steam')
    check(all(c['credentials'] == 'omit' and c['auth'] == 'Bearer ' + 'T' * 43 for c in calls if 'steamcommunity.com' not in c['url']), 'SkinTandem gets only the limited key, no cookies')
    alarm = sw.evaluate("chrome.alarms.get('watch')")
    check(alarm['periodInMinutes'] == 15, 'asks SkinTandem every 15 minutes')
    sw.evaluate("calls.length = 0; run(true)"); ctx.pages[0].wait_for_timeout(300)
    check(not [c for c in sw.evaluate('calls') if c['method'] == 'POST'], 'the same state is not reported twice')
    sw.evaluate("globalThis.notices = []; chrome.notifications.create = (id, o) => { notices.push([id, o.message]) }; calls.length = 0; watching = []; done = [{id:'t-fixture',code:'ST-FIXTURE1',at:new Date(Date.now()+1000).toISOString()}, {id:'t-old',code:'ST-FIXTURE9',at:'2020-01-01T00:00:00.000Z'}]; run()"); ctx.pages[0].wait_for_timeout(500)
    check(not [c for c in sw.evaluate('calls') if 'steamcommunity.com' in c['url']], 'nothing pending: Steam is not touched')
    check(sw.evaluate('notices') == [['trade:t-fixture', 'Your trade ST-FIXTURE1 is done.']], 'desktop notice for the finished trade, not for old ones')
    sw.evaluate("watching = [{code:'ST-FIXTURE2',side:'received'}]; steam = 'out'; run(true)"); ctx.pages[0].wait_for_timeout(300)
    check(sw.evaluate("chrome.storage.local.get('lastCheck').then(x => x.lastCheck.result)") == 'STEAM_SIGNED_OUT', 'signed out of Steam: says so')
    # 9. ADR-022: only after the person turns it on does the timer look at Steam, every few minutes, and it says when the offer fails.
    site = ctx.new_page(); site.goto(ORIGIN + '/trades'); site.wait_for_timeout(400)
    on_steam = lambda: [c['url'] for c in sw.evaluate('calls') if 'steamcommunity.com' in c['url']]
    sw.evaluate("steam = 'ok'; done = []; notices.length = 0; watching = [{code:'ST-FIXTURE2',side:'received'}]; calls.length = 0; chrome.storage.local.set({reported: {}}).then(() => run())"); site.wait_for_timeout(500)
    check(not on_steam() and site.evaluate(ask, {'type': 'LINK_STATUS'})['steamAuto'] is False, 'off by default: the timer does not touch Steam')
    turned = site.evaluate(ask, {'type': 'STEAM_AUTO_ON'}); site.wait_for_timeout(700)
    check(turned['steamAuto'] and len(on_steam()) > 0, 'turned on: it looks without a press')
    check(sw.evaluate("chrome.alarms.get('watch')")['periodInMinutes'] == 5, 'and comes back every 5 minutes while a trade is pending')
    sw.evaluate('calls.length = 0; run()'); site.wait_for_timeout(500); check(not on_steam(), 'not again before its time')
    sw.evaluate("calls.length = 0; globalThis.now0 = Date.now; Date.now = () => now0() + 3 * 3600e3; run()"); site.wait_for_timeout(500); check(len(on_steam()) > 0, 'hours later it looks again')
    sw.evaluate("calls.length = 0; Date.now = () => now0() + 3 * 3600e3 + 6 * 60e3; run()"); site.wait_for_timeout(500); check(not on_steam(), 'but less often: every 30 minutes after two hours')
    sw.evaluate("Date.now = now0; steam = 'ok'; watching = [{code:'ST-FIXTURE4',side:'received'}]; calls.length = 0; notices.length = 0; Promise.all([chrome.storage.local.set({lastAuto: {at: 0, busy: false}}), chrome.storage.local.get({offers: {}}).then(s => chrome.storage.local.set({offers: {...s.offers, 5550004: 'ST-FIXTURE4'}}))]).then(() => run())"); site.wait_for_timeout(700)
    check([n[1] for n in sw.evaluate('notices')] == ['Trade ST-FIXTURE4: see it on SkinTandem.'], 'a declined offer: a notice')
    sw.evaluate('calls.length = 0; watching = []; chrome.storage.local.set({lastAuto: {at: 0, busy: false}}).then(() => run())'); site.wait_for_timeout(500)
    check(not on_steam() and sw.evaluate("chrome.alarms.get('watch')")['periodInMinutes'] == 15, 'nothing pending: Steam is not touched, even when on')
    check(site.evaluate(ask, {'type': 'STEAM_AUTO_OFF'})['steamAuto'] is False, 'it can be turned off'); site.evaluate(ask, {'type': 'STEAM_AUTO_ON'})
    site.evaluate(ask, {'type': 'LINK_CONNECT', 'token': 'V' * 43, 'account': 'user-2'}); check(site.evaluate(ask, {'type': 'LINK_STATUS'})['steamAuto'] is False, 'another account has to say yes again')
    site.evaluate(ask, {'type': 'LINK_CONNECT', 'token': 'T' * 43, 'account': 'user-1'})
    off = site.evaluate(ask, {'type': 'LINK_OFF'})
    check(off['on'] is False and off['account'] is None and sw.evaluate("chrome.alarms.get('watch').then(a => a || null)") is None and sw.evaluate('calls').pop()['url'].endswith('/extension/disconnect'), 'turned off: forgets the key, revokes it and stops')
    site.evaluate(ask, {'type': 'LINK_ON'}); site.evaluate(ask, {'type': 'LINK_CONNECT', 'token': 'U' * 43, 'account': 'user-1'}); site.wait_for_timeout(300)
    sw.evaluate("gone = true; run()"); site.wait_for_timeout(400)
    check(site.evaluate(ask, {'type': 'LINK_STATUS'})['account'] is None, 'a revoked key is forgotten')
    ctx.close()
print('E2E fixture: ' + ('all passed' if ok else 'FAILED'))
sys.exit(0 if ok else 1)
