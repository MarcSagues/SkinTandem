// S24-G (Marc): one request can want several skins ("two €500 skins for my €1,000 one"). Demo data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { RequestInput } from '../../../packages/contracts/src/index.ts';
import { testConfig } from './db-target.ts';

test('contract: extra skins only with a specific skin, at most four, valid phases', () => {
  const base = { target: { kind: 'skin', title: 'M9 Bayonet | Doppler' }, phase: 'Phase 2' };
  const ok = RequestInput.parse({ ...base, alsoWant: [{ title: 'Sport Gloves | Vice', wear: 'FT' }] });
  assert.deepEqual(ok.alsoWant, [{ title: 'Sport Gloves | Vice', phase: null, wear: 'FT', maxFloat: 0.38 }]);
  assert.throws(() => RequestInput.parse({ target: { kind: 'any' }, alsoWant: [{ title: 'Sport Gloves | Vice' }] }));
  assert.throws(() => RequestInput.parse({ ...base, alsoWant: Array.from({ length: 5 }, () => ({ title: 'Sport Gloves | Vice' })) }));
  assert.throws(() => RequestInput.parse({ ...base, alsoWant: [{ title: 'Sport Gloves | Vice', phase: 'Ruby' }] }));
  assert.deepEqual(RequestInput.parse(base).alsoWant, [], 'single-skin requests are unchanged');
});

test('matches are per trader: the best distinct set covering every wanted skin; partial traders are near', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const market = new MarketplaceService(db);
    const dto = (tolerance: number, extra: string) => RequestInput.parse({ target: { kind: 'skin', title: 'M9 Bayonet | Doppler' }, phase: 'Phase 2', offeredAssetIds: ['a-knife'], tolerance, alsoWant: [{ title: extra }] });
    // Bob lists both wanted skins: €1,130 + €1,188 = €2,318 for Alice's €1,214 → complete but outside 10 %.
    const r = await market.createRequest('alice', dto(10, 'Sport Gloves | Vice')) as unknown as { id: string };
    let m = await market.matches('alice', r.id) as { bundles: { ownerId: string; items: { id: string }[]; complete: boolean; valueMinor: number }[]; nearBundles: { ownerId: string; complete: boolean; covered: number }[] };
    assert.deepEqual(m.bundles, []);
    assert.deepEqual(m.nearBundles.map(b => [b.ownerId, b.complete]), [['bob', true]]);
    await market.editRequest('alice', r.id, dto(100, 'Sport Gloves | Vice'));
    m = await market.matches('alice', r.id) as typeof m;
    assert.deepEqual(m.bundles.map(b => [b.ownerId, b.items.map(x => x.id).sort(), b.valueMinor]), [['bob', ['b-gloves', 'b-knife'], 231800]]);
    // Wanted skins held by different traders: each trader is a partial (near) match, never a complete one.
    await market.editRequest('alice', r.id, dto(100, 'Butterfly Knife | Doppler'));
    m = await market.matches('alice', r.id) as typeof m;
    assert.deepEqual(m.bundles, []);
    assert.deepEqual(m.nearBundles.map(b => [b.ownerId, b.covered]).sort(), [['bob', 1], ['charlie', 1]]);
    // The request lists every wanted skin; the community sees whether it can fulfil all of them.
    const mine = await market.requests('alice') as { id: string; also_want: { title: string }[] }[];
    assert.deepEqual(mine.find(x => x.id === r.id)!.also_want.map(x => x.title), ['Butterfly Knife | Doppler']);
    await market.editRequest('alice', r.id, dto(100, 'Sport Gloves | Vice'));
    const seen = (await market.community('bob') as unknown as { id: string; canFulfill: boolean; fulfillAssetIds: string[]; fulfilledCount: number; wantedCount: number }[]).find(x => x.id === r.id)!;
    assert.equal(seen.canFulfill, true);
    assert.deepEqual([...seen.fulfillAssetIds].sort(), ['b-gloves', 'b-knife']);
    assert.deepEqual([seen.fulfilledCount, seen.wantedCount], [2, 2]);
    const charlie = (await market.community('charlie') as unknown as typeof seen[]).find(x => x.id === r.id)!;
    assert.deepEqual([charlie.canFulfill, charlie.fulfilledCount], [false, 0]);
  } finally { await db.close(); }
});
