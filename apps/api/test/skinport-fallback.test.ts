// S08-F / ADR-012: Skinport backs CSFloat up whenever CSFloat has no current estimate.
// Synthetic users and Steam responses; CSFloat, ECB and Skinport are fakes or fixture rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { CSFloatRefresh } from '../src/pricing/csfloat.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { FeedError, type Target } from '../../../packages/pricing/src/csfloat.ts';

const ACTOR = 'fixture-owner', STEAM_ID = '76561198000000001';
const rate = async () => ({ date: '2026-12-18', rate: 1.2 });
const ROOT = 'https://cdn.steamstatic.com/apps/730/icons/econ/';
const SLAB = 'Sticker Slab: KOI (Holo) | Copenhagen 2024';
type Item = { name: string; type?: string; exterior?: string | null; descriptions?: unknown[] };
function inventory(items: Item[]) {
  return JSON.stringify({
    success: 1, total_inventory_count: items.length,
    assets: items.map((_, i) => ({ appid: 730, contextid: '2', assetid: String(1001 + i), classid: String(1 + i), instanceid: '0', amount: '1' })),
    descriptions: items.map((it, i) => ({ appid: 730, classid: String(1 + i), instanceid: '0', tradable: 1, market_hash_name: it.name, ...(it.descriptions ? { descriptions: it.descriptions } : {}),
      tags: [{ category: 'Type', internal_name: it.type ?? 'CSGO_Type_Rifle' }, ...(it.exterior === null ? [] : [{ category: 'Exterior', internal_name: it.exterior ?? 'WearCategory2' }])] })),
  });
}
const ITEMS: Item[] = [
  { name: 'AK-47 | Priced (Field-Tested)' },
  { name: 'AK-47 | Thin (Field-Tested)', descriptions: [
    { type: 'html', name: 'sticker_info', value: `<img src="${ROOT}stickers/x/koi.abc.png"><br>Sticker: KOI (Holo) | Copenhagen 2024` },
    { type: 'html', name: 'keychain_info', value: `<div id="keychain_info"><center><img src="${ROOT}stickers/x/koi_slab.abc.png" title="${SLAB}"><br>${SLAB}</center></div>` }] },
  { name: 'AK-47 | Broken (Field-Tested)' },
  { name: 'AK-47 | Nowhere (Field-Tested)' },
  { name: '★ Karambit | Doppler (Factory New)', type: 'CSGO_Type_Knife', exterior: 'WearCategory0' },
];
async function fixture(fn: (db: Database, sync: InventorySyncService) => Promise<void>) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true)', [ACTOR, STEAM_ID, 'Synthetic owner']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, STEAM_ID]);
    const sync = new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => inventory(ITEMS) })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 });
    assert.equal((await sync.sync(ACTOR)).result, 'OK');
    // CSFloat: one item priced, one with 2 listings, one failing; the slab has no listings, the sticker is priced.
    const observed = { listings: null as number | null, rate: null };
    const short = (t: Target) => t.name.replace(/ \((Field-Tested|Factory New)\)$/, '');
    const csfloat = new CSFloatRefresh(db, { rate, observed, quote: async t => {
      const n = short(t);
      if (n === 'AK-47 | Broken') { observed.listings = null; throw new FeedError('UNAVAILABLE', 120, 500); }
      if (n === 'AK-47 | Thin' || n === 'AK-47 | Nowhere' || n.startsWith('Sticker Slab')) { observed.listings = n === 'AK-47 | Thin' ? 2 : 0; return null; }
      observed.listings = 7; return { usd: 1200, eur: 1000 };
    } });
    assert.equal(await csfloat.refresh(), 'OK');
    // Skinport catalog, refreshed afterwards (its worker runs beside CSFloat's).
    await db.exec(`INSERT INTO skinport_catalog(market_hash_name,variant,price_minor,observed_at,quantity) VALUES
      ('AK-47 | Priced (Field-Tested)','',9999,now(),40),
      ('AK-47 | Thin (Field-Tested)','',800,now(),12),
      ('AK-47 | Broken (Field-Tested)','',600,now(),5),
      ('Sticker Slab | KOI (Holo) | Copenhagen 2024','',350,now(),3),
      ('Sticker | KOI (Holo) | Copenhagen 2024','',9999,now(),80),
      ('★ Karambit | Doppler (Factory New)','',150000,now(),9),
      ('★ Karambit | Doppler (Factory New)','Ruby',900000,now(),1)`);
    await db.exec(`INSERT INTO pricing_refresh(provider,last_attempt_at,last_success_at,last_result,quote_count,next_attempt_at)
      VALUES('skinport',now()+interval '1 second',now(),'OK',7,now()+interval '10 minutes')`);
    await fn(db, sync);
  } finally { await db.close(); }
}
type Row = { title: string; price_minor: number; price_known: boolean; price_state: string; quote_listings: number | null; price_source: string | null; accessory_prices: Record<string, number> | null };
const rows = async (db: Database) => Object.fromEntries((await db.query<Row>(
  'SELECT title,price_minor,price_known,price_state,quote_listings,price_source,accessory_prices FROM valued_inventory_items ORDER BY title')).map(r => [r.title, r]));

test('CSFloat stays first; Skinport fills thin, failed and unlisted items and says so', () => fixture(async db => {
  const r = await rows(db);
  assert.equal(r['AK-47 | Priced']!.price_minor, 1000, 'a current CSFloat estimate always wins');
  assert.match(r['AK-47 | Priced']!.price_source!, /^CSFloat/);
  for (const [title, price] of [['AK-47 | Thin', 800], ['AK-47 | Broken', 600]] as const) {
    assert.equal(r[title]!.price_minor, price);
    assert.equal(r[title]!.price_state, 'priced');
    assert.equal(r[title]!.quote_listings, null, 'no "only N listings" reason once the fallback priced it');
    assert.match(r[title]!.price_source!, /^Skinport \(listing median\) · fallback/);
  }
  assert.deepEqual([r['AK-47 | Nowhere']!.price_state, r['AK-47 | Nowhere']!.quote_listings, r['AK-47 | Nowhere']!.price_known], ['thin', 0, false], 'no source at all: still unpriced, never zero-valued');
  assert.equal(r['★ Karambit | Doppler']!.price_state, 'phase', 'a phase-less Doppler is never priced from the Skinport catalog either');
  assert.deepEqual(r['AK-47 | Thin']!.accessory_prices, { 'Sticker | KOI (Holo) | Copenhagen 2024': 1000, 'Sticker Slab | KOI (Holo) | Copenhagen 2024': 350 },
    'sticker from CSFloat, slab from the Skinport fallback');
}));

test('a stale Skinport catalog is never used as a fallback', () => fixture(async db => {
  await db.exec("UPDATE skinport_catalog SET observed_at=now()-interval '25 hours'");
  const r = await rows(db);
  assert.deepEqual([r['AK-47 | Thin']!.price_state, r['AK-47 | Thin']!.quote_listings, r['AK-47 | Thin']!.price_known], ['thin', 2, false]);
  assert.equal(r['AK-47 | Broken']!.price_state, 'error');
  assert.deepEqual(r['AK-47 | Thin']!.accessory_prices, { 'Sticker | KOI (Holo) | Copenhagen 2024': 1000 });
}));

test('CSFloat stays the main feed while it runs, even when Skinport refreshed last; status reports the fallback', () => fixture(async (db, sync) => {
  assert.equal((await db.query<{ f: string }>('SELECT main_price_feed() AS f'))[0]!.f, 'csfloat');
  const pricing = (await sync.status(ACTOR)).pricing as { provider: string; fallback: { provider: string; quoteCount: number; fresh: boolean } | null };
  assert.equal(pricing.provider, 'csfloat');
  assert.deepEqual({ ...pricing.fallback, lastSuccessAt: undefined }, { provider: 'skinport', quoteCount: 7, fresh: true, lastSuccessAt: undefined });
  // CSFloat switched off for more than 26 hours: Skinport becomes the main source, labelled as such.
  await db.exec("UPDATE pricing_refresh SET last_attempt_at=now()-interval '27 hours' WHERE provider='csfloat'");
  await db.exec("UPDATE csfloat_quotes SET observed_at=now()-interval '27 hours'");
  assert.equal((await db.query<{ f: string }>('SELECT main_price_feed() AS f'))[0]!.f, 'skinport');
  const r = await rows(db);
  assert.equal(r['AK-47 | Priced']!.price_minor, 9999);
  assert.equal(r['AK-47 | Priced']!.price_source, 'Skinport (listing median)');
  assert.equal(((await sync.status(ACTOR)).pricing as { fallback: unknown }).fallback, null);
}));

test('S26-R: the source says when the price is a median of sales, and the status too', async () => {
  await fixture(async (db, sync) => {
    await db.exec(`UPDATE skinport_catalog SET basis='sale_30',price_minor=700,quantity=0 WHERE market_hash_name='AK-47 | Thin (Field-Tested)'`);
    const [r] = await db.query<{ price_minor: number; price_source: string }>("SELECT price_minor,price_source FROM valued_inventory_items WHERE title LIKE 'AK-47 | Thin%'");
    assert.equal(r!.price_minor, 700); assert.equal(r!.price_source, 'Skinport (median of sales, last 30 days) · fallback: CSFloat had no current estimate');
    assert.equal(((await sync.status(ACTOR)).pricing as { sales?: boolean }).sales, true);
    await assert.rejects(db.exec(`UPDATE skinport_catalog SET basis='listing' WHERE market_hash_name='AK-47 | Thin (Field-Tested)'`), 'a listing median still needs a listing');
  });
});
