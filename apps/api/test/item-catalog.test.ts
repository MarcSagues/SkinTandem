// S24-H: Looking for finds every CS2 item, not only the ones a trader has had in a synced inventory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { searchCatalog, catalogItem, wearsOf, unobtainable, type CatalogRow } from '../src/item-catalog.ts';
import { MarketplaceService } from '../src/service.ts';
import { Category, RequestInput } from '../../../packages/contracts/src/index.ts';
import { testConfig } from './db-target.ts';
const titles = (q: string, seen: CatalogRow[] = []) => searchCatalog(q, seen).map(x => x.title);

test('players find a skin nobody here has, however they type it', () => {
  for (const [q, want] of [['dragon lore', 'AWP | Dragon Lore'], ['dlore', 'AWP | Dragon Lore'], ['ak47 wild lotus', 'AK-47 | Wild Lotus'], ['m4a1s knight', 'M4A1-S | Knight'],
    ['deagle blaze', 'Desert Eagle | Blaze'], ['karambit fade', '★ Karambit | Fade'], ['aspimov', 'AWP | Asiimov'], ['howl', 'M4A4 | Howl'], ['sport gloves pandora', '★ Sport Gloves | Pandora\'s Box']] as const)
    assert.ok(titles(q).slice(0, 12).includes(want), `${q}: ${titles(q).slice(0, 5).join(', ')}`);
  assert.equal(titles('ak redline')[0], 'AK-47 | Redline', 'the normal version comes before StatTrak™');
  assert.ok(titles('ak redline').includes('StatTrak™ AK-47 | Redline'));
  assert.ok(titles('stattrak karambit doppler').includes('★ StatTrak™ Karambit | Doppler'));
  assert.ok(titles('souvenir dragon lore').includes('Souvenir AWP | Dragon Lore'));
  assert.ok(titles('katowice 2014 titan holo').some(t => t.startsWith('Sticker | Titan (Holo)')));
  assert.deepEqual(titles('zzzzqqqq'), []);
});
test('phases have their own picture and every category is one the app knows', () => {
  const doppler = catalogItem('★ Karambit | Doppler')!;
  assert.deepEqual(Object.keys(doppler.icons!).sort(), ['Black Pearl', 'Phase 1', 'Phase 2', 'Phase 3', 'Phase 4', 'Ruby', 'Sapphire']);
  assert.equal(new Set(Object.values(doppler.icons!)).size, 7);
  assert.ok(titles('karambit ruby').includes('★ Karambit | Doppler'));
  for (const q of ['awp', 'nova', 'negev', 'zeus', 'agent', 'case', 'charm', 'music kit', 'patch', 'key', 'graffiti', 'sticker', 'pin', 'gloves', 'mp9', 'glock']) for (const x of searchCatalog(q, [])) {
    assert.ok(Category.safeParse(x.category).success, x.title + ' ' + x.category);
    for (const icon of Object.values(x.icons ?? {})) assert.match(icon, /^[A-Za-z0-9_-]{1,2048}$/);
  }
});
test('what traders have keeps its own name, and items newer than the file still appear', () => {
  const seen: CatalogRow[] = [{ catalog_key: 'x', title: 'AK-47 | Not Released Yet', category: 'rifle', wears: ['FN'], icons: null }, { catalog_key: 'k', title: 'Karambit | Fade', category: 'knife', wears: ['FN'], icons: null }];
  assert.ok(titles('not released', seen).includes('AK-47 | Not Released Yet'));
  const fades = titles('karambit fade', seen).filter(t => /^(★ )?Karambit \| Fade$/.test(t));
  assert.deepEqual(fades, ['Karambit | Fade'], 'not listed twice');
});
test('a request for a skin nobody has is saved with its picture', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES('bob','39734273','YQ==.YQ==.YQ==',1,NULL)");
    const service = new MarketplaceService(db);
    await service.createRequest('bob', { target: { kind: 'skin', title: 'AWP | Dragon Lore' }, offeredAssetIds: [], wear: null, phase: null, maxFloat: 1, tolerance: 10, alsoWant: [] } as never);
    const [r] = await service.requests('bob') as { target_icon: string; target_rarity: string }[];
    assert.equal(r!.target_icon, catalogItem('AWP | Dragon Lore')!.icons!['']);
    assert.match(r!.target_rarity, /^[0-9a-f]{6}$/);
  } finally { await db.close(); }
});

test('S26-AW: the conditions each skin exists in', () => {
  assert.deepEqual(wearsOf('★ M9 Bayonet | Doppler'), ['FN', 'MW']);
  assert.deepEqual(wearsOf('★ StatTrak™ M9 Bayonet | Doppler'), ['FN', 'MW']);
  assert.deepEqual(wearsOf('AK-47 | Redline'), ['MW', 'FT', 'WW', 'BS']);
  assert.deepEqual(wearsOf('AWP | Asiimov'), ['FT', 'WW', 'BS']);
  assert.deepEqual(wearsOf('Copenhagen 2024 Contenders Sticker Capsule') ?? [], []);
  assert.equal(wearsOf('AK-47 | Not Released Yet'), null);
  const ask = (title: string, wear: string | null, maxFloat = 1) => unobtainable({ title, wear, maxFloat });
  assert.match(ask('AK-47 | Redline', 'FN')!, /only exists in MW, FT, WW, BS$/); assert.equal(ask('AK-47 | Redline', 'MW'), null);
  assert.match(ask('AWP | Asiimov', null, .1)!, /only exists in/); assert.equal(ask('AWP | Asiimov', null, .2), null);
  assert.match(ask('★ M9 Bayonet', 'FN')!, /has no condition/); assert.equal(ask('AK-47 | Not Released Yet', 'FN'), null, 'a skin newer than the list is allowed');
});

test('S26-AW: a request nobody could ever answer is refused, new or edited', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config); const market = new MarketplaceService(db);
    const dto = (title: string, wear: string | null, alsoWant: unknown[] = []) => RequestInput.parse({ target: { kind: 'skin', title }, offeredAssetIds: [], wear, alsoWant });
    const gone = (e: { status?: number }) => e.status === 422;
    await db.query("INSERT INTO requests(id,owner_id,target_kind,target_title,wear,max_float,tolerance) VALUES('old','alice','skin','AWP | Asiimov','FN',0.07,10)");
    assert.throws(() => (market as unknown as { assertExists(d: unknown): void }).assertExists(dto('AK-47 | Redline', 'FN')), gone);
    assert.throws(() => (market as unknown as { assertExists(d: unknown): void }).assertExists(dto('AK-47 | Redline', null, [{ title: 'AWP | Asiimov', wear: 'MW' }])), gone);
    (market as unknown as { assertExists(d: unknown): void }).assertExists(dto('AK-47 | Redline', 'FT', [{ title: 'AWP | Asiimov', wear: 'FT' }]));
    const [old] = await market.requests('alice') as unknown as { target_wears: string[] }[];
    assert.deepEqual(old!.target_wears, ['FT', 'WW', 'BS'], 'the page can tell that an old one never will');
  } finally { await db.close(); }
});

test('S26-BC: what a skin is worth, per condition, without anybody owning it', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config);
    const market = new MarketplaceService(db);
    const put = (name: string, variant: string, price: number, age = '1 hour') => db.query("INSERT INTO skinport_catalog(market_hash_name,variant,price_minor,observed_at,quantity) VALUES($1,$2,$3,now()-$4::interval,5)", [name, variant, price, age]);
    await put('★ Karambit | Doppler (Factory New)', 'Phase 2', 150000); await put('★ Karambit | Doppler (Factory New)', 'Ruby', 900000);
    await put('★ Karambit | Doppler (Minimal Wear)', 'Phase 2', 140000, '30 hours');
    await put('AK-47 | Redline (Field-Tested)', '', 3000); await put('AK-47 | Redline (Minimal Wear)', '', 12000);
    assert.deepEqual(await market.catalogPrices('★ Karambit | Doppler', 'Phase 2'), { FN: 150000 }, 'its own phase, and nothing older than a day');
    assert.deepEqual(await market.catalogPrices('★ Karambit | Doppler', null), {}, 'a Doppler without a phase borrows no price');
    assert.deepEqual(await market.catalogPrices('AK-47 | Redline', null), { FT: 3000, MW: 12000 });
    assert.deepEqual(await market.catalogPrices('Nothing | Like this', null), {});
  } finally { await db.close(); }
});
