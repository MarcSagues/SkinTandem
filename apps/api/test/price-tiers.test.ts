// S08-C: every tradable item priced at least daily, items in play every 13 minutes, a reason for every
// missing price and the CSFloat quota respected. Synthetic users and Steam responses; CSFloat and ECB are fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { CSFloatRefresh } from '../src/pricing/csfloat.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { FeedError, type Target, type RateInfo } from '../../../packages/pricing/src/csfloat.ts';

const ACTOR = 'fixture-owner', STEAM_ID = '76561198000000001';
const rate = async () => ({ date: '2026-12-18', rate: 1.2 });
const priced = { usd: 1200, eur: 1000 };
type Item = { name: string; type?: string; exterior?: string | null; descriptions?: unknown[] };
function inventory(items: Item[]) {
  return JSON.stringify({
    success: 1, total_inventory_count: items.length,
    assets: items.map((_, i) => ({ appid: 730, contextid: '2', assetid: String(1001 + i), classid: String(1 + i), instanceid: '0', amount: '1' })),
    descriptions: items.map((it, i) => ({ appid: 730, classid: String(1 + i), instanceid: '0', tradable: 1, market_hash_name: it.name, ...(it.descriptions ? { descriptions: it.descriptions } : {}),
      tags: [{ category: 'Type', internal_name: it.type ?? 'CSGO_Type_Rifle' }, ...(it.exterior === null ? [] : [{ category: 'Exterior', internal_name: it.exterior ?? 'WearCategory2' }])] })),
  });
}
async function fixture(items: Item[], fn: (db: Database) => Promise<void>) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true)', [ACTOR, STEAM_ID, 'Synthetic owner']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, STEAM_ID]);
    const sync = new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => inventory(items) })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 });
    assert.equal((await sync.sync(ACTOR)).result, 'OK');
    await fn(db);
  } finally { await db.close(); }
}
const allowNextRun = (db: Database) => db.exec("UPDATE pricing_refresh SET next_attempt_at=now()");
const age = (db: Database, interval: string) => db.exec(`UPDATE csfloat_quotes SET observed_at=now()-interval '${interval}'`);
const short = (t: Target) => t.name.replace(/ \(Field-Tested\)$/, '');
const states = async (db: Database) => Object.fromEntries((await db.query<{ title: string; price_state: string; quote_listings: number | null; price_known: boolean }>(
  'SELECT title,price_state,quote_listings,price_known FROM valued_inventory_items ORDER BY title')).map(r => [r.title, [r.price_state, r.quote_listings]]));

test('items in play refresh every 13 minutes, the rest every 6 hours', () => fixture(
  [{ name: 'AK-47 | A (Field-Tested)' }, { name: 'AK-47 | B (Field-Tested)' }, { name: 'Sticker | C', type: 'CSGO_Tool_Sticker', exterior: null }],
  async db => {
    const calls: string[] = [];
    const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); return priced; } });
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls.sort(), ['AK-47 | A', 'AK-47 | B', 'Sticker | C'], 'every tradable type is priced, stickers included');
    await age(db, '14 minutes'); await allowNextRun(db); calls.length = 0;
    await service.refresh();
    assert.deepEqual(calls, [], 'nothing in play: a 14-minute-old price is still current');
    await db.exec("UPDATE inventory_items SET listed=true WHERE title='AK-47 | B'"); await allowNextRun(db);
    await service.refresh();
    assert.deepEqual(calls, ['AK-47 | B'], 'a listed item is requoted every 13 minutes');
    await age(db, '6 hours 1 minute'); await allowNextRun(db); calls.length = 0;
    await service.refresh();
    assert.deepEqual(calls.sort(), ['AK-47 | A', 'AK-47 | B', 'Sticker | C']);
  }));

test('a price stays valid for 26 hours, and every missing price says why', () => fixture(
  [{ name: 'AK-47 | Priced (Field-Tested)' }, { name: 'AK-47 | Thin (Field-Tested)' }, { name: 'AK-47 | Broken (Field-Tested)' },
   { name: '★ Karambit | Doppler (Factory New)', type: 'CSGO_Type_Knife', exterior: 'WearCategory0' }],
  async db => {
    const observed = { listings: null as number | null, rate: null as RateInfo | null };
    const service = new CSFloatRefresh(db, { rate, observed, quote: async t => {
      if (short(t) === 'AK-47 | Broken') { observed.listings = null; throw new FeedError('UNAVAILABLE', 120, 500); }
      if (short(t) === 'AK-47 | Thin') { observed.listings = 2; return null; }
      observed.listings = 7; return priced;
    } });
    // Before any quote: pending, except the Doppler that has no phase yet.
    assert.deepEqual(await states(db), { '★ Karambit | Doppler': ['phase', null], 'AK-47 | Broken': ['pending', null], 'AK-47 | Priced': ['pending', null], 'AK-47 | Thin': ['pending', null] });
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(await states(db), { '★ Karambit | Doppler': ['phase', null], 'AK-47 | Broken': ['error', null], 'AK-47 | Priced': ['priced', null], 'AK-47 | Thin': ['thin', 2] });
    await age(db, '25 hours');
    assert.equal((await states(db))['AK-47 | Priced']![0], 'priced', 'a 25-hour-old estimate is still shown');
    await age(db, '27 hours');
    assert.deepEqual((await states(db))['AK-47 | Priced'], ['pending', null], 'after 26 hours it is pending again, never a stale price');
    const [row] = await db.query<{ price_known: boolean }>("SELECT price_known FROM valued_inventory_items WHERE title='AK-47 | Priced'");
    assert.equal(row!.price_known, false);
  }));

test('missing quota headers consume the last known budget and a stale client cannot overrule storage', () => fixture(
  ['A','B','C'].map(x => ({ name: `AK-47 | ${x} (Field-Tested)` })),
  async db => {
    const header = { limit: 100, remaining: 6, resetAt: new Date(Date.now()+3600_000).toISOString() };
    const observed = { listings: 5, rate: null as RateInfo|null };
    let calls = 0;
    const service = new CSFloatRefresh(db, { rate, observed, quote: async () => {
      observed.rate = ++calls === 1 ? header : null;
      return priced;
    }});
    assert.equal(await service.refresh(), 'OK');
    assert.equal(calls, 2);
    await allowNextRun(db);
    observed.rate = header;
    assert.equal(await service.refresh(), 'RATE_LIMITED');
    assert.equal(calls, 2);
  }));

test('the CSFloat quota is stored and a reserve is kept until it resets', () => fixture(
  ['A', 'B', 'C', 'D'].map(x => ({ name: `AK-47 | ${x} (Field-Tested)` })),
  async db => {
    const reset = new Date(Date.now() + 40 * 60_000).toISOString();
    const observed = { listings: 5 as number | null, rate: null as RateInfo | null };
    const calls: string[] = [];
    // 100 requests per window; the second answer leaves 5, which is the 5 % reserve.
    const service = new CSFloatRefresh(db, { rate, observed, quote: async t => { calls.push(short(t)); observed.rate = { limit: 100, remaining: calls.length === 1 ? 50 : 5, resetAt: reset }; return priced; } });
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls, ['AK-47 | A', 'AK-47 | B'], 'stops before eating into the reserve');
    const [row] = await db.query<{ rate_limit: number; rate_remaining: number; wait: number }>(
      "SELECT rate_limit,rate_remaining,extract(epoch FROM next_attempt_at-now())::int AS wait FROM pricing_refresh WHERE provider='csfloat'");
    assert.equal(row!.rate_limit, 100); assert.equal(row!.rate_remaining, 5);
    assert.ok(row!.wait > 38 * 60 && row!.wait <= 40 * 60, 'next run waits for the reset');
    // A restarted worker (new client, no headers seen yet) still honours the stored quota.
    await allowNextRun(db); calls.length = 0;
    const fresh = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(short(t)); return priced; } });
    assert.equal(await fresh.refresh(), 'RATE_LIMITED');
    assert.deepEqual(calls, []);
  }));

test('S07-E: applied stickers and charms get a reference price, refreshed every 24 hours', () => {
  const root = 'https://cdn.steamstatic.com/apps/730/icons/econ/';
  return fixture([{ name: 'AK-47 | A (Field-Tested)', descriptions: [
    { type: 'html', name: 'sticker_info', value: `<img src="${root}stickers/x/koi.abc.png"><img src="${root}stickers/x/koi.abc.png"><br>Sticker: KOI (Holo) | Copenhagen 2024, KOI (Holo) | Copenhagen 2024` },
    { type: 'html', name: 'keychain_info', value: `<img src="${root}keychains/x/cat.abc.png"><br>Charm: Lil' Cat` }] }],
  async db => {
    const calls: string[] = [];
    const service = new CSFloatRefresh(db, { rate, quote: async t => { calls.push(t.name); return t.name.startsWith('AK-47') ? priced : { usd: 600, eur: 500 }; } });
    assert.equal(await service.refresh(), 'OK');
    assert.deepEqual(calls, ['AK-47 | A (Field-Tested)', "Charm | Lil' Cat", 'Sticker | KOI (Holo) | Copenhagen 2024'], 'the item first, each accessory once');
    const [row] = await db.query<{ accessory_prices: Record<string, number> }>('SELECT accessory_prices FROM valued_inventory_items');
    assert.deepEqual(row!.accessory_prices, { "Charm | Lil' Cat": 500, 'Sticker | KOI (Holo) | Copenhagen 2024': 500 });
    await age(db, '7 hours'); await allowNextRun(db); calls.length = 0;
    await service.refresh();
    assert.deepEqual(calls, ['AK-47 | A (Field-Tested)'], 'accessories wait 24 hours');
    await age(db, '24 hours 1 minute'); await allowNextRun(db); calls.length = 0;
    await service.refresh();
    assert.deepEqual(calls.sort(), ["AK-47 | A (Field-Tested)", "Charm | Lil' Cat", 'Sticker | KOI (Holo) | Copenhagen 2024']);
  });
});

test('listed error waits 30 minutes and an idle cycle is healthy',()=>fixture([{name:'AK-47 | A (Field-Tested)'}],async db=>{
 await db.exec("UPDATE inventory_items SET listed=true");
 let calls=0;
 const service=new CSFloatRefresh(db,{rate,quote:async()=>{
  if(++calls===1)throw new FeedError('UNAVAILABLE',120,404);
  return priced;
 }});
 assert.equal(await service.refresh(),'UNAVAILABLE');
 await age(db,'29 minutes');await allowNextRun(db);
 assert.equal(await service.refresh(),'OK');
 assert.equal(calls,1);
 assert.equal((await db.query("SELECT last_success_at IS NOT NULL AS healthy FROM pricing_refresh"))[0]?.healthy,true);
 await age(db,'30 minutes');await allowNextRun(db);
 assert.equal(await service.refresh(),'OK');assert.equal(calls,2);
}));
