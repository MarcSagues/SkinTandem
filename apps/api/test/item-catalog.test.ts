// S24-H: Looking for finds every CS2 item, not only the ones a trader has had in a synced inventory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { searchCatalog, catalogItem, type CatalogRow } from '../src/item-catalog.ts';
import { MarketplaceService } from '../src/service.ts';
import { Category } from '../../../packages/contracts/src/index.ts';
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
