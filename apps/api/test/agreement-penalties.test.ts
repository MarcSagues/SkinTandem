// S25-A (ADR-017), S26-K (ADR-019): canceling an agreement, whose turn it was, and the review by a moderator. Nothing is ever applied
// by itself. Also bulk listing of a whole inventory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate, type Database } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { ModerationService } from '../src/moderation.ts';
import { tradeCode, TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { AccountService } from '../src/account.ts';
import { identityHasher } from '../src/derived-keys.ts';
import { testConfig } from './db-target.ts';

async function setup() {
  const config = await testConfig(), db = await connectDb(config);
  await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  return { db, m: new MarketplaceService(db) };
}
/** Alice sends it on Steam, so she is the one who has to act after the agreement. */
async function agree(db: Database, m: MarketplaceService, minutesAgo = 0) {
  const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] });
  const a = await m.change('bob', t.id, 'accept', 1);
  m.agreementMinutes = async () => minutesAgo;
  return a;
}
/** Cases waiting for a moderator, or already decided. */
const cases = (db: Database, u: string) => db.query<{ id: string; reason: string; trade_id: string; status: string }>('SELECT id,reason,trade_id,status FROM agreement_cases WHERE user_id=$1 ORDER BY created_at,id', [u]);
const reasons = async (db: Database, u: string) => (await cases(db, u)).map(c => c.reason);
const confirm = (mod: ModerationService, id: string, by = 'mod') => mod.resolveAgreementCase(by, id, { decision: 'CONFIRMED', note: 'Agreed and not kept.' });
const sanctions = (db: Database, u: string) => db.query<{ kind: string; days: number | null; trade_id: string }>("SELECT kind,round(extract(epoch FROM ends_at-created_at)/86400)::int AS days,trade_id FROM sanctions WHERE user_id=$1 ORDER BY created_at,id", [u]);

test('either trader cancels; the skins are free; nobody is penalized in the first 15 minutes', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m);
    await assert.rejects(m.cancelAgreement('charlie', t.id, t.version));
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version - 1), /reload/);
    assert.equal((await m.cancelAgreement('bob', t.id, t.version)).status, 'CLOSED_UNVERIFIED');
    assert.equal((await db.query('SELECT 1 FROM trade_reservations WHERE trade_id=$1', [t.id])).length, 0);
    assert.deepEqual(await cases(db, 'bob'), []);
    assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id='alice' AND kind='AGREEMENT_CANCELED'")).length, 1);
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version + 1), /no longer/);
    await agree(db, m); // the same skins can be agreed again
  } finally { await db.close(); }
});

test('canceling late opens a case and changes nothing until a moderator decides', async () => {
  const { db, m } = await setup(), mod = new ModerationService(db);
  try {
    const t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
    const [c] = await cases(db, 'alice');
    assert.deepEqual([c!.reason, c!.trade_id, c!.status], ['CANCELED', t.id, 'OPEN']);
    assert.equal((await db.query('SELECT 1 FROM sanctions')).length, 0, 'no sanction without a person');
    assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id='alice' AND kind='AGREEMENT_CASE_OPENED'")).length, 1);
    await agree(db, m); // Alice keeps trading meanwhile
    const [listed] = await mod.agreementCases('mod') as unknown as { id: string; canResolve: boolean; explained: boolean; penalty_days: number }[];
    assert.deepEqual([listed!.id, listed!.canResolve, listed!.explained, listed!.penalty_days], [c!.id, true, false, 0]);
    assert.equal(((await mod.queue('mod')) as { agreementCases: number }).agreementCases, 1);
  } finally { await db.close(); }
});

test('the trader explains first; confirming waits for that or for a day, dismissing never does', async () => {
  const { db, m } = await setup(), mod = new ModerationService(db);
  try {
    const t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
    const id = (await cases(db, 'alice'))[0]!.id;
    await assert.rejects(confirm(mod, id), { code: 'EXPLANATION_PENDING' });
    await assert.rejects(mod.explainAgreementCase('bob', id, 'not my case'), { code: 'NOT_FOUND' });
    await mod.explainAgreementCase('alice', id, 'Bob asked me to cancel');
    const file = await mod.agreementCase('mod', id) as unknown as { case: { statement: string }; events: { kind: string }[]; messages: unknown[] };
    assert.equal(file.case.statement, 'Bob asked me to cancel');
    assert.ok(file.events.some(e => e.kind === 'AGREEMENT_REACHED') && file.events.some(e => e.kind === 'AGREEMENT_CANCELED'));
    await mod.resolveAgreementCase('mod', id, { decision: 'DISMISSED', note: 'The chat shows that both wanted to cancel' });
    await assert.rejects(confirm(mod, id), { code: 'ALREADY_RESOLVED' });
    await assert.rejects(mod.explainAgreementCase('alice', id, 'late'), { code: 'ALREADY_RESOLVED' });
    assert.equal((await db.query('SELECT 1 FROM sanctions')).length, 0);
    const second = await agree(db, m, 60); await m.cancelAgreement('alice', second.id, second.version);
    const next = (await cases(db, 'alice')).find(c => c.status === 'OPEN')!.id;
    await db.query("UPDATE agreement_cases SET created_at=created_at-interval '25 hours' WHERE id=$1", [next]);
    assert.equal((await confirm(mod, next)).days, 0, 'a day without an answer is enough, and a dismissed case does not count');
  } finally { await db.close(); }
});

test('the ladder: warning, then 2, 7 and 30 days; only what was confirmed and not lifted counts', async () => {
  const { db, m } = await setup(), mod = new ModerationService(db);
  try {
    const days: (number | null)[] = [];
    for (let i = 0; i < 5; i++) {
      const t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
      const c = (await cases(db, 'alice')).find(x => x.status === 'OPEN')!;
      await mod.explainAgreementCase('alice', c.id, 'x'); await confirm(mod, c.id);
      days.push((await sanctions(db, 'alice')).at(-1)!.days);
      if (i < 4) await db.query("UPDATE sanctions SET created_at=created_at-interval '10 days',ends_at=ends_at-interval '10 days'" + (i === 2 ? ",revoked_at=now(),revoked_by='mod',revoke_note='test'" : '') + (i === 2 ? " WHERE ends_at-created_at>interval '3 days'" : ''));
      if (i === 2) await db.query("UPDATE sanctions SET ends_at=now()-interval '1 minute' WHERE ends_at>now()");
    }
    assert.deepEqual(days, [null, 2, 7, 7, 30], 'the lifted one is not counted');
    await assert.rejects(m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }), /restricted/);
    assert.equal((await sanctions(db, 'bob')).length, 0);
    assert.equal((await db.query('SELECT 1 FROM sanctions WHERE issued_by IS NULL')).length, 0, 'every sanction has a moderator behind');
  } finally { await db.close(); }
});

test('a moderator who is in the trade cannot read or decide the case, not even straight in the database', async () => {
  const { db, m } = await setup(), mod = new ModerationService(db);
  try {
    await db.query("INSERT INTO staff_roles(user_id,role) VALUES('bob','moderator')");
    const t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
    const id = (await cases(db, 'alice'))[0]!.id; await mod.explainAgreementCase('alice', id, 'x');
    assert.equal(((await mod.agreementCases('bob')) as unknown as { canResolve: boolean }[])[0]!.canResolve, false);
    await assert.rejects(mod.agreementCase('bob', id), { code: 'CONFLICT_OF_INTEREST' });
    await assert.rejects(confirm(mod, id, 'bob'), { code: 'CONFLICT_OF_INTEREST' });
    await assert.rejects(db.query("UPDATE agreement_cases SET status='DISMISSED',resolved_at=now(),resolved_by='bob',resolution_note='x' WHERE id=$1", [id]), /outside the trade/);
    for (const call of [() => mod.agreementCases('charlie'), () => mod.agreementCase('charlie', id), () => confirm(mod, id, 'charlie')]) await assert.rejects(call, { code: 'MODERATOR_REQUIRED' });
    assert.equal((await confirm(mod, id)).days, 0);
  } finally { await db.close(); }
});

test('a day without sending: the recipient cancels and the case is about the sender', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 25 * 60);
    await m.cancelAgreement('bob', t.id, t.version);
    assert.deepEqual((await cases(db, 'alice')).map(c => [c.reason, c.trade_id]), [['NOT_SENT', t.id]]);
    assert.deepEqual(await cases(db, 'bob'), []);
    assert.equal((await db.query("SELECT 1 FROM trade_events WHERE trade_id=$1 AND kind='AGREEMENT_NOT_SENT'", [t.id])).length, 1);
  } finally { await db.close(); }
});

test('with an offer on Steam it cannot be canceled here; a declined one can, without penalty', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 25 * 60), see = (state: string, at: number) => m.observeSteam('alice', [{ code: tradeCode(t.id), offerId: '5550001', state, seenAt: new Date(Date.now() - at).toISOString() }]);
    await see('ACTIVE', 60_000);
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version), /offer on Steam/);
    await see('DECLINED', 0);
    await m.cancelAgreement('alice', t.id, t.version);
    assert.equal((await db.query('SELECT 1 FROM agreement_cases')).length, 0);
  } finally { await db.close(); }
});

test('S25-C: an agreement cannot be reopened after the first minutes to walk away without penalty', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 120), items = { offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] };
    for (const who of ['alice', 'bob']) await assert.rejects(m.change(who, t.id, 'revise', t.version, items as never), { code: 'REOPEN_CLOSED' });
    m.agreementMinutes = async () => 5;
    assert.equal((await m.change('bob', t.id, 'revise', t.version, items as never)).status, 'COUNTERED');
  } finally { await db.close(); }
});

test('S25-C: a false "I have my skins" does not tie the other one down, and the case is about whoever said it', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 120);
    await db.query("UPDATE inventory_items SET source='steam',steam_asset_id=CASE id WHEN 'a-knife' THEN '9000001' ELSE '9000002' END WHERE id IN ('a-knife','b-gloves')");
    await m.confirmReceived('alice', t.id);
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version), { code: 'CLAIM_CHECKING' });
    m.claimMinutes = async () => 61;
    await db.query("INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_success_at,last_result,item_count) SELECT u,now(),now(),'OK',1 FROM unnest(ARRAY['alice','bob']) u ON CONFLICT(user_id) DO UPDATE SET last_success_at=now(),last_result='OK'");
    await db.query("UPDATE inventory_items SET removed_at=now(),tradable=false,listed=false WHERE id='a-knife'");
    await assert.rejects(m.cancelAgreement('bob', t.id, t.version), { code: 'SKINS_MOVED' });
    await db.query("UPDATE inventory_items SET removed_at=NULL,tradable=true WHERE id='a-knife'");
    await m.cancelAgreement('bob', t.id, t.version);
    assert.deepEqual([await reasons(db, 'alice'), await reasons(db, 'bob')], [['FALSE_CLAIM'], []]);
  } finally { await db.close(); }
});

test('S25-C: when the inventories cannot be read, there is no case about the claim; saying it oneself is no way out', async () => {
  const { db, m } = await setup();
  try {
    let t = await agree(db, m, 120); m.claimMinutes = async () => 61;
    await m.confirmReceived('alice', t.id); await m.cancelAgreement('bob', t.id, t.version);
    assert.equal((await db.query('SELECT 1 FROM agreement_cases')).length, 0);
    t = await agree(db, m, 120); await m.confirmReceived('bob', t.id); await m.cancelAgreement('bob', t.id, t.version);
    assert.deepEqual(await reasons(db, 'bob'), ['CANCELED']);
  } finally { await db.close(); }
});

test('S25-C: an offer number typed by hand holds the skins for the day, not longer', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 120), linked = await m.change('alice', t.id, 'link', t.version, '123456');
    await assert.rejects(m.cancelAgreement('bob', t.id, linked.version), { code: 'OFFER_ON_STEAM' });
    m.agreementMinutes = async () => 25 * 60;
    await m.cancelAgreement('bob', t.id, linked.version);
    assert.equal((await db.query('SELECT 1 FROM agreement_cases')).length, 0);
  } finally { await db.close(); }
});

test('S25-C: asking for closure early and waiting is breaking the agreement oneself', async () => {
  for (const [asked, fault] of [[60, ['bob', 'CLOSED_ALONE']], [25 * 60, ['alice', 'NOT_SENT']], [5, null]] as const) {
    const { db, m } = await setup();
    try {
      const t = await agree(db, m, asked), r = await m.changeClosure('bob', t.id, 'request', t.version, true);
      await db.query("UPDATE trades SET closure_requested_at=now()-interval '49 hours' WHERE id=$1", [t.id]);
      m.agreementMinutes = async () => asked + 49 * 60;
      await m.changeClosure('bob', t.id, 'confirm', r.version, true);
      assert.deepEqual((await db.query<{ user_id: string; reason: string }>('SELECT user_id,reason FROM agreement_cases')).map(c => [c.user_id, c.reason]), fault ? [fault] : []);
    } finally { await db.close(); }
  }
});

test('S25-C: deleting the account and coming back keeps what was confirmed, with no SteamID stored; an open case leaves no trace', async () => {
  const { db, m } = await setup(), hash = identityHasher(), mod = new ModerationService(db, hash), steamId = '76561190000000001';
  try {
    await db.query("UPDATE users SET steam_id=$1,identity_verified=true WHERE id='alice'", [steamId]);
    let t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
    const first = (await cases(db, 'alice'))[0]!.id; await mod.explainAgreementCase('alice', first, 'x'); await confirm(mod, first);
    t = await agree(db, m, 60); await m.cancelAgreement('alice', t.id, t.version);
    await new AccountService(db, hash).remove('alice');
    const kept = await db.query<{ identity_hash: string }>('SELECT * FROM penalty_records');
    assert.equal(kept.length, 1, 'only the confirmed one'); assert.ok(!JSON.stringify(kept).includes(steamId));
    assert.deepEqual((await cases(db, 'alice')).map(c => c.status), ['CONFIRMED']);
    await db.query("UPDATE users SET steam_id=$1,identity_verified=true WHERE id='bob'", [steamId]); // the same person, signed up again
    t = await m.send('charlie', { recipientId: 'bob', offeredAssetIds: ['c-knife'], requestedAssetIds: ['b-gloves'] });
    const a = await m.change('bob', t.id, 'accept', 1); await m.cancelAgreement('bob', t.id, a.version);
    const again = (await cases(db, 'bob'))[0]!.id; await mod.explainAgreementCase('bob', again, 'x');
    assert.equal((await confirm(mod, again)).days, 2, 'the second one, not a first warning');
  } finally { await db.close(); }
});

test('S25-C: the sender is reminded 12 and 3 hours before, and both when the day is over, once each', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m), at = (h: number) => m.remindAgreements(new Date(Date.now() + h * 3_600_000 + 60_000));
    assert.deepEqual([await at(2), await at(12), await at(13), await at(21), await at(22), await at(24), await at(30)], [0, 1, 0, 1, 0, 2, 0]);
    const kinds = async (u: string) => (await db.query<{ kind: string }>("SELECT kind FROM notifications WHERE user_id=$1 AND kind LIKE 'SEND%' ORDER BY kind", [u])).map(n => n.kind);
    assert.deepEqual([await kinds('alice'), await kinds('bob')], [['SEND_OVERDUE', 'SEND_REMINDER_12', 'SEND_REMINDER_3'], ['SEND_OVERDUE']]);
    await m.cancelAgreement('bob', t.id, t.version);
  } finally { await db.close(); }
});

test('a confirmed case can be appealed, and another moderator decides', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 60), mod = new ModerationService(db);
    await m.cancelAgreement('alice', t.id, t.version);
    const id = (await cases(db, 'alice'))[0]!.id; await mod.explainAgreementCase('alice', id, 'x'); await confirm(mod, id);
    const [mine] = await mod.mySanctions('alice') as unknown as { id: string }[];
    await mod.appeal('alice', mine!.id, 'Bob asked me to cancel');
    const appeal = async (who: string) => ((await mod.sanctionsOverview(who)) as unknown as { appeals: { id: string; canResolve: boolean }[] }).appeals[0]!;
    assert.deepEqual([(await appeal('mod')).canResolve, (await appeal('mod2')).canResolve], [false, true]);
    await assert.rejects(mod.resolveAppeal('mod', (await appeal('mod')).id, { decision: 'UPHELD', note: 'x' }), { code: 'SECOND_MODERATOR_REQUIRED' });
    await mod.resolveAppeal('mod2', (await appeal('mod2')).id, { decision: 'REVOKED', note: 'Agreed by both' });
    assert.equal((await db.query('SELECT 1 FROM sanctions WHERE revoked_at IS NULL')).length, 0);
  } finally { await db.close(); }
});

test('S26-K: with a single moderator, whoever confirmed the case decides the appeal, never one of their own trades', async () => {
  const { db, m } = await setup();
  try {
    const t = await agree(db, m, 60), mod = new ModerationService(db);
    await m.cancelAgreement('alice', t.id, t.version);
    const id = (await cases(db, 'alice'))[0]!.id; await mod.explainAgreementCase('alice', id, 'x'); await confirm(mod, id);
    const [mine] = await mod.mySanctions('alice') as unknown as { id: string }[];
    await mod.appeal('alice', mine!.id, 'Bob asked me to cancel');
    type Appeal = { id: string; canResolve: boolean; onlyModerator: boolean };
    const appeal = async () => ((await mod.sanctionsOverview('mod')) as unknown as { appeals: Appeal[] }).appeals[0]!;
    // The trader being a moderator does not make them a second one: nobody decides their own appeal.
    await db.query("DELETE FROM staff_roles WHERE user_id<>'mod'"); await db.query("INSERT INTO staff_roles(user_id,role) VALUES('alice','moderator')");
    const own = await appeal(); assert.deepEqual([own.canResolve, own.onlyModerator], [true, true]);
    await assert.rejects(mod.resolveAppeal('alice', own.id, { decision: 'REVOKED', note: 'x' }), { code: 'CONFLICT_OF_INTEREST' });
    // As soon as there is somebody else, it is theirs, in the service and in the database.
    await db.query("INSERT INTO staff_roles(user_id,role) VALUES('charlie','moderator')");
    assert.deepEqual([(await appeal()).canResolve, (await appeal()).onlyModerator], [false, false]);
    await assert.rejects(mod.resolveAppeal('mod', own.id, { decision: 'UPHELD', note: 'x' }), { code: 'SECOND_MODERATOR_REQUIRED' });
    await assert.rejects(db.query("UPDATE appeals SET status='UPHELD',resolved_at=now(),resolved_by='mod',resolution_note='x' WHERE id=$1", [own.id]), /different moderator/);
    await db.query("DELETE FROM staff_roles WHERE user_id='charlie'");
    await mod.resolveAppeal('mod', own.id, { decision: 'REVOKED', note: 'Agreed by both' });
    assert.equal((await db.query('SELECT 1 FROM sanctions WHERE revoked_at IS NULL')).length, 0);
  } finally { await db.close(); }
});

test('1000 skins are listed and taken off the Market in one request each', async () => {
  const { db, m } = await setup();
  try {
    await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at) SELECT 'bulk-'||n,'alice','ak-47-redline','AK-47 | Redline','rifle','FT',0.2,1000,'EUR',true,false,'demo',now() FROM generate_series(1,999) n");
    const ids = Array.from({ length: 999 }, (_, i) => 'bulk-' + (i + 1));
    const started = Date.now(), r = await m.createListings('alice', { assetIds: [...ids, 'b-gloves'], marginPct: 5, maxDiscountPct: null, wants: { kind: 'open' } });
    assert.deepEqual([r.listed.length, r.skipped], [999, [{ assetId: 'b-gloves', code: 'ASSET_UNAVAILABLE' }]]);
    assert.ok(Date.now() - started < 5000);
    assert.equal((await m.closeListings('alice', [...ids, 'b-gloves'])).closed.length, 999);
    assert.equal((await db.query("SELECT 1 FROM inventory_items WHERE id LIKE 'bulk-%' AND listed")).length, 0);
    assert.equal((await db.query("SELECT 1 FROM listings WHERE asset_id='b-gloves' AND status='closed'")).length, 0, 'never touches another trader');
  } finally { await db.close(); }
});

test('S26-A: an offer nobody answered in 14 days closes by itself and both are told; an agreement never does', async () => {
  const { db, m } = await setup();
  try {
    const old = await m.send('charlie', { recipientId: 'bob', offeredAssetIds: ['c-knife'], requestedAssetIds: ['b-knife'] }), agreed = await agree(db, m);
    await db.query("UPDATE trades SET updated_at=now()-interval '13 days'"); assert.equal(await m.expireOffers(), 0);
    await db.query("UPDATE trades SET updated_at=now()-interval '15 days'"); assert.equal(await m.expireOffers(), 1); assert.equal(await m.expireOffers(), 0);
    const status = async (id: string) => (await db.query<{ status: string }>('SELECT status FROM trades WHERE id=$1', [id]))[0]!.status;
    assert.deepEqual([await status(old.id), await status(agreed.id)], ['EXPIRED', 'AGREED']);
    for (const u of ['bob', 'charlie']) assert.equal((await db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND kind='OFFER_EXPIRED'", [u])).length, 1);
  } finally { await db.close(); }
});
