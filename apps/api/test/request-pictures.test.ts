// S06-I: requests carry the picture of what they want, and their owner can delete them. Synthetic icon paths only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { catalogItem } from '../src/item-catalog.ts';
import { MarketplaceService } from '../src/service.ts';
import { testConfig } from './db-target.ts';

test('a request shows the picture of the wanted phase, never another phase; only its owner deletes it', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    const title = '★ M9 Bayonet | Doppler';
    for (const [id, phase, icon] of [['t-p1', 'Phase 1', 'iconPhaseOne'], ['t-p4', 'Phase 4', 'iconPhaseFour']]) await db.query(
      `INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,phase,price_minor,currency,tradable,listed,source,sampled_at,icon_path,rarity_color)
       VALUES($1,'charlie','m9-doppler',$2,'knife','FN',0.01,$3,0,'EUR',true,false,'demo',now(),$4,'eb4b4b')`, [id, title, phase, icon]);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES('bob','39734273','YQ==.YQ==.YQ==',1,NULL)");
    const service = new MarketplaceService(db);
    const add = (phase: string | null, alsoWant: { title: string; phase: string | null; wear: null; maxFloat: number }[] = []) =>
      service.createRequest('bob', { target: { kind: 'skin', title }, offeredAssetIds: [], wear: null, phase, maxFloat: 1, tolerance: 10, alsoWant } as never) as unknown as Promise<{ id: string }>;
    const four = await add('Phase 4', [{ title: title.toUpperCase(), phase: 'Phase 1', wear: null, maxFloat: 1 }]), ruby = await add('Ruby'), any = await add(null);
    const mine = new Map((await service.requests('bob')).map(r => [r.id, r as Record<string, any>]));
    assert.equal(mine.get(four.id)!.target_icon, 'iconPhaseFour');
    assert.equal(mine.get(four.id)!.also_want[0].icon_path, 'iconPhaseOne');
    // S24-H: no trader has a Ruby, so its picture comes from the full CS2 list, never from another phase.
    assert.equal(mine.get(ruby.id)!.target_icon, catalogItem(title)!.icons!.Ruby);
    assert.equal(mine.get(ruby.id)!.target_rarity, 'eb4b4b');
    assert.ok(mine.get(any.id)!.target_icon);
    const seen = (await service.community('alice') as Record<string, any>[]).find(r => r.id === four.id)!;
    assert.equal(seen.target_icon, 'iconPhaseFour');
    await assert.rejects(service.deleteRequest('alice', four.id), /not found/i);
    await service.deleteRequest('bob', four.id);
    assert.ok(!(await service.requests('bob')).some(r => r.id === four.id));
    assert.equal((await db.query('SELECT 1 FROM request_targets WHERE request_id=$1', [four.id])).length, 0);
  } finally { await db.close(); }
});
