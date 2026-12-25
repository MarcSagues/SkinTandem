// S26-I (Marc, 2026-12-24): either trader can send the agreed offer on Steam; whoever opens it there takes the job.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { TradeCompletion } from '../src/trade-completion.ts';
import { tradeCode, TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { testConfig } from './db-target.ts';

/** Alice made the offer, Bob accepted it `minutesAgo` minutes ago. */
async function setup(minutesAgo = 0) {
  const config = await testConfig(), db = await connectDb(config);
  await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  const m = new MarketplaceService(db), t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  const agreed = await m.change('bob', t.id, 'accept', 1);
  m.agreementMinutes = async () => minutesAgo;
  return { db, m, id: t.id, agreed, see: (who: string, state: string, at = 0, offerId = '5550001') => m.observeSteam(who, [{ code: tradeCode(t.id), offerId, state, seenAt: new Date(Date.now() - at).toISOString() }]) };
}
const blamed = async (db: Database) => (await db.query<{ user_id: string }>('SELECT user_id FROM agreement_cases ORDER BY user_id')).map(s => s.user_id);
const told = async (db: Database, who: string) => (await db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND kind='SENDER_CHANGED'", [who])).length;

test('whoever gets there first sends it, the other one is told and can take it back', async () => {
  const s = await setup();
  try {
    assert.equal(s.agreed.senderId, null);
    await assert.rejects(s.m.takeSending('charlie', s.id));
    const bob = await s.m.takeSending('bob', s.id);
    assert.deepEqual([bob.senderId, bob.version, !!bob.senderAt], ['bob', s.agreed.version + 1, true]);
    assert.equal((await s.m.takeSending('bob', s.id)).version, bob.version, 'opening it again changes nothing');
    assert.deepEqual([await told(s.db, 'alice'), await told(s.db, 'bob')], [1, 0]);
    assert.equal((await s.m.listTrades('bob') as { id: string; tab: string }[]).find(x => x.id === s.id)!.tab, 'Action needed');
    assert.equal((await s.m.listTrades('alice') as { id: string; tab: string }[]).find(x => x.id === s.id)!.tab, 'On Steam');
    assert.equal((await s.m.takeSending('alice', s.id)).senderId, 'alice');
    assert.equal(await told(s.db, 'bob'), 1);
  } finally { await s.db.close(); }
});

test('who made the offer opens it: no needless notice; with an offer on Steam nobody else takes it', async () => {
  const s = await setup();
  try {
    await s.m.takeSending('alice', s.id);
    assert.equal(await told(s.db, 'bob'), 0);
    await s.see('alice', 'ACTIVE', 1000);
    await assert.rejects(s.m.takeSending('bob', s.id), { code: 'OFFER_ON_STEAM' });
    await s.see('alice', 'CANCELED');
    assert.equal((await s.m.takeSending('bob', s.id)).senderId, 'bob');
  } finally { await s.db.close(); }
});

test('changing the agreed offer leaves the job free again', async () => {
  const s = await setup();
  try {
    const t = await s.m.takeSending('bob', s.id);
    assert.equal((await s.m.change('bob', s.id, 'revise', t.version, { offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] } as never)).senderId, null);
    const [row] = await s.db.query<{ steam_sender_id: string | null; steam_sender_at: string | null }>('SELECT steam_sender_id,steam_sender_at FROM trades WHERE id=$1', [s.id]);
    assert.deepEqual([row!.steam_sender_id, row!.steam_sender_at], [null, null]);
    await assert.rejects(s.m.takeSending('bob', s.id), { code: 'INVALID_TRADE_STATUS' });
  } finally { await s.db.close(); }
});

test('either of the two can report the offer number, and that says who sent it', async () => {
  const s = await setup();
  try {
    const t = await s.m.change('bob', s.id, 'link', s.agreed.version, '123456');
    assert.deepEqual([t.status, t.senderId], ['PENDING_ON_STEAM', 'bob']);
  } finally { await s.db.close(); }
});

// [when Bob takes it, when it is canceled, who cancels, who broke it]. Minutes since the agreement.
for (const [took, canceled, who, fault, why] of [
  [60, 25 * 60, 'alice', 'bob', 'Bob took it and never sent it'],
  [60, 25 * 60, 'bob', 'bob', 'Bob took it and gives up'],
  [60, 120, 'alice', 'alice', 'Alice does not give him the day'],
  [23.8 * 60, 24.2 * 60, 'alice', null, 'Bob took it just before the end: he gets an hour'],
  [25 * 60, 25.5 * 60, 'bob', 'alice', 'Bob helped once the day was over: still Alice'],
  [25 * 60, 28 * 60, 'alice', 'alice', 'Alice did not send it in time and cancels'],
] as const) test(`who broke the agreement: ${why}`, async () => {
  const s = await setup(took);
  try {
    const t = await s.m.takeSending('bob', s.id);
    s.m.agreementMinutes = async () => canceled; s.m.senderMinutes = async () => canceled - took;
    await s.m.cancelAgreement(who, s.id, t.version);
    assert.deepEqual(await blamed(s.db), fault ? [fault] : []);
  } finally { await s.db.close(); }
});

test('an offer canceled on Steam counts against whoever had sent it, not against who takes over', async () => {
  const s = await setup(120);
  try {
    await s.see('alice', 'CANCELED', 5000);
    const t = await s.m.takeSending('bob', s.id);
    await s.m.cancelAgreement('bob', s.id, t.version);
    assert.deepEqual(await blamed(s.db), ['alice']);
  } finally { await s.db.close(); }
});

test('the reminders follow whoever has to send it', async () => {
  const s = await setup();
  try {
    await s.m.takeSending('bob', s.id);
    await s.m.remindAgreements(new Date(Date.now() + 13 * 3_600_000));
    await s.m.remindAgreements(new Date(Date.now() + 25 * 3_600_000));
    const rows = await s.db.query<{ user_id: string; kind: string; message: string }>("SELECT user_id,kind,message FROM notifications WHERE kind IN ('SEND_OVERDUE','SEND_REMINDER_12','SEND_REMINDER_3') ORDER BY kind,user_id");
    assert.deepEqual(rows.map(r => [r.user_id, r.kind]), [['alice', 'SEND_OVERDUE'], ['bob', 'SEND_OVERDUE'], ['bob', 'SEND_REMINDER_12']]);
    assert.match(rows[0]!.message, /^Bob/i); assert.match(rows[2]!.message, /Alice/i);
  } finally { await s.db.close(); }
});

test('the extension looks at both Steam pages once the job changed hands', async () => {
  const s = await setup();
  try {
    const done = new TradeCompletion(s.db, s.m, { async verifyHolding() { return { verified: false, missing: [] }; } });
    const sides = async (who: string) => (await done.watch(who)).items.map(i => i.side);
    assert.deepEqual([await sides('alice'), await sides('bob')], [['sent'], ['received']]);
    await s.m.takeSending('bob', s.id);
    assert.deepEqual([await sides('alice'), await sides('bob')], [['sent', 'received'], ['sent', 'received']]);
  } finally { await s.db.close(); }
});
