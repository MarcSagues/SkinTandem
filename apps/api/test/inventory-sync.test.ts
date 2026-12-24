// Steam inventory sync (0.10). Steam is replaced by fakes: OpenID check_authentication for the sign-in,
// and the public inventory endpoint with real-shaped CS2 responses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { makeApp } from '../src/app.ts';
import { STEAM_OPENID_ENDPOINT, type ProviderFetch } from '../../../packages/steam-adapter/src/openid.ts';
import type { InventoryFetch } from '../../../packages/steam-adapter/src/inventory.ts';
import { TERMS_VERSION } from '../../../packages/contracts/src/index.ts';
import { testConfig, usingRealPostgres } from './db-target.ts';

const WEB = 'https://app.skintandem.test';
const STEAM = { realm: 'https://skintandem.test', callbackUrl: 'https://skintandem.test/api/v1/auth/steam/callback', webOrigin: WEB };
const BASE_ID = 76561197960265728n;
const STEAM_ID = '76561198000000001';
const value = (setCookie?: string) => setCookie?.split(';')[0]!;
const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find(c => c.startsWith(name + '='));

const desc = (classid: string, name: string, type: string, exterior: string | null, tradable = 1) => ({
  appid: 730, classid, instanceid: '0', tradable, icon_url: 'icon' + classid, market_hash_name: name, name,
  tags: [{ category: 'Type', internal_name: type }, ...(exterior ? [{ category: 'Exterior', internal_name: exterior }] : [])],
});
const asset = (assetid: string, classid: string) => ({ appid: 730, contextid: '2', assetid, classid, instanceid: '0', amount: '1' });
const inventory = (items: Array<[string, ReturnType<typeof desc>]>) =>
  JSON.stringify({ assets: items.map(([id, d]) => asset(id, d.classid)), descriptions: items.map(([, d]) => d), total_inventory_count: items.length, success: 1 });
const AK = {...desc('1', 'AK-47 | Redline (Field-Tested)', 'CSGO_Type_Rifle', 'WearCategory2'),
  descriptions:[{type:'html',name:'sticker_info',value:'<center><br>Sticker: Team Alpha (Holo), Team Alpha (Holo)</center>'}]};
const KNIFE = desc('2', '★ Karambit | Doppler (Factory New)', 'CSGO_Type_Knife', 'WearCategory0');
const CASE = desc('3', 'Kilowatt Case', 'CSGO_Type_WeaponCase', null);
const KNIFE_LOCKED = desc('4', '★ Karambit | Doppler (Factory New)', 'CSGO_Type_Knife', 'WearCategory0', 0);

function fakeSteam() {
  const inventoryCalls: string[] = [];
  let next: { status: number; body: string } = { status: 200, body: inventory([]) };
  const openid: ProviderFetch = async url => {
    assert.equal(url, STEAM_OPENID_ENDPOINT);
    return { status: 200, headers: { get: () => null }, text: async () => 'ns:http://specs.openid.net/auth/2.0\nis_valid:true\n' };
  };
  const inv: InventoryFetch = async url => {
    inventoryCalls.push(url);
    const r = next;
    return { status: r.status, headers: { get: () => null }, text: async () => r.body };
  };
  return { openid, inv, inventoryCalls, answer: (status: number, body: string) => { next = { status, body }; } };
}

const skip = usingRealPostgres ? false : 'requires TEST_DATABASE_URL (steam mode needs standalone PostgreSQL)';

test('steam mode: Trade URL first, then sync the real inventory; gone items leave the Market; private and 429 handled', { skip }, async () => {
  const steam = fakeSteam();
  const config = { ...(await testConfig()), demo: false, seed: false, tradeLinkKey: randomBytes(32).toString('base64'), steam: STEAM,
    steamFetch: steam.openid, inventoryFetch: steam.inv, inventorySync: { cooldownSeconds: 0, rateLimitedCooldownSeconds: 3600 } };
  const { app, close } = await makeApp(config);
  const admin = new Client({ connectionString: config.databaseUrl });
  await admin.connect();
  try {
    await app.listen(0, '127.0.0.1');
    const api = (await app.getUrl()) + '/api/v1';
    // Sign in through (fake) Steam.
    const start = await fetch(api + '/auth/steam/start', { redirect: 'manual' });
    const returnTo = new URL(start.headers.get('location')!).searchParams.get('openid.return_to')!;
    const claimed = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
    const q = new URLSearchParams({ state: new URL(returnTo).searchParams.get('state')!, 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res',
      'openid.op_endpoint': STEAM_OPENID_ENDPOINT, 'openid.claimed_id': claimed, 'openid.identity': claimed, 'openid.return_to': returnTo,
      'openid.response_nonce': new Date().toISOString().slice(0, 19) + 'Z' + randomBytes(9).toString('base64'), 'openid.assoc_handle': '1234567890',
      'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.sig': randomBytes(20).toString('base64') });
    const cb = await fetch(`${api}/auth/steam/callback?${q}`, { redirect: 'manual', headers: { cookie: value(cookieOf(start, 'skintandem_steam_binding')) } });
    const cookie = value(cookieOf(cb, 'skintandem_session'));
    const session = await (await fetch(api + '/auth/session', { headers: { cookie, origin: WEB } })).json() as any;
    const h = { cookie, origin: WEB, 'x-csrf-token': session.csrfToken, 'content-type': 'application/json' };
    assert.equal((await fetch(api + '/me/terms', { method: 'POST', headers: h, body: JSON.stringify({ version: TERMS_VERSION, adult: true, terms: true }) })).status, 200);
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const r = await fetch(api + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, data: await r.json() as any };
    };
    const me = session.actor as string;

    // Marc's rule: no Trade URL, no inventory. Steam is not even asked.
    let r = await call('/me/inventory/sync');
    assert.deepEqual([r.data.available, r.data.reason], [false, 'TRADE_URL_REQUIRED']);
    r = await call('/me/inventory/sync', 'POST');
    assert.deepEqual([r.status, r.data.error], [409, 'TRADE_URL_REQUIRED']);
    assert.equal(steam.inventoryCalls.length, 0);
    const partner = (BigInt(STEAM_ID) - BASE_ID).toString();
    assert.equal((await call('/me/trading-setup/trade-url', 'PUT', { url: `https://steamcommunity.com/tradeoffer/new/?partner=${partner}&token=RealToken9` })).status, 200);

    // First sync: three items, one CS2 case without exterior.
    steam.answer(200, inventory([['101', AK], ['102', KNIFE], ['103', CASE]]));
    r = await call('/me/inventory/sync', 'POST');
    assert.deepEqual(r.data, { result: 'OK', itemCount: 3, removedCount: 0, notTradableCount: 0, notVisibleCount: 0 });
    assert.equal(steam.inventoryCalls[0], `https://steamcommunity.com/inventory/${STEAM_ID}/730/2?l=english&count=2000`);
    const byAsset = (rows: any[]) => [...rows].sort((a, b) => a.steam_asset_id.localeCompare(b.steam_asset_id));
    let inv = byAsset((await call('/me/inventory')).data);
    assert.deepEqual(inv.map(i => [i.title, i.category, i.wear, i.tradable, i.price_known, i.float, i.source]), [
      ['AK-47 | Redline', 'rifle', 'FT', true, false, null, 'steam'],
      ['★ Karambit | Doppler', 'knife', 'FN', true, false, null, 'steam'],
      ['Kilowatt Case', 'container', 'No wear', true, false, null, 'steam'],
    ]);
    assert.equal(inv[1].icon_path, 'icon2');
    assert.deepEqual(inv[0].stickers, ['Team Alpha (Holo)','Team Alpha (Holo)']);
    assert.equal(inv[1].stickers, null);
    assert.equal(inv[2].stickers, null);
    const status = (await call('/me/inventory/sync')).data;
    assert.deepEqual([status.available, status.lastResult, status.itemCount, status.inventoryVisibility], [true, 'OK', 3, 'PUBLIC']);

    // List the knife, then Steam says: knife now trade-locked, AK gone, case still there.
    const knife = inv.find(i => i.category === 'knife');
    assert.equal((await call('/listings', 'POST', { assetId: knife.id, wants: { kind: 'open' } })).status, 201);
    const market = (await call('/listings')).data as any[];
    assert.deepEqual(market.map(l => [l.id, l.mine, l.accepts_items_i_own, l.price_known]), [[knife.id, true, false, false]], 'my own listing shows on the Market, marked as mine');
    steam.answer(200, inventory([['102', KNIFE_LOCKED], ['103', CASE]]));
    r = await call('/me/inventory/sync', 'POST');
    assert.deepEqual(r.data, { result: 'OK', itemCount: 1, removedCount: 2, notTradableCount: 1, notVisibleCount: 0 });
    inv = byAsset((await call('/me/inventory')).data);
    assert.deepEqual(inv.map(i => [i.title, i.tradable, i.listed, i.listing_id ?? null]), [['Kilowatt Case', true, false, null]], 'only tradable items are shown');
    const listing = await admin.query('SELECT status FROM listings WHERE asset_id=$1', [knife.id]);
    assert.equal(listing.rows[0].status, 'closed', 'a trade-locked skin leaves the Market');
    const gone = await admin.query("SELECT tradable,listed,removed_at IS NOT NULL AS removed FROM inventory_items WHERE owner_id=$1 AND steam_asset_id='101'", [me]);
    assert.deepEqual(gone.rows, [{ tradable: false, listed: false, removed: true }], 'gone items are kept for history, not deleted');

    // Items come back if Steam lists them again (same asset id).
    steam.answer(200, inventory([['101', AK], ['102', KNIFE], ['103', CASE]]));
    assert.deepEqual((await call('/me/inventory/sync', 'POST')).data, { result: 'OK', itemCount: 3, removedCount: 0, notTradableCount: 0, notVisibleCount: 0 });
    assert.equal(((await call('/me/inventory')).data as any[]).length, 3);

    // Private inventory: nothing is touched, visibility recorded.
    steam.answer(403, 'null');
    assert.deepEqual((await call('/me/inventory/sync', 'POST')).data, { result: 'PRIVATE', itemCount: null, removedCount: 0, notTradableCount: 0 });
    assert.equal(((await call('/me/inventory')).data as any[]).length, 3, 'a failed sync keeps the last good inventory');
    assert.equal((await call('/me/inventory/sync')).data.inventoryVisibility, 'NOT_PUBLIC');

    // Steam rate limit: recorded, and SkinTandem backs off (long cooldown) without calling Steam again.
    steam.answer(429, '');
    assert.equal((await call('/me/inventory/sync', 'POST')).data.result, 'RATE_LIMITED');
    const before = steam.inventoryCalls.length;
    r = await call('/me/inventory/sync', 'POST');
    assert.deepEqual([r.status, r.data.error], [429, 'SYNC_COOLDOWN']);
    assert.match(r.data.message, /again in \d+ seconds/);
    assert.equal(steam.inventoryCalls.length, before);
    assert.ok((await call('/me/inventory/sync')).data.nextSyncAt);
  } finally { await admin.end(); await close(); }
});

test('two simultaneous syncs: the cooldown lets exactly one reach Steam', { skip }, async () => {
  const steam = fakeSteam();
  const config = { ...(await testConfig()), demo: false, seed: false, tradeLinkKey: randomBytes(32).toString('base64'), steam: STEAM,
    steamFetch: steam.openid, inventoryFetch: steam.inv, inventorySync: { cooldownSeconds: 60, rateLimitedCooldownSeconds: 300 } };
  const { app, close } = await makeApp(config);
  const admin = new Client({ connectionString: config.databaseUrl });
  await admin.connect();
  try {
    await app.listen(0, '127.0.0.1');
    const api = (await app.getUrl()) + '/api/v1';
    const start = await fetch(api + '/auth/steam/start', { redirect: 'manual' });
    const returnTo = new URL(start.headers.get('location')!).searchParams.get('openid.return_to')!;
    const claimed = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
    const q = new URLSearchParams({ state: new URL(returnTo).searchParams.get('state')!, 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res',
      'openid.op_endpoint': STEAM_OPENID_ENDPOINT, 'openid.claimed_id': claimed, 'openid.identity': claimed, 'openid.return_to': returnTo,
      'openid.response_nonce': new Date().toISOString().slice(0, 19) + 'Z' + randomBytes(9).toString('base64'), 'openid.assoc_handle': '1234567890',
      'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.sig': randomBytes(20).toString('base64') });
    const cb = await fetch(`${api}/auth/steam/callback?${q}`, { redirect: 'manual', headers: { cookie: value(cookieOf(start, 'skintandem_steam_binding')) } });
    const cookie = value(cookieOf(cb, 'skintandem_session'));
    const session = await (await fetch(api + '/auth/session', { headers: { cookie, origin: WEB } })).json() as any;
    const h = { cookie, origin: WEB, 'x-csrf-token': session.csrfToken, 'content-type': 'application/json' };
    assert.equal((await fetch(api + '/me/terms', { method: 'POST', headers: h, body: JSON.stringify({ version: TERMS_VERSION, adult: true, terms: true }) })).status, 200);
    const partner = (BigInt(STEAM_ID) - BASE_ID).toString();
    await fetch(api + '/me/trading-setup/trade-url', { method: 'PUT', headers: h, body: JSON.stringify({ url: `https://steamcommunity.com/tradeoffer/new/?partner=${partner}&token=RealToken9` }) });
    steam.answer(200, inventory([['101', AK]]));
    const results = await Promise.all(Array.from({ length: 4 }, () => fetch(api + '/me/inventory/sync', { method: 'POST', headers: h }).then(r => r.status)));
    assert.deepEqual(results.sort(), [200, 429, 429, 429]);
    assert.equal(steam.inventoryCalls.length, 1);
  } finally { await admin.end(); await close(); }
});

test('demo accounts cannot sync: there is no verified Steam account behind them', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = (await app.getUrl()) + '/api/v1', origin = 'http://127.0.0.1:3000';
    const login = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: '{"actor":"alice"}' });
    const h = { 'content-type': 'application/json', origin, cookie: login.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': (await login.json() as any).csrfToken };
    const status = await (await fetch(url + '/me/inventory/sync', { headers: h })).json() as any;
    assert.deepEqual([status.available, status.reason], [false, 'STEAM_ACCOUNT_REQUIRED']);
    const r = await fetch(url + '/me/inventory/sync', { method: 'POST', headers: h });
    assert.deepEqual([r.status, (await r.json() as any).error], [409, 'STEAM_ACCOUNT_REQUIRED']);
    // Demo inventory is unchanged and still has floats and prices.
    const inv = await (await fetch(url + '/me/inventory', { headers: h })).json() as any[];
    assert.ok(inv.length > 0 && inv.every(i => i.source === 'demo' && i.price_known === true && i.float !== null));
  } finally { await close(); }
});
