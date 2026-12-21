// S10-P: a trader profile links to the trader's Steam profile only when the account is verified through Steam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';

test('steam_profile_url only for Steam-verified accounts with a valid SteamID64', async () => {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query(`INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES
      ('verified','76561198000000001','Verified',true),('unverified','76561198000000002','Unverified',false),('demo',NULL,'Demo',false)`);
    const svc = new MarketplaceService(db);
    const url = async (id: string) => (await svc.traderProfile(id) as { steam_profile_url: string | null; steam_id?: unknown });
    assert.equal((await url('verified')).steam_profile_url, 'https://steamcommunity.com/profiles/76561198000000001');
    assert.equal((await url('unverified')).steam_profile_url, null);
    assert.equal((await url('demo')).steam_profile_url, null);
    assert.equal('steam_id' in (await url('verified')), false, 'the raw id is not returned on its own');
  } finally { await db.close(); }
});
