// S26-G: against spam. Five offers waiting for the same person, and no limit on how many people one writes to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService, MAX_UNANSWERED } from '../src/service.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { ApiError } from '../src/errors.ts';
import { testConfig } from './db-target.ts';

test('a sixth offer to the same trader waits for an answer; other traders and answered offers do not count', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const m = new MarketplaceService(db), offer = (to: string, item: string) => m.send('alice', { recipientId: to, offeredAssetIds: ['a-knife'], requestedAssetIds: [item] });
    const [charlies] = await db.query<{ id: string }>("SELECT id FROM inventory_items WHERE owner_id='charlie' AND tradable ORDER BY id LIMIT 1");
    const sent = []; for (let i = 0; i < MAX_UNANSWERED; i++) sent.push(await offer('bob', 'b-gloves'));
    const full = (e: unknown) => e instanceof ApiError && e.code === 'TOO_MANY_UNANSWERED';
    await assert.rejects(offer('bob', 'b-gloves'), full);
    await offer('charlie', charlies!.id);
    await m.send('bob', { recipientId: 'alice', offeredAssetIds: ['b-gloves'], requestedAssetIds: ['a-knife'] });
    await m.change('bob', sent[0]!.id, 'decline', 1);
    await offer('bob', 'b-gloves'); await assert.rejects(offer('bob', 'b-gloves'), full);
    await m.change('alice', sent[1]!.id, 'withdraw', 1);
    await offer('bob', 'b-gloves');
  } finally { await db.close(); }
});
