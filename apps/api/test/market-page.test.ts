// S10-J: the Market used to send at most 100 listings and filter them in the browser, so most of a big
// inventory never appeared (Marc, 2026-12-21). Now filters, search and sort cover every listing and pages are served.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { MarketplaceService } from '../src/service.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { MarketQuery } from '../../../packages/contracts/src/index.ts';
import { fuzzyMatches } from '../src/market-search.ts';

const ACTOR = 'fixture-owner', OTHER = 'fixture-counterparty', ID = '76561198000000001';
const RIFLES = 125, STICKERS = 5;
const ICON = '-9a81dlWLwJ2UUGcVs_nsVtzdOEdtWwKGZZLQHTxDZ7I56KU0Zwwo4NUX4oFJZEHLbXH5ApeO4YmlhxYQknCRvCo04DEVlxkKgpot7HxfDhjxszJemkV09-5lpKKqPrxN7LEmyVQ7MEpiLuSrYmnjQO3-UdsZGHyd4_Bd1RvNQ7T_FDrw-_ng5Pu75iY1zI97bhLsvQz';
function inventory() {
  const assets = [...Array(RIFLES + STICKERS)].map((_, i) => ({ appid: 730, contextid: '2', assetid: String(1000 + i), classid: i < RIFLES ? '1' : '2', instanceid: '0', amount: '1' }));
  return JSON.stringify({ success: 1, total_inventory_count: assets.length, assets, descriptions: [
    { appid: 730, classid: '1', instanceid: '0', tradable: 1, market_hash_name: 'AK-47 | Redline (Field-Tested)', tags: [{ category: 'Type', internal_name: 'CSGO_Type_Rifle' }, { category: 'Exterior', internal_name: 'WearCategory2' }, { category: 'Rarity', internal_name: 'Rarity_Mythical_Weapon', localized_tag_name: 'Classified', color: 'd32ce6' }, { category: 'ItemSet', internal_name: 'set_community_1', localized_tag_name: 'The Phoenix Collection' }] },
    { appid: 730, classid: '2', instanceid: '0', tradable: 1, market_hash_name: 'Sticker | KOI (Holo) | Copenhagen 2024', icon_url: ICON, tags: [{ category: 'Type', internal_name: 'CSGO_Tool_Sticker' }] }] });
}
async function fixture(fn: (db: Database, market: MarketplaceService, ids: string[]) => Promise<void>) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true),($4,NULL,$5,false)', [ACTOR, ID, 'Synthetic owner', OTHER, 'Synthetic counterparty']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, ID]);
    await new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => inventory() })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 }).sync(ACTOR);
    await db.exec("INSERT INTO skinport_catalog(market_hash_name,variant,price_minor,observed_at,quantity) VALUES('AK-47 | Redline (Field-Tested)','',1000,now(),50)");
    const market = new MarketplaceService(db);
    const ids = (await market.inventory(ACTOR)).map(x => String(x.id));
    const r = await market.createListings(ACTOR, { assetIds: ids.slice(0, 100), marginPct: 8, maxDiscountPct: null, wants: { kind: 'open' } });
    const r2 = await market.createListings(ACTOR, { assetIds: ids.slice(100), marginPct: 8, maxDiscountPct: null, wants: { kind: 'open' } });
    assert.equal(r.listed.length + r2.listed.length, RIFLES + STICKERS);
    await fn(db, market, ids);
  } finally { await db.close(); }
}
const page = (market: MarketplaceService, q: Record<string, string> = {}) => market.marketPage(OTHER, MarketQuery.parse(q));

test('every listing is reachable page by page, past the old 100 cap', () => fixture(async (_db, market) => {
  assert.equal((await market.market(OTHER)).length, 100, 'the legacy endpoint still caps at 100');
  const seen = new Set<string>();
  let cursor: string | null = null, pages = 0;
  do {
    const p = await page(market, cursor ? { cursor } : {});
    assert.equal(p.total, RIFLES + STICKERS);
    assert.ok(p.items.length <= 48);
    for (const x of p.items) seen.add(String(x.listing_id));
    cursor = p.nextCursor; pages++;
  } while (cursor);
  assert.equal(seen.size, RIFLES + STICKERS);
  assert.equal(pages, 3);
}));

test('category counts cover every listing and ignore the category filter; each category gets a Steam icon', () => fixture(async (_db, market) => {
  const p = await page(market, { category: 'sticker' });
  assert.equal(p.total, STICKERS);
  assert.deepEqual(p.counts, { rifle: RIFLES, sticker: STICKERS });
  assert.equal(p.icons.sticker, ICON);
  assert.ok(p.items.every(x => x.category === 'sticker'));
}));

test('search is fuzzy and covers wear names, not traders', () => fixture(async (_db, market) => {
  assert.equal((await page(market, { q: 'koi' })).total, STICKERS);
  assert.equal((await page(market, { q: 'redlime' })).total, RIFLES, 'one typo is tolerated');
  assert.equal((await page(market, { q: 'synthetic owner' })).total, 0, 'S26-AW: traders have their own search');
  assert.equal((await page(market, { q: 'field-tested', wear: 'FT' })).total, RIFLES);
  assert.equal((await page(market, { wear: 'FN,MW' })).total, 0);
  assert.equal(fuzzyMatches('AK-47 | Redline', 'redlime'), true);
  assert.equal((await page(market, { q: 'ak47 redline' })).total, RIFLES, 'S07-J: ak47 finds AK-47 in the Market too');
}));

test('sort by newest and by best deal (lowest asking margin first)', () => fixture(async (db, market, ids) => {
  await db.query("UPDATE listings SET created_at=now()+interval '1 minute' WHERE asset_id=$1", [ids[7]]);
  assert.equal((await page(market, { sort: 'newest' })).items[0]!.id, ids[7]);
  await db.query('UPDATE listings SET ask_margin_pct=-5 WHERE asset_id=$1', [ids[42]]);
  await db.query('UPDATE listings SET ask_margin_pct=2 WHERE asset_id=$1', [ids[43]]);
  const best = (await page(market, { sort: 'best-deal' })).items;
  assert.deepEqual([best[0]!.id, best[1]!.id], [ids[42], ids[43]]);
  assert.ok(best.slice(0, RIFLES).every(x => x.category === 'rifle'), 'priced listings before unpriced ones');
}));

test('S10-M: a trader profile lists only that trader\'s listings', () => fixture(async (_db, market) => {
  assert.equal((await page(market, { owner: ACTOR })).total, RIFLES + STICKERS);
  assert.equal((await page(market, { owner: OTHER })).total, 0);
}));

test('S10-N: weapon tabs, price, float, StatTrak/Souvenir, sticker and charm filters', () => fixture(async (_db, market) => {
  const all = await page(market);
  assert.deepEqual(all.weapons, { rifle: { 'AK-47': RIFLES }, sticker: { Sticker: STICKERS } });
  assert.equal((await page(market, { category: 'rifle', weapon: 'AK-47' })).total, RIFLES);
  assert.equal((await page(market, { category: 'rifle', weapon: 'AWP' })).total, 0);
  // Rifles are priced at 1000 cents (Skinport); stickers have no price, so any price filter leaves them out.
  assert.equal((await page(market, { minPrice: '900', maxPrice: '1100' })).total, RIFLES);
  assert.equal((await page(market, { minPrice: '2000' })).total, 0);
  assert.equal((await page(market, { special: 'normal' })).total, RIFLES + STICKERS);
  assert.equal((await page(market, { special: 'stattrak,souvenir' })).total, 0);
  assert.equal((await page(market, { minFloat: '0', maxFloat: '0.5' })).total, 0, 'items without a float are left out of a float filter');
  assert.equal((await page(market, { sticker: 'koi' })).total, 0, 'no applied stickers in this fixture');
  assert.equal((await page(market, { charm: 'cat' })).total, 0);
}));

test('S10-N: weapon and special names come from the title', async () => {
  const { weaponOf, specialOf } = await import('../src/market-search.ts');
  assert.equal(weaponOf('★ StatTrak™ Karambit | Fade (Factory New)'), 'Karambit');
  assert.equal(weaponOf('Souvenir AWP | Dragon Lore (Field-Tested)'), 'AWP');
  assert.equal(weaponOf('Sticker | KOI (Holo) | Copenhagen 2024'), 'Sticker');
  assert.equal(specialOf('★ StatTrak™ Karambit | Fade'), 'stattrak');
  assert.equal(specialOf('Souvenir AWP | Dragon Lore'), 'souvenir');
  assert.equal(specialOf('★ Karambit | Fade'), 'normal');
});

test('S10-Q: an open category lists its skins with the lowest price, and a skin can be picked', () => fixture(async (_db, market) => {
  const rifles = await page(market, { category: 'rifle' });
  assert.deepEqual(rifles.skins.map(x => [x.name, x.weapon, x.count, x.minPrice, x.wears]), [['AK-47 | Redline', 'AK-47', RIFLES, 1000, { FT: 1000 }]]);
  assert.equal(rifles.skins[0]!.color, 'd32ce6', 'the card takes the rarity colour (S07-M)');
  assert.deepEqual((await page(market)).skins, [], 'no category: no strip');
  assert.equal((await page(market, { category: 'rifle', skin: 'AK-47 | Redline' })).total, RIFLES);
  assert.equal((await page(market, { category: 'rifle', skin: 'AK-47 | Vulcan' })).total, 0);
  const { skinOf, skinKey } = await import('../src/market-search.ts');
  assert.equal(skinKey('★ Butterfly Knife | Doppler', 'Phase 2'), 'Butterfly Knife | Doppler (Phase 2)');
  assert.equal(skinKey('★ Karambit | Gamma Doppler', 'Emerald'), 'Karambit | Gamma Doppler (Emerald)');
  assert.equal(skinKey('★ Karambit | Gamma Doppler', null), 'Karambit | Gamma Doppler');
  assert.equal(skinKey('AK-47 | Redline', 'Phase 2'), 'AK-47 | Redline', 'only Dopplers carry a phase');
  assert.equal(skinOf('★ StatTrak™ Karambit | Fade'), 'Karambit | Fade');
}));

test('S07-M: the sync stores rarity, colour and collection, and the Market returns them', () => fixture(async (_db, market) => {
  const ak = (await page(market, { category: 'rifle', limit: '1' })).items[0] as unknown as { rarity: string; rarity_color: string; collection: string };
  assert.deepEqual([ak.rarity, ak.rarity_color, ak.collection], ['Classified', 'd32ce6', 'The Phoenix Collection']);
  const sticker = (await page(market, { category: 'sticker', limit: '1' })).items[0] as unknown as { rarity: string | null };
  assert.equal(sticker.rarity, null);
}));

test('query input is bounded', () => {
  assert.equal(MarketQuery.safeParse({ limit: '101' }).success, false);
  assert.equal(MarketQuery.safeParse({ wear: 'XX' }).success, false);
  assert.equal(MarketQuery.safeParse({ sort: 'random' }).success, false);
  assert.equal(MarketQuery.safeParse({ extra: '1' }).success, false);
  assert.equal(MarketQuery.safeParse({ minFloat: '1.5' }).success, false);
  assert.equal(MarketQuery.safeParse({ special: 'gold' }).success, false);
  assert.equal(MarketQuery.safeParse({ minPrice: '-1' }).success, false);
  assert.deepEqual(MarketQuery.parse({}), { wear: [], acceptsOwn: false, hideMine: false, special: [], sort: 'value-low', cursor: 0, limit: 48 });
});
