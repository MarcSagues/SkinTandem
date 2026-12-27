// S26-A: the Market in memory. Nothing is left out, whoever changes something sees it at once, and nobody waits for a full read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketIndex, ORDER, findListings, type IndexRow, eachItsOwn } from '../src/market-index.ts';
import { MarketplaceService } from '../src/service.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { MarketQuery } from '../../../packages/contracts/src/index.ts';
import { testConfig } from './db-target.ts';

const row = (n: number, owner = 'a', x: Partial<IndexRow> = {}): IndexRow => ({ listing_id: 'l' + String(n).padStart(6, '0'), id: 'i' + n, owner_id: owner, owner_name: owner, title: 'AK-47 | Redline', category: 'rifle', wear: 'FT', phase: null, float: .2, price_minor: 1000 + n, price_known: true, icon_path: null, rarity_color: null, catalog_key: 'k', margin: 5, listed_ms: n, wanted_kind: 'open', wanted_category: null, wanted_title: null, wanted_min_minor: null, wanted_max_minor: null, stickers: null, attachments: null, ...x });
const none = { wear: [], special: [], sort: 'value-low' as const };

test('12 000 listings are all counted and reachable: the old limit was 5000', async () => {
  const all = Array.from({ length: 12_000 }, (_, i) => row(i)), index = new MarketIndex(async () => all, 60_000);
  await index.ready();
  const f = findListings(index.by('value-high'), none, true);
  assert.equal(f.ids.length, 12_000); assert.equal(f.counts.rifle, 12_000); assert.equal(f.ids[0]!.id, 'i11999');
  const started = performance.now(); findListings(index.by('value-high'), { ...none, q: 'redlin', category: 'rifle' }, true); assert.ok(performance.now() - started < 500);
});

test('a change is read for that person only; a full read that started before it does not undo it', async () => {
  let now = 0, mine = [row(1, 'a')]; const reads: (string[] | null)[] = []; let release: (() => void) | null = null, slow = false;
  const index = new MarketIndex(async owners => { reads.push(owners); const snapshot = [...mine, row(9, 'b')]; if (!owners && slow) await new Promise<void>(r => { release = r; }); return owners ? snapshot.filter(r => owners.includes(r.owner_id)) : snapshot; }, 1000, () => now);
  await index.ready(); await index.ready();
  assert.deepEqual(reads, [null]);
  now = 5000; slow = true; await index.ready(); // starts a read in the background and does not wait for it
  mine = [row(1, 'a'), row(2, 'a')]; index.touch('a'); await index.ready();
  assert.equal(index.size, 3); assert.deepEqual(reads.at(-1), ['a']);
  release!(); await new Promise(r => setTimeout(r, 5));
  assert.equal(index.size, 3, 'the older full read keeps the newer listings of a');
});

test('a failed background read keeps serving what there was', async () => {
  let now = 0, fail = false; const index = new MarketIndex(async () => { if (fail) throw Error('database down'); return [row(1)]; }, 1000, () => now);
  await index.ready(); fail = true; now = 2000; await index.ready(); await new Promise(r => setTimeout(r, 5)); await index.ready();
  assert.equal(index.size, 1);
});

test('a tab can join several categories; counts stay per category', () => {
  const f = findListings([row(1), row(2, 'a', { category: 'sniper', title: 'AWP | Asiimov' }), row(3, 'a', { category: 'knife' })], { ...none, category: 'rifles' }, true);
  assert.deepEqual([f.ids.length, f.counts, f.skins.length], [2, { rifle: 1, sniper: 1, knife: 1 }, 2]);
});

test('orders: unknown prices always last, unknown float and margin last, ties always the same', () => {
  const rows = [row(1, 'a', { price_known: false, price_minor: 0 }), row(2, 'a', { price_minor: 50, margin: null }), row(3, 'a', { price_minor: 50, float: null, margin: -3 }), row(4, 'a', { price_minor: 90 })], ids = (s: keyof typeof ORDER) => [...rows].sort(ORDER[s]).map(r => r.id).join();
  assert.equal(ids('value-low'), 'i2,i3,i4,i1'); assert.equal(ids('value-high'), 'i4,i2,i3,i1'); assert.equal(ids('best-deal'), 'i3,i4,i2,i1'); assert.equal(ids('float'), 'i4,i2,i1,i3'); assert.equal(ids('newest'), 'i4,i3,i2,i1');
});

test('with the index kept between visits, what was reserved elsewhere is not shown even before it is read again', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const m = new MarketplaceService(db, undefined, 600_000), page = async () => (await m.marketPage('alice', MarketQuery.parse({}))).items.map(x => String(x.id)).sort();
    assert.deepEqual(await page(), ['a-knife', 'b-gloves', 'b-knife', 'c-knife']);
    const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    await m.change('bob', t.id, 'accept', 1);
    assert.deepEqual(await page(), ['b-knife', 'c-knife'], 'not touched yet, but the page itself comes from the database');
    await m.createListing('alice', { assetId: 'a-vulcan', wants: { kind: 'open' }, marginPct: 8, maxDiscountPct: null } as never); m.touchMarket('alice');
    assert.deepEqual(await page(), ['a-vulcan', 'b-knife', 'c-knife']);
  } finally { await db.close(); }
});

test('S26-AW: up to five stickers, in any position, and a repeated name asks for that many', () => {
  const rows = [row(1, 'a', { stickers: ['Crown (Foil)', 'KOI (Holo)', 'Crown (Foil)'] }), row(2, 'a', { stickers: ['KOI (Holo)'] }), row(3)];
  const ids = (text: string) => findListings(rows, { ...none, sticker: MarketQuery.parse({ sticker: text }).sticker }, true).ids.map(x => x.id);
  assert.deepEqual(ids('koi'), ['i1', 'i2']); assert.deepEqual(ids('koi\ncrown'), ['i1']); assert.deepEqual(ids('\n\ncrown\n\ncrown'), ['i1']);
  assert.deepEqual(ids('koi\nkoi'), []); assert.deepEqual(ids('\n\n').length, 3);
  // A wide name must not take the sticker a narrow one needs.
  assert.equal(eachItsOwn([() => true, n => n === 'b'], ['b', 'a']), true);
  assert.throws(() => MarketQuery.parse({ sticker: 'a\nb\nc\nd\ne\nf' }));
});

test('S26-AW: hiding my own skins is personal and never leaks into the answer others share', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const m = new MarketplaceService(db, undefined, 600_000), page = async (who: string, q = {}) => (await m.marketPage(who, MarketQuery.parse(q))).items.map(x => String(x.id)).sort();
    assert.deepEqual(await page('alice', { hideMine: 'true' }), ['b-gloves', 'b-knife', 'c-knife']);
    assert.deepEqual(await page('bob', { hideMine: 'true' }), ['a-knife', 'c-knife']);
    assert.deepEqual(await page('alice'), ['a-knife', 'b-gloves', 'b-knife', 'c-knife']);
  } finally { await db.close(); }
});
