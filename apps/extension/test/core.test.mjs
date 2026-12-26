// SkinTandem Helper · pure logic and safety rules. Synthetic data only: no real asset ids, no Steam.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const dir = new URL('..', import.meta.url);
const read = f => readFileSync(new URL(f, dir), 'utf8');
const sandbox = { URL, TextEncoder, crypto: globalThis.crypto, Uint8Array, atob: s => Buffer.from(s, 'base64').toString('binary'), escape, decodeURIComponent };
vm.runInNewContext(read('core.js'), sandbox);
const core = sandbox.SkinTandemCore;
const enc = o => '#skintandem=' + Buffer.from(JSON.stringify(o)).toString('base64url');
const ok = { v: 1, trade: 't-123', code: 'ST-ABCD1234', origin: 'https://skintandem-staging.lvh.me', give: ['1000001', '1000002'], receive: ['2000001'] };

test('parses the handoff fragment the site writes', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(core.parseHandoff(enc(ok)))), ok);
  assert.ok(core.parseHandoff('#foo=1&' + enc(ok).slice(1)), 'works after other fragment parameters');
});

test('stays silent for anything malformed, foreign or oversized', () => {
  for (const bad of [
    '', '#', '#skintandem=', '#skintandem=%%%', '#skintandem=' + Buffer.from('not json').toString('base64url'),
    enc({ ...ok, v: 2 }), enc({ ...ok, origin: 'https://evil.example' }), enc({ ...ok, origin: 'https://skintandem-staging.lvh.me.evil.example' }),
    enc({ ...ok, trade: '../admin' }), enc({ ...ok, code: 'st-abcd1234' }), enc({ ...ok, give: ['01'] }), enc({ ...ok, give: [1000001] }),
    enc({ ...ok, give: ['1000001', '1000001'] }), enc({ ...ok, give: [], receive: [] }), enc({ ...ok, receive: [] }), enc({ ...ok, give: [] }), enc({ ...ok, receive: 'x' }),
    enc({ ...ok, give: Array.from({ length: 51 }, (_, i) => String(1000000 + i)) }),
  ]) assert.equal(core.parseHandoff(bad), null, bad);
});

test('return link goes only to an allowed SkinTandem origin, with a numeric offer id', () => {
  const h = core.parseHandoff(enc(ok));
  assert.equal(core.returnUrl(h, '7654321'), 'https://skintandem-staging.lvh.me/trades/t-123#steamOffer=7654321');
  assert.equal(core.returnUrl(h, '0123'), null);
  assert.equal(core.returnUrl(h, '12; drop'), null);
  assert.equal(core.returnUrl({ ...h, origin: 'https://evil.example' }, '7654321'), null);
  assert.equal(core.offerNote(h), 'SkinTandem trade ST-ABCD1234');
});

test('reads only the offer number from Steam\'s send response', () => {
  assert.equal(core.offerIdFrom('{"tradeofferid":"5550001","needs_mobile_confirmation":true}'), '5550001');
  assert.equal(core.offerIdFrom('{"strError":"x"}'), null);
  assert.equal(core.offerIdFrom('<html>'), null);
});

test('manifest: MV3, only the permissions it uses, only Steam and SkinTandem', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ['storage', 'alarms', 'notifications'], 'never cookies, scripting, tabs or webRequest');
  assert.deepEqual(m.host_permissions.map(x => x.replace(/\/\*$/, '')).sort(), ['https://steamcommunity.com', ...core.ALLOWED_ORIGINS.map(o => new URL(core.apiFor(o)).origin)].sort());
  assert.deepEqual(m.background, { service_worker: 'background.js' });
  for (const k of ['optional_permissions', 'optional_host_permissions', 'externally_connectable', 'web_accessible_resources', 'content_security_policy'])
    assert.equal(m[k], undefined, k);
  const matches = m.content_scripts.flatMap(c => c.matches);
  const web = m.content_scripts.find(c => c.js.includes('web.js')).matches.map(x => x.replace(/\/\*$/, ''));
  assert.deepEqual([...new Set(matches)].sort(), ['https://steamcommunity.com/tradeoffer/new/*', 'https://steamcommunity.com/id/*/tradeoffers*', 'https://steamcommunity.com/profiles/*/tradeoffers*', ...core.ALLOWED_ORIGINS.map(o => o + '/*')].sort());
  assert.deepEqual(web.sort(), [...core.ALLOWED_ORIGINS].sort(), 'manifest origins and core.js allowlist must match');
});

test('only background.js uses the network; nothing touches cookies, and never press Steam\'s send or confirm buttons', () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.js'));
  assert.deepEqual(files.sort(), ['background.js', 'core.js', 'offers.js', 'steam-page.js', 'steam.js', 'web.js']);
  for (const f of files) {
    const s = read(f);
    if (f !== 'background.js') for (const banned of [/\bfetch\s*\(/, /importScripts/]) assert.doesNotMatch(s, banned, `${f} must not use ${banned}`);
    for (const banned of [/sendBeacon/, /WebSocket/, /document\.cookie/, /chrome\.cookies/, /localStorage/, /\beval\s*\(/, /new Function/, /ToggleReady|ConfirmTradeOffer|SendTradeOffer|AcceptTradeOffer/, /#you_notready|#trade_confirmbtn|\.click\s*\(\s*\)/])
      assert.doesNotMatch(s, banned, `${f} must not use ${banned}`);
    assert.doesNotMatch(s, /https?:\/\/(?!steamcommunity\.com|localhost:3000|127\.0\.0\.1:3000|skintandem-staging\.lvh\.me|skintandem\.com\b)[a-z0-9.-]+/i, `${f} must not reference other hosts`);
  }
  // It only reads Steam's trade offers pages; it writes only to SkinTandem.
  const bg = read('background.js');
  // S26-K (ADR-019), ADR-022: Steam is opened after a press, or by the timer only if the person turned `steamAuto` on. One caller of the
  // page reader, one caller of the look, behind `opened`, which starts as the press and which nothing else can set.
  assert.equal(bg.match(/steamPage\(/g).length, 2); assert.equal(bg.match(/lookAtSteam\(/g).length, 2);
  assert.match(bg, /if \(opened && pending\) \{ const news = await report\(link, await lookAtSteam\(/);
  assert.match(bg, /opened = look, pending = false;/);assert.deepEqual(bg.match(/opened = .*?;/g), ['opened = look, pending = false;', 'opened = await autoDue(w.items);']);
  assert.match(bg, /if \(!look && steamAuto\) opened = await autoDue/);
  assert.doesNotMatch(bg, /steamAuto: true/, 'never on by default');assert.equal(bg.match(/steamAuto: m\.type === 'STEAM_AUTO_ON'/g).length, 1, 'only the switch turns it on');
  assert.deepEqual(bg.match(/\brun\([^)]*\)/g).sort(), ['run()', 'run()', 'run()', 'run()', 'run()', 'run()', 'run()', 'run(true)']);
  assert.match(bg, /m\.type === 'CHECK_NOW'[^\n]*await checkNow\(\);/);
  // The agreed items are added from the button's own click handler and nowhere else.
  const panel = read('steam.js');
  assert.deepEqual(panel.match(/\bselect\(/g), ['select('], 'defined, never called by itself');
  assert.match(panel, /selectBtn\.addEventListener\('click', select\)/);
  assert.deepEqual(bg.match(/fetch\((.*?),/g), ['fetch(base + path,', "fetch('https://steamcommunity.com/my/tradeoffers/' + path,"]);
  assert.match(bg, /tradeoffers\/' \+ path, \{ credentials: 'include', cache: 'no-store' \}/, 'a plain GET');
  // The only XHR the helper looks at is the user's own send; it reads the response, never opens a request itself.
  assert.doesNotMatch(read('steam-page.js'), /new XMLHttpRequest/);
});

test('phase 3: classifies Steam offer cards conservatively, in English and Spanish', () => {
  const c = x => core.classifyOffer(x);
  assert.equal(c({ active: true }), 'ACTIVE');
  assert.equal(c({ active: false }), null, 'no banner and not active: unknown, not reported');
  assert.equal(c({ bannerClass: 'tradeoffer_items_banner accepted', bannerText: 'Whatever' }), 'ACCEPTED');
  for (const [t, s] of [['Trade Accepted', 'ACCEPTED'], ['Intercambio aceptado', 'ACCEPTED'], ['Trade Declined', 'DECLINED'], ['Oferta de intercambio rechazada', 'DECLINED'],
    ['Trade Offer Canceled', 'CANCELED'], ['Oferta cancelada', 'CANCELED'], ['Counter Offer Made', 'COUNTERED'], ['Contraoferta realizada', 'COUNTERED'],
    ['Awaiting Mobile Confirmation', 'NEEDS_CONFIRMATION'], ['Trade on hold', 'IN_ESCROW'], ['Trade Offer Expired', 'EXPIRED'], ['Items no longer available', 'INVALID'], ['Something new', null]])
    assert.equal(c({ active: false, bannerText: t }), s, t);
  assert.equal(core.codeIn('hey\nSkinTandem trade ST-ABCD1234 thanks'), 'ST-ABCD1234');
  assert.equal(core.codeIn('SkinTandem trade ST-abcd1234'), null);
});

test('S16-D: reads the offers page from its HTML exactly like the page script, and talks only to known sites', () => {
  const html = read('test/fixture/tradeoffers.html');
  const o = core.parseOffers(html, { 5550004: 'ST-KNOWN123' }).map(x => [x.offerId, x.code, x.state]);
  assert.deepEqual(JSON.parse(JSON.stringify(o)), [['5550001', 'ST-FIXTURE1', 'ACCEPTED'], ['5550002', 'ST-FIXTURE2', 'ACTIVE'], ['5550004', 'ST-KNOWN123', 'DECLINED']]);
  assert.equal(core.parseOffers('<p>changed page</p>', {}).length, 0);
  assert.equal(core.parseOffers('<div class="tradeoffer" id="tradeofferid_1"><div class="tradeoffer_message">SkinTandem trade ST-ABCD1234</div><div class="tradeoffer_items_ctn"></div></div>', {}).length, 0, 'unknown state: not reported');
  assert.equal(core.apiFor('https://skintandem.com'), 'https://skintandem.com/api/v1');
  assert.equal(core.apiFor('http://localhost:3000'), 'http://localhost:4000/api/v1');
  for (const bad of ['https://evil.example', 'https://skintandem.com.evil.example', '', null]) assert.equal(core.apiFor(bad), null);
});

test('phase 3: pending sightings keep one entry per offer, newest wins, capped', () => {
  let p = [];
  p = core.mergePending(p, { code: 'ST-ABCD1234', offerId: '5550001', state: 'ACTIVE', seenAt: '2026-12-21T10:00:00Z' });
  p = core.mergePending(p, { code: 'ST-ABCD1234', offerId: '5550001', state: 'ACCEPTED', seenAt: '2026-12-21T11:00:00Z' });
  assert.deepEqual(JSON.parse(JSON.stringify(p)), [{ code: 'ST-ABCD1234', offerId: '5550001', state: 'ACCEPTED', seenAt: '2026-12-21T11:00:00Z' }]);
  assert.equal(core.mergePending(p, { code: 'bad', offerId: '1', state: 'ACCEPTED', seenAt: '2026-12-21T11:00:00Z' }).length, 1, 'invalid entries are not added');
  for (let i = 0; i < 60; i++) p = core.mergePending(p, { code: 'ST-ABCD1234', offerId: String(6000000 + i), state: 'ACTIVE', seenAt: '2026-12-21T12:00:00Z' });
  assert.equal(p.length, 50);
});

test('S15-C: only the exact link pressed on SkinTandem is accepted, for 30 minutes', async () => {
  const link = (partner, token, o = ok) => `https://steamcommunity.com/tradeoffer/new/?partner=${partner}&token=${token}${enc(o)}`;
  const d = await core.linkDigest(link('1', 'AbC'));
  assert.match(d, /^[0-9a-f]{64}$/);
  const now = 1_000_000_000, list = core.rememberHandoff([], d, now);
  assert.doesNotMatch(JSON.stringify(list), /AbC/, 'the private trade token is never stored');
  assert.equal(core.isKnownHandoff(list, d, now + 60_000), true);
  assert.equal(core.isKnownHandoff(list, d, now + core.HANDOFF_TTL_MS), false, 'expires');
  // Same items sent to another account, or other items to the same account: a different link.
  for (const other of [link('2', 'AbC'), link('1', 'XyZ'), link('1', 'AbC', { ...ok, give: ['1000001', '1000009'] })])
    assert.equal(core.isKnownHandoff(list, await core.linkDigest(other), now), false);
  for (const bad of ['https://steamcommunity.com.evil.example/tradeoffer/new/?partner=1&token=a' + enc(ok), link('1', 'a') .replace('partner=1', 'partner=1&partner=2'), 'nonsense'])
    assert.equal(await core.linkDigest(bad), null);
  assert.equal(core.isKnownHandoff([], null, now), false);
  let many = []; for (let i = 0; i < 30; i++) many = core.rememberHandoff(many, i.toString(16).padStart(64, '0'), now);
  assert.equal(many.length, 10);
});

test('S15-C: the store build keeps only the production origin', async () => {
  const { buildExtension } = await import('../../../scripts/build-extension.mjs');
  const files = buildExtension('https://skintandem.example');
  const m = JSON.parse(files['manifest.json']);
  assert.deepEqual(m.content_scripts.at(-1).matches, ['https://skintandem.example/*']);
  assert.doesNotMatch(Object.values(files).filter(x => typeof x === 'string').join('\n'), /localhost|127\.0\.0\.1|lvh\.me/);
  assert.ok(!Object.keys(files).some(f => f.startsWith('test')));
  assert.ok(files['background.js']);
  assert.deepEqual(m.host_permissions, ['https://steamcommunity.com/*', 'https://skintandem.example/*']);
  // The store refuses the upload above 132 characters (found by Marc on 2026-12-22 with 190).
  assert.ok(JSON.parse(files['manifest.json']).description.length <= 132);
  for (const bad of ['http://skintandem.example', 'https://skintandem.example/path', 'https://localhost', 'x']) assert.throws(() => buildExtension(bad));
});
