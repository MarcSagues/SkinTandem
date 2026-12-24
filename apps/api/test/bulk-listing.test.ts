// S10-E: list many skins at once. One write; per-skin results; account-level refusals stop the request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { MarketplaceService } from '../src/service.ts';
import { ApiError } from '../src/errors.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { BulkListingInput } from '../../../packages/contracts/src/index.ts';

const ACTOR = 'fixture-owner', OTHER = 'fixture-counterparty', ID = '76561198000000001';
const response = (ids: string[]) => JSON.stringify({ success: 1, total_inventory_count: ids.length,
  assets: ids.map(assetid => ({ appid: 730, contextid: '2', assetid, classid: '1', instanceid: '0', amount: '1' })),
  descriptions: [{ appid: 730, classid: '1', instanceid: '0', tradable: 1, market_hash_name: 'AK-47 | Redline (Field-Tested)', tags: [{ category: 'Type', internal_name: 'CSGO_Type_Rifle' }, { category: 'Exterior', internal_name: 'WearCategory2' }] }] });
async function fixture(fn: (db: Database, market: MarketplaceService, ids: string[]) => Promise<void>, tradeUrl = true) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true),($4,NULL,$5,false)', [ACTOR, ID, 'Synthetic owner', OTHER, 'Synthetic counterparty']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, ID]);
    await new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => response(['101', '102', '103']) })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 }).sync(ACTOR);
    if (!tradeUrl) await db.query('DELETE FROM steam_trading_setup WHERE user_id=$1', [ACTOR]);
    const market = new MarketplaceService(db);
    await fn(db, market, (await market.inventory(ACTOR)).map(x => String(x.id)));
  } finally { await db.close(); }
}

test('lists every given skin with the same terms and reports the ones it skipped', () => fixture(async (db, market, [a, b, c]) => {
  await db.query('UPDATE inventory_items SET tradable=false WHERE id=$1', [c]);
  const result = await market.createListings(ACTOR, { assetIds: [a!, b!, c!], marginPct: 10, maxDiscountPct: 5, wants: { kind: 'open' } });
  assert.deepEqual(result, { listed: [a, b], skipped: [{ assetId: c, code: 'ASSET_UNAVAILABLE' }] });
  const rows = (await market.inventory(ACTOR) as Record<string, unknown>[]).filter(r => r.listing_id).map(r => [r.id, r.ask_margin_pct, r.max_discount_pct]);
  assert.deepEqual(rows, [[a, 10, 5], [b, 10, 5]]);
  assert.equal((await market.market(OTHER)).length, 2);
}));

test('an account-level refusal (no Trade URL) stops the whole request instead of skipping every skin', () => fixture(async (_db, market, ids) => {
  await assert.rejects(market.createListings(ACTOR, { assetIds: ids, wants: { kind: 'open' } }), (e: unknown) => e instanceof ApiError && e.code === 'TRADE_URL_REQUIRED');
}, false));

test('bulk input is bounded and has the single-listing defaults', () => {
  const v = BulkListingInput.parse({ assetIds: ['a1'], wants: { kind: 'open' } });
  assert.equal(v.marginPct, 8); assert.equal(v.maxDiscountPct, null);
  assert.throws(() => BulkListingInput.parse({ assetIds: [], wants: { kind: 'open' } }));
  assert.throws(() => BulkListingInput.parse({ assetIds: ['a1', 'a1'], wants: { kind: 'open' } }));
  assert.throws(() => BulkListingInput.parse({ assetIds: Array.from({ length: 1001 }, (_, i) => 'a' + i), wants: { kind: 'open' } }));
});

test('S26-F: editing several listings changes the margin and keeps what each one accepted and its minimum', () => fixture(async (db, market, [a, b, c]) => {
  await market.createListing(ACTOR, { assetId: a!, marginPct: 5, maxDiscountPct: 12, wants: { kind: 'category', category: 'knife' } });
  await market.createListing(ACTOR, { assetId: b!, marginPct: 5, maxDiscountPct: null, wants: { kind: 'range', minMinor: 100, maxMinor: 200 } });
  const of = async () => (await db.query<Record<string, unknown>>("SELECT asset_id,wanted_kind,wanted_category,wanted_min_minor,ask_margin_pct::float8 AS m,max_discount_pct::float8 AS d FROM listings ORDER BY asset_id")).map(r => [r.asset_id, r.wanted_kind, r.wanted_category, r.wanted_min_minor, r.m, r.d]);
  await market.createListings(ACTOR, BulkListingInput.parse({ assetIds: [a, b, c], marginPct: -3, wants: { kind: 'open' }, keep: ['wants', 'discount'] }));
  assert.deepEqual(await of(), [[a, 'category', 'knife', null, -3, 12], [b, 'range', null, 100, -3, null], [c, 'open', null, null, -3, null]]);
  await market.createListings(ACTOR, BulkListingInput.parse({ assetIds: [a, b], marginPct: 0, maxDiscountPct: 4, wants: { kind: 'open' } }));
  assert.deepEqual((await of()).slice(0, 2), [[a, 'open', null, null, 0, 4], [b, 'open', null, null, 0, 4]]);
}));
