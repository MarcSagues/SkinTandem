// S06-A: per-account listing defaults.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { SettingsInput } from '../../../packages/contracts/src/index.ts';

test('listing defaults are +8 % and no minimum until saved, and belong to one account', async () => {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query("INSERT INTO users(id,display_name) VALUES('a','A'),('b','B')");
    const svc = new MarketplaceService(db);
    assert.deepEqual(await svc.settings('a'), { defaultMarginPct: 8, defaultMaxDiscountPct: null });
    assert.deepEqual(await svc.saveSettings('a', { defaultMarginPct: 12.5, defaultMaxDiscountPct: 10 }), { defaultMarginPct: 12.5, defaultMaxDiscountPct: 10 });
    assert.deepEqual(await svc.saveSettings('a', { defaultMarginPct: 0, defaultMaxDiscountPct: null }), { defaultMarginPct: 0, defaultMaxDiscountPct: null });
    assert.deepEqual(await svc.settings('b'), { defaultMarginPct: 8, defaultMaxDiscountPct: null }, 'another account keeps the defaults');
  } finally { await db.close(); }
});

test('settings input is bounded and strict', () => {
  for (const bad of [{ defaultMarginPct: 501, defaultMaxDiscountPct: null }, { defaultMarginPct: 8, defaultMaxDiscountPct: 96 }, { defaultMarginPct: 8 }, { defaultMarginPct: 8, defaultMaxDiscountPct: null, theme: 'light' }])
    assert.throws(() => SettingsInput.parse(bad), JSON.stringify(bad));
});
