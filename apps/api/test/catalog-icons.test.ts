// S10-T (Marc): each Doppler phase keeps its own picture in the skin catalogue. Synthetic icon paths only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { testConfig } from './db-target.ts';

test('catalog returns one icon per phase of a skin, keyed by phase', async () => {
  const config = await testConfig();
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    const ins = (id: string, owner: string, phase: string | null, icon: string | null) => db.query(
      `INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,phase,price_minor,currency,tradable,listed,source,sampled_at,icon_path)
       VALUES($1,$2,'m9-doppler','★ M9 Bayonet | Doppler','knife','FN',0.01,$3,0,'EUR',true,false,'demo',now(),$4)`, [id, owner, phase, icon]);
    await ins('t-p1', 'alice', 'Phase 1', 'iconPhaseOne');
    await ins('t-p4', 'bob', 'Phase 4', 'iconPhaseFour');
    await ins('t-p4b', 'charlie', 'Phase 4', 'iconPhaseFourOther');
    await ins('t-ruby', 'bob', 'Ruby', null);
    const market = new MarketplaceService(db);
    const row = (await market.catalog('m9 doppler')).find(r => r.title === '★ M9 Bayonet | Doppler') as unknown as { icons: Record<string, string>; phases: string[] };
    assert.equal(row.icons['Phase 1'], 'iconPhaseOne'); assert.equal(row.icons['Phase 4'], 'iconPhaseFour');
    // S24-H: phases nobody here has take their own picture from the full CS2 list.
    assert.equal(new Set(Object.values(row.icons)).size, 7);
    assert.ok(row.phases.includes('Ruby'), 'phases without a known icon are still offered');
  } finally { await db.close(); }
});
