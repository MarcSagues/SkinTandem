// End-to-end Steam sign-in in steam mode, against real PostgreSQL (steam mode refuses embedded PGlite).
// Steam itself is replaced by a fake provider that answers check_authentication like the real endpoint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { makeApp } from '../src/app.ts';
import { STEAM_OPENID_ENDPOINT, type ProviderFetch } from '../../../packages/steam-adapter/src/openid.ts';
import { TERMS_VERSION } from '../../../packages/contracts/src/index.ts';
import { testConfig, usingRealPostgres } from './db-target.ts';

const skip = usingRealPostgres ? false : 'requires TEST_DATABASE_URL (steam mode needs standalone PostgreSQL)';
const WEB = 'https://app.skintandem.test';
const STEAM = { realm: 'https://skintandem.test', callbackUrl: 'https://skintandem.test/api/v1/auth/steam/callback', webOrigin: WEB };
const BASE_ID = 76561197960265728n;

function fakeSteam() {
  const calls: URLSearchParams[] = [];
  let verdict: 'true' | 'false' = 'true';
  const fetchImpl: ProviderFetch = async (url, init) => {
    assert.equal(url, STEAM_OPENID_ENDPOINT);
    calls.push(new URLSearchParams(init.body));
    return { status: 200, headers: { get: () => null }, text: async () => `ns:http://specs.openid.net/auth/2.0\nis_valid:${verdict}\n` };
  };
  return { calls, fetchImpl, setVerdict: (v: 'true' | 'false') => { verdict = v; } };
}
const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find(c => c.startsWith(name + '='));
const value = (setCookie?: string) => setCookie?.split(';')[0]!;

/** What Steam sends back after the user approves: the real field set and signed list. */
function steamCallbackQuery(returnTo: string, steamId: string) {
  const state = new URL(returnTo).searchParams.get('state')!;
  const claimed = `https://steamcommunity.com/openid/id/${steamId}`;
  return new URLSearchParams({
    state, 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': STEAM_OPENID_ENDPOINT,
    'openid.claimed_id': claimed, 'openid.identity': claimed, 'openid.return_to': returnTo,
    'openid.response_nonce': new Date().toISOString().slice(0, 19) + 'Z' + randomBytes(9).toString('base64'),
    'openid.assoc_handle': '1234567890', 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig': randomBytes(20).toString('base64'),
  }).toString();
}

test('steam mode: sign in through Steam end to end, then bind the Trade URL to the verified account', { skip }, async () => {
  const steam = fakeSteam();
  const config = { ...(await testConfig()), demo: false, seed: false, tradeLinkKey: randomBytes(32).toString('base64'), steam: STEAM, steamFetch: steam.fetchImpl };
  const { app, close } = await makeApp(config);
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    assert.deepEqual(await (await fetch(base + '/api/v1/health/live')).json(),{status:'ok',mode:'steam'});
    const api = base + '/api/v1';
    const cap = await (await fetch(api + '/auth/capabilities')).json() as any;
    assert.equal(cap.steamSignIn.available, true); assert.equal(cap.demoSignIn, false);
    assert.equal((await fetch(api + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin: WEB }, body: '{"actor":"alice"}' })).status, 403);
    assert.equal((await fetch(api + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:3000' }, body: '{"actor":"alice"}' })).status, 403, 'local origins are not trusted in steam mode');

    const signIn = async (steamId: string, remember = false) => {
      const start = await fetch(api + '/auth/steam/start' + (remember ? '?remember=1' : ''), { redirect: 'manual' });
      assert.equal(start.status, 303);
      const to = new URL(start.headers.get('location')!);
      assert.equal(`${to.origin}${to.pathname}`, STEAM_OPENID_ENDPOINT);
      assert.equal(to.searchParams.get('openid.realm'), 'https://skintandem.test/');
      const returnTo = to.searchParams.get('openid.return_to')!;
      assert.match(returnTo, /^https:\/\/skintandem\.test\/api\/v1\/auth\/steam\/callback\?state=[A-Za-z0-9_-]{43}$/);
      const binding = cookieOf(start, 'skintandem_steam_binding')!;
      assert.match(binding, /HttpOnly/); assert.match(binding, /Secure/); assert.match(binding, /SameSite=Lax/); assert.match(binding, /Path=\/api\/v1\/auth\/steam/);
      const query = steamCallbackQuery(returnTo, steamId);
      const cb = await fetch(`${api}/auth/steam/callback?${query}`, { redirect: 'manual', headers: { cookie: value(binding) } });
      return { cb, query, binding };
    };

    const steamId = '76561198000000001';
    const first = await signIn(steamId);
    assert.equal(first.cb.status, 303);
    assert.equal(first.cb.headers.get('location'), WEB + '/');
    const session = cookieOf(first.cb, 'skintandem_session')!;
    assert.match(session, /HttpOnly/); assert.match(session, /Secure/); assert.match(session, /SameSite=Strict/);
    assert.doesNotMatch(session, /Max-Age|Expires/i, 'without "Remember me" the cookie goes with the browser');
    assert.equal(steam.calls.length, 1);
    assert.equal(steam.calls[0]!.get('openid.mode'), 'check_authentication');
    assert.equal(steam.calls[0]!.has('state'), false);

    const restored = await (await fetch(api + '/auth/session', { headers: { cookie: value(session), origin: WEB } })).json() as any;
    assert.equal(restored.mode, 'steam');
    const authed = { cookie: value(session), origin: WEB, 'x-csrf-token': restored.csrfToken, 'content-type': 'application/json' };
    const me = await (await fetch(api + '/me', { headers: authed })).json() as any;
    assert.deepEqual([me.identity_verified, me.display_name, me.is_moderator, me.trade_setup.configured], [true, 'Steam user 0001', false, false]);

    // S26-K: reading works, writing waits until the person says they are 18 and accepts the terms.
    assert.deepEqual(me.terms, { version: TERMS_VERSION, accepted: false });
    const post = async (path: string, body: unknown) => { const r = await fetch(api + path, { method: 'POST', headers: authed, body: JSON.stringify(body) }); return [r.status, (await r.json() as any).error]; };
    assert.deepEqual(await post('/listings/bulk', {}), [403, 'TERMS_REQUIRED']); assert.deepEqual(await post('/me/extension-token', {}), [403, 'TERMS_REQUIRED']);
    for (const bad of [{}, { version: TERMS_VERSION, adult: false, terms: true }, { version: TERMS_VERSION, adult: true }]) assert.equal((await post('/me/terms', bad))[0], 422);
    assert.deepEqual(await post('/me/terms', { version: '1999', adult: true, terms: true }), [409, 'TERMS_CHANGED']);
    assert.equal((await post('/me/terms', { version: TERMS_VERSION, adult: true, terms: true }))[0], 200);
    assert.equal((await (await fetch(api + '/me', { headers: authed })).json() as any).terms.accepted, true);

    const partner = (BigInt(steamId) - BASE_ID).toString();
    const mismatch = await fetch(api + '/me/trading-setup/trade-url', { method: 'PUT', headers: authed, body: JSON.stringify({ url: `https://steamcommunity.com/tradeoffer/new/?partner=${Number(partner) + 1}&token=RealToken9` }) });
    assert.equal((await mismatch.json() as any).error, 'TRADE_URL_ACCOUNT_MISMATCH');
    const bound = await fetch(api + '/me/trading-setup/trade-url', { method: 'PUT', headers: authed, body: JSON.stringify({ url: `https://steamcommunity.com/tradeoffer/new/?partner=${partner}&token=RealToken9` }) });
    assert.deepEqual(await bound.json(), { saved: true, boundToVerifiedSteam: true });

    // Replaying the exact callback: the challenge is spent.
    const replay = await fetch(`${api}/auth/steam/callback?${first.query}`, { redirect: 'manual', headers: { cookie: value(first.binding) } });
    assert.equal(replay.headers.get('location'), WEB + '/?login=failed&reason=STEAM_CHALLENGE_INVALID');
    assert.equal(cookieOf(replay, 'skintandem_session'), undefined);
    // Signing in again with the same Steam account lands on the same SkinTandem account.
    const again = await signIn(steamId, true);
    assert.match(cookieOf(again.cb, 'skintandem_session')!, /Max-Age=2592000/, 'thirty days when chosen');
    const again2 = await (await fetch(api + '/auth/session', { headers: { cookie: value(cookieOf(again.cb, 'skintandem_session')), origin: WEB } })).json() as any;
    assert.equal(again2.actor, restored.actor);

    // Steam says the signature is invalid: no account, no session.
    steam.setVerdict('false');
    const forged = await signIn('76561198000000002');
    assert.equal(forged.cb.headers.get('location'), WEB + '/?login=failed&reason=STEAM_ASSERTION_INVALID');
    assert.equal(cookieOf(forged.cb, 'skintandem_session'), undefined);
    steam.setVerdict('true');
    // A callback without the browser-binding cookie (another browser, a stolen link) is refused before Steam is asked.
    const before = steam.calls.length;
    const start = await fetch(api + '/auth/steam/start', { redirect: 'manual' });
    const returnTo = new URL(start.headers.get('location')!).searchParams.get('openid.return_to')!;
    const noCookie = await fetch(`${api}/auth/steam/callback?${steamCallbackQuery(returnTo, '76561198000000003')}`, { redirect: 'manual' });
    assert.equal(noCookie.headers.get('location'), WEB + '/?login=failed&reason=STEAM_CHALLENGE_INVALID');
    assert.equal(steam.calls.length, before);

    const admin = new Client({ connectionString: config.databaseUrl });
    await admin.connect();
    try {
      const users = (await admin.query('SELECT steam_id,identity_verified FROM users ORDER BY steam_id')).rows;
      assert.deepEqual(users, [{ steam_id: steamId, identity_verified: true }], 'only the verified account exists');
    } finally { await admin.end(); }
  } finally { await close(); }
});
