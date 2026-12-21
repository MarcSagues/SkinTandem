// S14-C (Marc, 2026-12-21): before an offer, check that the seller still holds the skin on Steam.
// Synthetic users and a fake public-inventory endpoint; no Steam request is made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { MarketplaceService } from '../src/service.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';

const SELLER = 'fixture-seller', ID = '76561198000000001';
const page = (ids: string[]) => JSON.stringify({ success: 1, total_inventory_count: ids.length,
  assets: ids.map(assetid => ({ appid: 730, contextid: '2', assetid, classid: '1', instanceid: '0', amount: '1' })),
  descriptions: [{ appid: 730, classid: '1', instanceid: '0', tradable: 1, market_hash_name: 'AK-47 | Redline (Field-Tested)', tags: [{ category: 'Type', internal_name: 'CSGO_Type_Rifle' }, { category: 'Exterior', internal_name: 'WearCategory2' }] }] });
type Reply = { status: number; body: string };
async function fixture(fn: (ctx: { db: Database; sync: InventorySyncService; ids: string[]; steam: { reply: Reply; calls: number } }) => Promise<void>) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true)', [SELLER, ID, 'Synthetic seller']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [SELLER, ID]);
    const steam = { reply: { status: 200, body: page(['101', '102']) } as Reply, calls: 0 };
    const sync = new InventorySyncService(db, new SteamInventoryClient(async () => { steam.calls++; return { status: steam.reply.status, headers: { get: () => null }, text: async () => steam.reply.body }; }), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 });
    assert.equal((await sync.sync(SELLER)).result, 'OK');
    const market = new MarketplaceService(db);
    const ids = (await market.inventory(SELLER)).map(x => String(x.id));
    await market.createListings(SELLER, { assetIds: ids, marginPct: 8, maxDiscountPct: null, wants: { kind: 'open' } });
    steam.calls = 0;
    await fn({ db, sync, ids, steam });
  } finally { await db.close(); }
}
const age = (db: Database) => db.exec("UPDATE steam_inventory_sync SET last_success_at=now()-interval '2 minutes',last_attempt_at=now()-interval '2 minutes'");
const activeListings = async (db: Database) => Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM listings WHERE status='active'"))[0]!.n);

test('a read from the last minute is trusted: no Steam request', () => fixture(async ({ sync, ids, steam }) => {
  assert.deepEqual(await sync.verifyHolding(SELLER, [ids[0]!]), { verified: true, missing: [] });
  assert.equal(steam.calls, 0);
}));

test('sold elsewhere: the re-read finds it gone, the listing closes and the offer can be refused', () => fixture(async ({ db, sync, ids, steam }) => {
  await age(db);
  steam.reply = { status: 200, body: page(['102']) };
  const r = await sync.verifyHolding(SELLER, ids);
  assert.equal(steam.calls, 1);
  assert.equal(r.verified, true);
  assert.equal(r.missing.length, 1);
  assert.equal(await activeListings(db), 1, 'the sold skin left the Market');
  // A second check right after does not ask Steam again.
  await sync.verifyHolding(SELLER, ids);
  assert.equal(steam.calls, 1);
}));

test('Steam unavailable: nothing changes for the seller and the result says "not verified"', () => fixture(async ({ db, sync, ids, steam }) => {
  await age(db);
  const before = await db.query('SELECT last_result,last_success_at FROM steam_inventory_sync WHERE user_id=$1', [SELLER]);
  for (const status of [500, 429]) {
    await db.exec("UPDATE steam_inventory_sync SET last_attempt_at=now()-interval '2 minutes'");
    steam.reply = { status, body: '' };
    assert.deepEqual(await sync.verifyHolding(SELLER, ids), { verified: false, missing: [] }, String(status));
  }
  assert.deepEqual(await db.query('SELECT last_result,last_success_at FROM steam_inventory_sync WHERE user_id=$1', [SELLER]), before, 'no failure recorded');
  assert.equal(await activeListings(db), 2, 'listings stay up');
  assert.equal((await db.query("SELECT attempt_id FROM steam_inventory_sync"))[0]?.attempt_id, null, 'lease released');
}));

test('demo items are not checked against Steam', () => fixture(async ({ db, sync, steam }) => {
  await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known) VALUES('demo-1',$1,'k','AK-47 | Demo','rifle','FT',0.2,100,'EUR',true,false,'demo',now(),true)", [SELLER]);
  assert.deepEqual(await sync.verifyHolding(SELLER, ['demo-1']), { verified: true, missing: [] });
  assert.equal(steam.calls, 0);
}));
