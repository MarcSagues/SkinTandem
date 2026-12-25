// S16-D (ADR-016): a trade completes with one trader's word plus both public inventories, or with both words. Synthetic ids only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { TradeCompletion } from '../src/trade-completion.ts';
import { tradeCode, TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { testConfig } from './db-target.ts';

async function setup() {
  const config = await testConfig();
  const db = await connectDb(config);
  await migrate(db, config);
  await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  const market = new MarketplaceService(db);
  const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  await market.change('bob', t.id, 'accept', 1);
  await db.query("UPDATE inventory_items SET source='steam',steam_asset_id=CASE id WHEN 'a-knife' THEN '9000001' ELSE '9000002' END WHERE id IN ('a-knife','b-gloves')");
  const gone = new Set<string>(), reads: string[] = [];
  let clock = Date.now(), failing = false;
  // Stands in for the public Steam inventory read: marks what is gone, as the real sync does.
  const holdings = { async verifyHolding(owner: string, ids: readonly string[]) {
    reads.push(owner);
    if (failing) return { verified: false, missing: [] };
    await db.query("INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_success_at,last_result,item_count) VALUES($1,now(),now(),'OK',0) ON CONFLICT(user_id) DO UPDATE SET last_attempt_at=now(),last_success_at=now(),last_result='OK'", [owner]);
    for (const id of ids) if (gone.has(id)) await db.query('UPDATE inventory_items SET removed_at=COALESCE(removed_at,now()),tradable=false,listed=false WHERE id=$1 AND owner_id=$2', [id, owner]);
    return { verified: true, missing: ids.filter(i => gone.has(i)) };
  } };
  const done = new TradeCompletion(db, market, holdings, () => clock);
  return { db, market, done, gone, reads, id: t.id, code: tradeCode(t.id), pass: (ms: number) => { clock += ms; }, fail: (on: boolean) => { failing = on; } };
}
const status = async (db: Database, id: string) => (await db.query<{ status: string }>('SELECT status FROM trades WHERE id=$1', [id]))[0]!.status;
const now = () => new Date().toISOString();

test('one browser saw it accepted and the skins left both inventories → completed, unverified, both notified', async () => {
  const s = await setup();
  try {
    await s.market.observeSteam('alice', [{ code: s.code, offerId: '5550001', state: 'ACCEPTED', seenAt: now() }]);
    assert.equal(await s.done.check(s.id), false, 'the skins are still there');
    s.gone.add('a-knife');
    assert.equal(await s.done.check(s.id), false, 'only one side left');
    s.gone.add('b-gloves');
    assert.equal(await s.done.check(s.id), true);
    const d = await s.market.detail('bob', s.id) as unknown as { status: string; steamVerification?: string; steamOfferId: string };
    assert.equal(d.status, 'CLOSED_UNVERIFIED');
    assert.notEqual(d.steamVerification, 'VERIFIED');
    assert.equal(d.steamOfferId, '5550001');
    for (const u of ['alice', 'bob']) assert.equal((await s.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND trade_id=$2 AND kind='EXCHANGE_COMPLETED'", [u, s.id])).length, 1, u);
    assert.equal((await s.db.query('SELECT 1 FROM trade_reservations WHERE trade_id=$1', [s.id])).length, 0);
    const row = (await s.market.listTrades('bob') as { id: string; steam_accepted_both: boolean; tab: string }[]).find(x => x.id === s.id)!;
    assert.equal(row.steam_accepted_both, true);
    assert.equal(await s.done.check(s.id), false, 'never twice');
  } finally { await s.db.close(); }
});

test('skins leaving the inventories without anyone\'s word never complete a trade (ADR-007)', async () => {
  const s = await setup();
  try {
    s.gone.add('a-knife'); s.gone.add('b-gloves');
    assert.equal(await s.done.check(s.id), false);
    await s.market.observeSteam('alice', [{ code: s.code, offerId: '5550001', state: 'ACTIVE', seenAt: now() }]);
    assert.equal(await s.done.check(s.id), false, 'an offer that is only waiting is not a word');
    assert.equal(await status(s.db, s.id), 'AGREED');
  } finally { await s.db.close(); }
});

test('a skin that had already left before the agreement does not count', async () => {
  const s = await setup();
  try {
    await s.db.query("UPDATE inventory_items SET removed_at=now()-interval '1 day',tradable=false,listed=false WHERE id='a-knife'");
    s.gone.add('b-gloves');
    await s.market.confirmReceived('bob', s.id);
    assert.equal(await s.done.check(s.id), false);
  } finally { await s.db.close(); }
});

test('"I have my skins" from both completes it; from one it only asks the other', async () => {
  const s = await setup();
  try {
    const first = await s.market.confirmReceived('alice', s.id);
    assert.equal(first.status, 'AGREED');
    await s.market.confirmReceived('alice', s.id);
    assert.equal((await s.db.query("SELECT 1 FROM trade_events WHERE trade_id=$1 AND kind='EXCHANGE_CONFIRMED'", [s.id])).length, 1, 'pressing twice records one');
    const tab = async (u: string) => (await s.market.listTrades(u) as { id: string; tab: string; said_done: string[] }[]).find(x => x.id === s.id)!;
    assert.equal((await tab('bob')).tab, 'Action needed');
    assert.equal((await tab('alice')).tab, 'On Steam');
    assert.deepEqual((await tab('bob')).said_done, ['alice']);
    await assert.rejects(s.market.confirmReceived('charlie', s.id));
    // Bob's browser saw it accepted: with Alice's word that is both.
    await s.market.observeSteam('bob', [{ code: s.code, offerId: '5550001', state: 'ACCEPTED', seenAt: now() }]);
    assert.equal(await status(s.db, s.id), 'CLOSED_UNVERIFIED');
    await assert.rejects(s.market.confirmReceived('bob', s.id), /not waiting/);
  } finally { await s.db.close(); }
});

test('the sweep looks again until the public inventories catch up, without reading Steam on every pass', async () => {
  const s = await setup();
  try {
    await s.done.sweep(); await s.done.sweep();
    assert.equal(s.reads.length, 1, 'nobody said anything: one inventory is read, once (S26-Z)'); s.reads.length = 0;
    await s.market.confirmReceived('alice', s.id);
    assert.equal(await s.done.sweep(), 0);
    assert.equal(s.reads.length, 2);
    s.gone.add('a-knife'); s.gone.add('b-gloves');
    assert.equal(await s.done.sweep(), 0, 'too soon');
    assert.equal(s.reads.length, 2);
    s.pass(9 * 60_000);
    assert.equal(await s.done.sweep(), 1);
    assert.equal(await status(s.db, s.id), 'CLOSED_UNVERIFIED');
  } finally { await s.db.close(); }
});

test('the extension token: only a hash is stored, it only watches and reports, and it can be revoked', async () => {
  const s = await setup();
  try {
    const { token } = await s.done.issueToken('alice');
    const [row] = await s.db.query<{ token_hash: string }>('SELECT token_hash FROM extension_tokens');
    assert.ok(!row!.token_hash.includes(token));
    assert.equal(await s.done.ownerOf('Bearer ' + token), 'alice');
    for (const bad of [undefined, '', 'Bearer x', token, 'Bearer ' + 'A'.repeat(43)]) await assert.rejects(s.done.ownerOf(bad));
    assert.deepEqual(await s.done.watch('alice'), { items: [{ code: s.code, side: 'sent' }], completed: [], nextMinutes: 15 });
    assert.deepEqual((await s.done.watch('alice', false)).items, [], 'without a press there is nothing to look for on Steam');
    assert.deepEqual((await s.done.watch('bob')).items, [{ code: s.code, side: 'received' }]);
    assert.deepEqual((await s.done.watch('charlie')).items, []);
    await s.market.observeSteam('alice', [{ code: s.code, offerId: '5550001', state: 'ACCEPTED', seenAt: now() }]);
    assert.deepEqual((await s.done.watch('alice')).items, [], 'nothing left to look for');
    await s.market.observeSteam('bob', [{ code: s.code, offerId: '5550001', state: 'ACCEPTED', seenAt: now() }]);
    assert.deepEqual((await s.done.watch('alice')).completed.map(c => [c.id, c.code]), [[s.id, s.code]]);
    assert.deepEqual((await s.done.watch('charlie')).completed, []);
    for (let i = 0; i < 6; i++) await s.done.issueToken('alice');
    assert.equal((await s.db.query("SELECT 1 FROM extension_tokens WHERE user_id='alice'")).length, 5);
    const last = await s.done.issueToken('bob');
    await s.done.revoke('Bearer ' + last.token);
    await assert.rejects(s.done.ownerOf('Bearer ' + last.token));
  } finally { await s.db.close(); }
});

const sync = async (db: Database, u: string) => (await db.query<{ last_result: string }>('SELECT last_result FROM steam_inventory_sync WHERE user_id=$1', [u]))[0]?.last_result;
const session = (db: Database, u: string) => db.query("INSERT INTO app_sessions(session_hash,actor_id,csrf_hash,auth_mode,created_at,expires_at) VALUES(md5($1)||md5($1),$1,md5($1)||md5($1),'DEMO',now(),now()+interval '1 day')", [u]);

test('S16-E: completing by the inventories keeps the other listings of both traders on the Market', async () => {
  const s = await setup();
  try {
    await s.market.confirmReceived('alice', s.id);
    s.gone.add('a-knife'); s.gone.add('b-gloves');
    assert.equal(await s.done.check(s.id), true);
    assert.deepEqual([await sync(s.db, 'alice'), await sync(s.db, 'bob')], ['OK', 'OK'], 'both were read just now');
  } finally { await s.db.close(); }
});

test('S16-E: after other endings SkinTandem reads both inventories again by itself; a failed read is retried later', async () => {
  const s = await setup();
  try {
    for (const u of ['alice', 'bob']) { await session(s.db, u); await s.db.query("INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_success_at,last_result,item_count) VALUES($1,now(),now(),'OK',0)", [u]); }
    await s.market.confirmReceived('alice', s.id); await s.market.confirmReceived('bob', s.id);
    assert.equal(await status(s.db, s.id), 'CLOSED_UNVERIFIED');
    assert.deepEqual([await sync(s.db, 'alice'), await sync(s.db, 'bob')], ['REFRESH_REQUIRED', 'REFRESH_REQUIRED']);
    s.fail(true); assert.equal(await s.done.refresh(), 0); const tried = s.reads.length;
    s.fail(false); assert.equal(await s.done.refresh(), 0, 'not at once'); assert.equal(s.reads.length, tried);
    s.pass(9 * 60_000); assert.equal(await s.done.refresh(), 2);
    assert.deepEqual([await sync(s.db, 'alice'), await sync(s.db, 'bob')], ['OK', 'OK']);
    assert.equal(await s.done.refresh(), 0, 'nothing left');
    // Almost a day old and with listings: renewed before the Market hides them; without a recent visit, left alone.
    await s.db.query("UPDATE steam_inventory_sync SET last_success_at=now()-interval '19 hours'");
    await s.db.query("UPDATE listings SET status='closed' WHERE owner_id='bob'");
    await s.db.query("INSERT INTO listings(id,owner_id,asset_id,wanted_kind,status) SELECT 'l-s16e','alice',id,'open','active' FROM inventory_items WHERE owner_id='alice' AND id<>'a-knife' ORDER BY id LIMIT 1 ON CONFLICT(asset_id) DO UPDATE SET status='active'");
    assert.equal(await s.done.refresh(), 1, 'only the one with something on the Market');
    await s.db.query("UPDATE steam_inventory_sync SET last_success_at=now()-interval '19 hours'"); await s.db.query('DELETE FROM app_sessions');
    assert.equal(await s.done.refresh(), 0);
  } finally { await s.db.close(); }
});

test('S26-E: a pass renews up to 20 inventories and stops when Steam fails twice in a row', async () => {
  const s = await setup();
  try {
    for (let i = 0; i < 45; i++) {
      const u = 'many-' + i;
      await s.db.query("INSERT INTO users(id,display_name) VALUES($1,$1)", [u]); await session(s.db, u);
      await s.db.query("INSERT INTO inventory_items(id,catalog_key,owner_id,title,category,wear,source,steam_asset_id,tradable,price_minor,sampled_at) VALUES($1,'synthetic',$2,'Synthetic','rifle','FN','steam',$3,true,100,now())", ['it-' + i, u, String(8000000 + i)]);
      await s.db.query("INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_success_at,last_result,item_count) VALUES($1,now()-interval '20 hours',now()-interval '20 hours','REFRESH_REQUIRED',1)", [u]);
    }
    s.fail(true); const before = s.reads.length;
    assert.equal(await s.done.refresh(), 0); assert.equal(s.reads.length - before, 2, 'Steam is failing: no point in insisting');
    s.fail(false);
    assert.equal(await s.done.refresh(), 20); assert.equal(await s.done.refresh(), 20);
    s.pass(9 * 60_000); assert.equal(await s.done.refresh(), 5, 'including the two that failed');
  } finally { await s.db.close(); }
});

test('S26-Z: nobody came back; the skins of both left → both are asked once, and one tap completes it', async () => {
  const s = await setup();
  try {
    const asked = async (u: string) => (await s.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND trade_id=$2 AND kind='SKINS_MOVED'", [u, s.id])).length;
    s.reads.length = 0;
    await s.done.sweep();
    const first = s.reads[0]!, second = first === 'alice' ? 'bob' : 'alice', skin = (u: string) => u === 'alice' ? 'a-knife' : 'b-gloves';
    assert.deepEqual(s.reads.filter(x => x !== first), [], 'the other inventory is not read while the first still has its skins');
    s.gone.add(skin(first)); await s.done.sweep();
    assert.equal(await asked('alice'), 0, 'not again before 15 minutes, and one side alone is not enough');
    s.pass(16 * 60_000); await s.done.sweep(); assert.equal(await asked('alice'), 0);
    s.gone.add(skin(second)); s.pass(16 * 60_000); s.fail(true); await s.done.sweep();
    assert.equal(await asked('alice'), 0, 'a failed read says nothing');
    s.fail(false); s.pass(16 * 60_000); await s.done.sweep();
    assert.deepEqual([await asked('alice'), await asked('bob')], [1, 1]);
    assert.equal(await status(s.db, s.id), 'AGREED', 'it asks; it does not complete');
    s.pass(4 * 3_600_000); await s.done.sweep();
    assert.equal(await asked('bob'), 1, 'once per agreement');
    await s.market.confirmReceived('bob', s.id);
    assert.equal(await s.done.check(s.id), true);
    assert.equal(await status(s.db, s.id), 'CLOSED_UNVERIFIED');
  } finally { await s.db.close(); }
});
