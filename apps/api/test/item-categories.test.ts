// S07-F: real item categories. A sync may refine 'other' into a specific type; any other category change
// on an existing asset still fails closed. Synthetic users and Steam responses only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { RequestInput, ListingInput, Category, CATEGORY_GROUPS } from '../../../packages/contracts/src/index.ts';
import { CATEGORY_IDS, GROUPS } from '../../web/app/categories.ts';

const ACTOR = 'fixture-owner', STEAM_ID = '76561198000000001';
const page = (name: string, type: string) => JSON.stringify({ success: 1, total_inventory_count: 1,
  assets: [{ appid: 730, contextid: '2', assetid: '1001', classid: '1', instanceid: '0', amount: '1' }],
  descriptions: [{ appid: 730, classid: '1', instanceid: '0', tradable: 1, market_hash_name: name, tags: [{ category: 'Type', internal_name: type }] }] });

async function syncs(steps: [string, string][]) {
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true)', [ACTOR, STEAM_ID, 'Synthetic owner']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, STEAM_ID]);
    const out: [string, string][] = [];
    for (const [name, type] of steps) {
      const sync = new InventorySyncService(db, new SteamInventoryClient(async () => ({ status: 200, headers: { get: () => null }, text: async () => page(name, type) })), { cooldownSeconds: 0, rateLimitedCooldownSeconds: 0 });
      const result = (await sync.sync(ACTOR)).result;
      const [row] = await db.query<{ category: string }>("SELECT category FROM inventory_items WHERE owner_id=$1 AND source='steam'", [ACTOR]);
      out.push([result, row!.category]);
    }
    return out;
  } finally { await db.close(); }
}

test('an item first imported as other is refined to its real type on the next sync', async () => {
  // Before S07-F a graffiti was stored as 'other'; an unknown Steam type reproduces that state.
  assert.deepEqual(await syncs([['Sealed Graffiti | Example', 'CSGO_Type_Legacy'], ['Sealed Graffiti | Example', 'CSGO_Type_Spray']]),
    [['OK', 'other'], ['OK', 'graffiti']]);
});

test('any other category change on the same asset is still an identity conflict', async () => {
  assert.deepEqual(await syncs([['Sealed Graffiti | Example', 'CSGO_Type_Spray'], ['Sealed Graffiti | Example', 'CSGO_Tool_Sticker']]),
    [['OK', 'graffiti'], ['UNAVAILABLE', 'graffiti']]);
  assert.deepEqual(await syncs([['Sealed Graffiti | Example', 'CSGO_Type_Spray'], ['Sealed Graffiti | Example', 'CSGO_Type_Legacy']]),
    [['OK', 'graffiti'], ['UNAVAILABLE', 'graffiti']], 'never downgraded back to other');
});

test('requests and listing wants accept every item category, and only those', () => {
  for (const category of ['sticker', 'agent', 'container', 'smg', 'equipment'])
    assert.equal(RequestInput.parse({ target: { kind: 'category', category }, offeredAssetIds: ['a1'] }).target.kind, 'category', category);
  assert.equal(ListingInput.parse({ assetId: 'a1', wants: { kind: 'category', category: 'musickit' } }).wants.kind, 'category');
  assert.throws(() => RequestInput.parse({ target: { kind: 'category', category: 'weapon' }, offeredAssetIds: ['a1'] }));
});

test('the web knows exactly the categories the API accepts (moved from apps/web/test, S07-G)', () => {
  assert.deepEqual([...CATEGORY_IDS], [...Category.options]);
});

test('S26-B: the tabs of the Market bar join the same categories in the web and the API', () => { assert.deepEqual(GROUPS, CATEGORY_GROUPS); });
