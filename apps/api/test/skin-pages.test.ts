// S26-S: the public page of each skin: grouped, cheapest first, never who has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { testConfig } from './db-target.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';

test('StatTrak and every phase share a page; prices, wears and nothing about the trader', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const m = new MarketplaceService(db);
    const add = async (id: string, title: string, wear: string, price: number) => {
      await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known) VALUES($1,'bob',$1,$2,'rifle',$3,0.2,$4,'EUR',true,false,'demo',now(),true)", [id, title, wear, price]);
      return String((await m.createListing('bob', { assetId: id, wants: { kind: 'open' } } as never))!.id);
    };
    await add('a', 'AK-47 | Redline', 'FT', 3000); await add('b', 'StatTrak™ AK-47 | Redline', 'MW', 9000); const cheap = await add('c', 'AK-47 | Redline', 'FT', 2500);
    const page = await m.publicSkin('ak-47-redline');
    assert.deepEqual([page.name, page.count, page.minPrice], ['AK-47 | Redline', 3, 2500]); assert.deepEqual(page.wears, { FT: { count: 2, minPrice: 2500 }, MW: { count: 1, minPrice: 9000 } });
    assert.equal(page.listings[0]!.listing_id, cheap); assert.ok(page.icon, 'the picture comes from the catalogue');
    assert.doesNotMatch(JSON.stringify([page, await m.publicSkins()]), /bob|owner|inspect|"id"/i);
    const card = (await m.publicSkins()).items.find(x => x.slug === 'ak-47-redline')!; assert.deepEqual([card.count, card.minPrice], [3, 2500]);
    const empty = await m.publicSkin('awp-asiimov'); assert.deepEqual([empty.name, empty.count, empty.listings], ['AWP | Asiimov', 0, []]);
    await assert.rejects(m.publicSkin('no-such-skin'), /Unknown skin/);
  } finally { await db.close(); }
});
