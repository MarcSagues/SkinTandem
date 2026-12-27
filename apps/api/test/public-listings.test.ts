// S06-J: what a visitor sees before signing in, and "sign out everywhere".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { MarketQuery } from '../../../packages/contracts/src/index.ts';
const origin = 'http://127.0.0.1:3000';

test('visitors see listed skins and never who has them; sign out everywhere closes every session', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl() + '/api/v1';
    const res = await fetch(url + '/public/listings');
    assert.equal(res.status, 200);
    const data = await res.json() as { total: number; items: Record<string, unknown>[] };
    assert.equal(data.total, 4);
    assert.equal(new Set(data.items.map(x => x.title)).size, data.items.length);
    assert.deepEqual(Object.keys(data.items[0]!).sort(), ['catalog_key', 'category', 'icon_path', 'listing_id', 'phase', 'price_minor', 'rarity_color', 'title', 'wear']);
    assert.equal((await fetch(url + '/market')).status, 401, 'the rest still needs a session');
    const prices = data.items.map(x => Number(x.price_minor));
    assert.deepEqual(prices, [...prices].sort((a, b) => b - a), 'the landing opens with the most valuable skins');
    const login = async (actor: string) => {
      const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
      const { csrfToken } = await r.json() as { csrfToken: string };
      return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': csrfToken, origin };
    };
    const phone = await login('alice'), laptop = await login('alice'), bob = await login('bob');
    const me = async (h: Record<string, string>) => (await fetch(url + '/me', { headers: h })).status;
    assert.deepEqual([await me(phone), await me(laptop)], [200, 200]);
    assert.equal((await fetch(url + '/auth/logout-all', { method: 'POST', headers: phone })).status, 200);
    assert.deepEqual([await me(phone), await me(laptop), await me(bob)], [401, 401, 200]);
  } finally { await close(); }
});

test('S20-E: visitors browse the whole Market and never learn who has a skin', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl() + '/api/v1';
    const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor: 'charlie' }) });
    const { csrfToken } = await r.json() as { csrfToken: string };
    const headers = { cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': csrfToken, origin };
    type Page = { total: number; items: Record<string, unknown>[] };
    const member = await (await fetch(url + '/market', { headers })).json() as Page;
    const visitor = await fetch(url + '/public/market');
    assert.equal(visitor.status, 200);
    const text = await visitor.text(), page = JSON.parse(text) as Page;
    assert.equal(page.total, member.total);
    const FORBIDDEN = /owner|steam_id|inspect|sampled_at|certificate|asset/i;
    for (const x of page.items) { assert.equal(x.id, x.listing_id); assert.equal(Object.keys(x).some(k => FORBIDDEN.test(k)), false, Object.keys(x).join()); }
    for (const x of member.items) assert.equal(text.includes(`"${String(x.owner_name)}"`) || text.includes(`"${String(x.owner_id)}"`), false);
    // Filters work; anything about a trader does not.
    const one = member.items[0]!;
    const found = await (await fetch(url + '/public/market?q=' + encodeURIComponent(String(one.title)))).json() as Page;
    assert.ok(found.items.some(x => x.listing_id === one.listing_id));
    const byName = async (h?: Record<string, string>) => (await (await fetch(url + (h ? '/market' : '/public/market') + '?q=' + encodeURIComponent(String(one.owner_name)), h ? { headers: h } : {})).json() as Page).total;
    assert.equal(await byName(headers), 0);
    assert.equal(await byName(), 0, 'a visitor cannot search by trader');
    for (const q of ['owner=' + String(one.owner_id), 'acceptsOwn=true']) assert.equal((await fetch(url + '/public/market?' + q)).status, 401);
    // One listing by its link, with the same fields, and a clean 404.
    const single = await fetch(url + '/public/listings/' + String(one.listing_id));
    assert.equal(single.status, 200);
    assert.equal(Object.keys(await single.json() as object).some(k => FORBIDDEN.test(k)), false);
    assert.equal((await fetch(url + '/public/listings/nope')).status, 404);
    assert.equal((await fetch(url + '/listings/' + String(one.listing_id))).status, 401);
  } finally { await close(); }
});

test('S26-AV: a visitor gets what the weapon wears, and never which item it is', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config);
    // A made-up trader who read their inventory just now.
    await db.query("INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES('av','76561198000000001','Synthetic',true)");
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id,inventory_visibility,inventory_checked_at) VALUES('av','39734273','YQ==.YQ==.YQ==',1,'76561198000000001','PUBLIC',now())");
    await db.query("INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_success_at,last_result,item_count) VALUES('av',now(),now(),'OK',1)");
    const m = new MarketplaceService(db), itemId = '1081F6BBAEAB01', account = '08C0C407';
    const link = 'steam://run/730//+csgo_econ_action_preview%2000' + account + itemId + '180720C3052806300438D58CFBF10340B70362040800102562040803102501020304';
    await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known,steam_asset_id,inspect_link) VALUES('worn','av','worn','AK-47 | Neon Rider','rifle','FT',0.2,4000,'EUR',true,false,'steam',now(),true,'46000000001',$1)", [link]);
    const id = String((await m.createListing('av', { assetId: 'worn', wants: { kind: 'open' } } as never))!.id);
    const seen = await m.publicListing(id) as { view_code: string }, text = JSON.stringify(seen);
    assert.match(seen.view_code, /^00180720C3052806300438D58CFBF10340B703620408001025620408031025[0-9A-F]{8}$/);
    assert.equal(text.includes(itemId) || text.includes(account) || text.includes('steam://') || text.includes('46000000001'), false);
    const market = (await m.publicMarket(MarketQuery.parse({})) as { items: { id: string; view_code: string | null }[] }).items;
    assert.equal(market.find(x => x.id === id)!.view_code, seen.view_code);
    assert.ok(market.some(x => x.view_code === null), 'without a certificate there is none');
  } finally { await db.close(); }
});
