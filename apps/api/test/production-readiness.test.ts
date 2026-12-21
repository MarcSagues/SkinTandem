// S23-E: retention, account export and deletion, address keys and limits. Demo or synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { AccountService } from '../src/account.ts';
import { runMaintenance } from '../src/maintenance.ts';
import { addressKey } from '../src/rate-limit.ts';
import { TradeTokenCipher, seedDemoTradingSetup, tradeCode } from '../src/trading-setup.ts';
import { RequestInput } from '../../../packages/contracts/src/index.ts';
import { testConfig } from './db-target.ts';

async function setup() {
  const config = await testConfig(), db = await connectDb(config);
  await migrate(db, config);
  await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  return { db, market: new MarketplaceService(db), accounts: new AccountService(db) };
}

test('rate limits count an IPv6 /64 as one client and IPv4 exactly', () => {
  assert.equal(addressKey('203.0.113.7'), '203.0.113.7');
  assert.equal(addressKey('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(addressKey('2001:db8:1:2:aaaa::1'), addressKey('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.notEqual(addressKey('2001:db8:1:2::1'), addressKey('2001:db8:1:3::1'));
  assert.equal(addressKey('::1'), '0:0:0:0::/64');
});

test('maintenance deletes only expired sessions and old notifications', async () => {
  const { db } = await setup();
  try {
    const h = (c: string) => c.repeat(64);
    await db.query("INSERT INTO app_sessions(session_hash,csrf_hash,actor_id,created_at,expires_at,auth_mode) VALUES($1,$1,'alice',now()-interval '30 days',now()-interval '29 days','DEMO'),($2,$2,'alice',now(),now()+interval '1 hour','DEMO')", [h('a'), h('b')]);
    await db.query("INSERT INTO notifications(id,user_id,kind,message,created_at,read_at) VALUES('n-old-read','alice','X','m',now()-interval '100 days',now()),('n-old-unread','alice','X','m',now()-interval '100 days',NULL),('n-new-read','alice','X','m',now()-interval '1 day',now())");
    const r = await runMaintenance(db);
    assert.deepEqual([r.sessions, r.readNotifications], [1, 1]);
    assert.deepEqual((await db.query("SELECT id FROM notifications WHERE id LIKE 'n-%' ORDER BY id")).map(x => x.id), ['n-new-read', 'n-old-unread']);
  } finally { await db.close(); }
});

test('account deletion: blocked by open agreements, then removes personal data, closes offers and keeps the other side\'s history', async () => {
  const { db, market, accounts } = await setup();
  try {
    await db.query("UPDATE users SET steam_id='76561198000000001',identity_verified=true WHERE id='alice'");
    const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    await market.message('alice', t.id, 'private text');
    await market.message('bob', t.id, 'hello');
    await market.createRequest('alice', RequestInput.parse({ target: { kind: 'any' } }));
    const data = await accounts.export('alice');
    assert.equal(data.messagesSent.length, 1);
    assert.doesNotMatch(JSON.stringify(data), /ciphertext/);

    const agreed = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-knife'] });
    await market.change('bob', agreed.id, 'accept', 1);
    await assert.rejects(accounts.remove('alice'), { code: 'OPEN_AGREEMENTS' });
    const d = await market.detail('alice', agreed.id);
    await db.query("UPDATE trades SET status='CLOSED_UNVERIFIED',version=version+1 WHERE id=$1 AND version=$2", [agreed.id, d.version]);
    await db.query('DELETE FROM trade_reservations WHERE trade_id=$1', [agreed.id]);
    const open = await market.send('alice', { recipientId: 'charlie', offeredAssetIds: ['a-knife'], requestedAssetIds: ['c-knife'] });

    assert.deepEqual(await accounts.remove('alice'), { deleted: true });
    const [u] = await db.query("SELECT steam_id,display_name,identity_verified FROM users WHERE id='alice'");
    assert.deepEqual({ ...u }, { steam_id: null, display_name: 'Deleted account', identity_verified: false });
    for (const table of ['listings', 'requests']) assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE owner_id='alice'`)).length, 0, table);
    for (const table of ['steam_trading_setup', 'notifications']) assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE user_id='alice'`)).length, 0, table);
    assert.equal((await db.query("SELECT 1 FROM inventory_items WHERE owner_id='alice' AND (listed OR tradable)")).length, 0);
    assert.deepEqual((await market.messages('bob', t.id)).map(m => m.body).sort(), ['[deleted]', 'hello']);
    assert.equal((await market.detail('charlie', open.id)).status, 'EXPIRED');
    assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id='charlie' AND kind='ACCOUNT_DELETED'")).length, 1);
    assert.ok((await market.detail('bob', agreed.id)).history.length, 'the counterparty keeps the trade history');
    await assert.rejects(accounts.remove('alice'), { code: 'NOT_FOUND' });
  } finally { await db.close(); }
});

test('forged Steam sightings cannot flood the other trader, and different accepted offers are not "accepted by both"', async () => {
  const { db, market } = await setup();
  try {
    const t = await market.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
    await market.change('bob', t.id, 'accept', 1);
    const code = tradeCode(t.id), at = (s: number) => new Date(Date.now() - 100_000 + s * 1000).toISOString();
    const r = await market.observeSteam('bob', Array.from({ length: 40 }, (_, i) => ({ code, offerId: '5550001', state: i % 2 ? 'ACTIVE' : 'IN_ESCROW', seenAt: at(i) })));
    assert.equal(r.ignored.filter(x => x.reason === 'TOO_MANY').length, 32);
    assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id='alice' AND kind LIKE 'STEAM_SEEN_%'")).length, 8);
    await market.observeSteam('bob', [{ code, offerId: '5550001', state: 'ACCEPTED', seenAt: at(60) }]);
    await market.observeSteam('alice', [{ code, offerId: '5550002', state: 'ACCEPTED', seenAt: at(61) }]);
    const row = (await market.listTrades('alice') as { id: string; steam_accepted_both?: boolean }[]).find(x => x.id === t.id)!;
    assert.ok(!row.steam_accepted_both);
  } finally { await db.close(); }
});

test('active requests are capped per trader', async () => {
  const { db, market } = await setup();
  try {
    await db.query("INSERT INTO requests(id,owner_id,target_kind) SELECT 'cap-'||g,'alice','any' FROM generate_series(1,50) g");
    await assert.rejects(market.createRequest('alice', RequestInput.parse({ target: { kind: 'any' } })), { code: 'TOO_MANY_REQUESTS' });
  } finally { await db.close(); }
});
