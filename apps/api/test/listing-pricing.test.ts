// S09-A: listing terms (asking margin, optional maximum discount). Advisory only: offers are never blocked.
// Synthetic DB identities and responses only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { MarketplaceService } from '../src/service.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { ListingInput } from '../../../packages/contracts/src/index.ts';

const ACTOR = 'fixture-owner', OTHER = 'fixture-counterparty', ID = '76561198000000001';
const response = (ids: string[]) => JSON.stringify({ success: 1, total_inventory_count: ids.length,
  assets: ids.map(assetid => ({ appid: 730, contextid: '2', assetid, classid: '1', instanceid: '0', amount: '1' })),
  descriptions: [{ appid: 730, classid: '1', instanceid: '0', tradable: 1, market_hash_name: 'AK-47 | Redline (Field-Tested)', tags: [{ category: 'Type', internal_name: 'CSGO_Type_Rifle' }, { category: 'Exterior', internal_name: 'WearCategory2' }] }] });
async function fixture(fn: (db: Database, market: MarketplaceService, ids: string[]) => Promise<void>) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true),($4,NULL,$5,false)', [ACTOR, ID, 'Synthetic owner', OTHER, 'Synthetic counterparty']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2),($3,'123','YQ==.YQ==.YQ==',1,NULL)", [ACTOR, ID, OTHER]);
    await new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => response(['101', '102']) })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 }).sync(ACTOR);
    const market = new MarketplaceService(db);
    await fn(db, market, (await market.inventory(ACTOR)).map(x => String(x.id)));
  } finally { await db.close(); }
}
const terms = (rows: Record<string, unknown>[]) => rows.filter(r => r.listing_id).map(r => [r.ask_margin_pct, r.max_discount_pct]);

test('a listing stores its asking margin and optional maximum discount; defaults are +8 % and no minimum', () => fixture(async (_db, market, [a, b]) => {
  await market.createListing(ACTOR, { assetId: a!, wants: { kind: 'open' } });
  await market.createListing(ACTOR, { assetId: b!, marginPct: 12.5, maxDiscountPct: 10, wants: { kind: 'open' } });
  assert.deepEqual(terms(await market.inventory(ACTOR) as Record<string, unknown>[]), [[8, null], [12.5, 10]]);
  assert.deepEqual(terms(await market.market(OTHER) as Record<string, unknown>[]).sort(), [[12.5, 10], [8, null]]);
  assert.deepEqual(terms(await market.traderInventory(OTHER, ACTOR) as Record<string, unknown>[]), [[8, null], [12.5, 10]]);
  // Editing the listing replaces its terms.
  await market.createListing(ACTOR, { assetId: b!, marginPct: 0, maxDiscountPct: null, wants: { kind: 'open' } });
  assert.deepEqual(terms(await market.inventory(ACTOR) as Record<string, unknown>[]), [[8, null], [0, null]]);
}));

test('listing terms are bounded', () => {
  assert.deepEqual(ListingInput.parse({ assetId: 'a1', wants: { kind: 'open' } }).marginPct, 8);
  assert.equal(ListingInput.parse({ assetId: 'a1', wants: { kind: 'open' } }).maxDiscountPct, null);
  for (const bad of [{ marginPct: -91 }, { marginPct: 501 }, { maxDiscountPct: -1 }, { maxDiscountPct: 96 }])
    assert.throws(() => ListingInput.parse({ assetId: 'a1', wants: { kind: 'open' }, ...bad }), JSON.stringify(bad));
});

test('S26-Y: an own price replaces the margin, is public, survives a bulk edit and ends with the listing', () => fixture(async (db, market, [a, b]) => {
  const own = async () => (await market.inventory(ACTOR) as Record<string, unknown>[]).map(r => [r.id, r.ask_minor ?? null]).sort();
  await market.createListing(ACTOR, { assetId: a!, askMinor: 90000, wants: { kind: 'open' } });
  await market.createListing(ACTOR, { assetId: b!, wants: { kind: 'open' } });
  assert.deepEqual(await own(), [[a, 90000], [b, null]].sort());
  const id = (await market.market(OTHER) as Record<string, unknown>[]).find(x => x.ask_minor === 90000)?.listing_id;
  assert.equal((await market.publicListing(String(id)) as Record<string, unknown>).ask_minor, 90000, 'visitors see it too');
  await market.createListings(ACTOR, { assetIds: [a!, b!], marginPct: 20, wants: { kind: 'open' } });
  assert.deepEqual(await own(), [[a, 90000], [b, null]].sort(), 'the margin of a bulk edit does not erase it');
  await market.closeListings(ACTOR, [a!]);
  await market.createListings(ACTOR, { assetIds: [a!], wants: { kind: 'open' } });
  assert.deepEqual(await own(), [[a, null], [b, null]].sort(), 'a new listing starts without it');
  await assert.rejects(db.query('UPDATE listings SET ask_minor=0 WHERE asset_id=$1', [a]));
  const input = (askMinor: unknown) => ListingInput.safeParse({ assetId: 'x', askMinor, wants: { kind: 'open' } }).success;
  assert.deepEqual([null, 1, 100_000_000, 0, -5, 1.5, 100_000_001, '900'].map(input), [true, true, true, false, false, false, false, false]);
}));
