// S06-J: what a visitor sees before signing in, and "sign out everywhere".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
import { MarketplaceService } from '../src/service.ts';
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
    assert.ok(await byName(headers) > 0);
    assert.equal(await byName(), 0, 'a visitor cannot search by trader');
    for (const q of ['owner=' + String(one.owner_id), 'acceptsOwn=true']) assert.equal((await fetch(url + '/public/market?' + q)).status, 401);
    // S26-AV: with a certificate, visitors get a copy that says what the weapon wears and not which item it is.
    const hex = '0008C0C40710' + '81F6BBAEAB01' + '180720C3052806300438D58CFBF10340B7036204080010256204080310251234ABCD';
    await app.get(MarketplaceService).db.query('UPDATE inventory_items SET inspect_link=$2 WHERE id=(SELECT asset_id FROM listings WHERE id=$1)', [one.listing_id, 'steam://run/730//+csgo_econ_action_preview%20' + hex]);
    const dressed = await (await fetch(url + '/public/listings/' + String(one.listing_id))).json() as { view_code: string };
    assert.match(dressed.view_code, /^00180720C3052806300438D58CFBF10340B703620408001025620408031025[0-9A-F]{8}$/);
    assert.equal(JSON.stringify(dressed).includes('81F6BBAEAB01'), false);
    // One listing by its link, with the same fields, and a clean 404.
    const single = await fetch(url + '/public/listings/' + String(one.listing_id));
    assert.equal(single.status, 200);
    assert.equal(Object.keys(await single.json() as object).some(k => FORBIDDEN.test(k)), false);
    assert.equal((await fetch(url + '/public/listings/nope')).status, 404);
    assert.equal((await fetch(url + '/listings/' + String(one.listing_id))).status, 401);
  } finally { await close(); }
});
