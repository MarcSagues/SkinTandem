// S26-K (ADR-019): what the terms and the privacy policy promise. No penalty without a person, 18+ and terms, and closed cases deleted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connectDb, migrate, MIGRATIONS, type Database } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { ModerationService } from '../src/moderation.ts';
import { AccountService } from '../src/account.ts';
import { TermsGuard } from '../src/auth.ts';
import { purgeClosedCases, runMaintenance } from '../src/maintenance.ts';
import { SessionService } from '../src/session.ts';
import { Monitor } from '../src/monitor.ts';
import { createMetrics } from '../src/observability.ts';
import { TradeTokenCipher, seedDemoTradingSetup } from '../src/trading-setup.ts';
import { TERMS_VERSION } from '../../../packages/contracts/src/index.ts';
import { testConfig } from './db-target.ts';

async function setup() {
  const config = await testConfig(), db = await connectDb(config);
  await migrate(db, config); await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
  return { db, m: new MarketplaceService(db), mod: new ModerationService(db) };
}
const count = async (db: Database, table: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`))[0]!.n;
async function broken(db: Database, m: MarketplaceService) {
  const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }), a = await m.change('bob', t.id, 'accept', 1);
  m.agreementMinutes = async () => 60; await m.cancelAgreement('alice', t.id, a.version);
  return (await db.query<{ id: string }>('SELECT id FROM agreement_cases WHERE trade_id=$1', [t.id]))[0]!.id;
}

test('migration 034: automatic sanctions nobody looked at become cases; reviewed and lifted ones stay', async () => {
  const config = await testConfig(), db = await connectDb(config);
  try {
    await db.exec('CREATE TABLE schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const v of MIGRATIONS.filter(v => v < '034')) { await db.exec(await readFile(`infra/db/migrations/${v}.sql`, 'utf8')); await db.query('INSERT INTO schema_migrations(version) VALUES($1)', [v]); }
    for (const f of ['001_demo', '002_moderation_demo', '003_second_moderator_demo']) await db.exec(await readFile(`infra/db/seeds/${f}.sql`, 'utf8'));
    await seedDemoTradingSetup(db, TradeTokenCipher.fromConfig(true));
    const m = new MarketplaceService(db), ids: string[] = [];
    for (let i = 0; i < 4; i++) { const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }); await m.change('alice', t.id, 'withdraw', 1); ids.push(t.id); }
    const add = (id: string, trade: string, note: string) => db.query("INSERT INTO sanctions(id,user_id,kind,trade_id,note,issued_by,ends_at) VALUES($1,'alice','RESTRICTED',$2,$3,NULL,now()+interval '2 days')", [id, trade, note]);
    await add('s-open', ids[0]!, 'You accepted a trade and did not send the offer on Steam.'); await add('s-appealed', ids[1]!, 'You canceled a trade you had accepted.');
    await add('s-upheld', ids[2]!, 'You canceled a trade you had accepted.'); await add('s-lifted', ids[3]!, 'You canceled a trade you had accepted.');
    await db.query("INSERT INTO appeals(id,sanction_id,user_id,note) VALUES('a-1','s-appealed','alice','Bob asked me to')");
    await db.query("INSERT INTO moderation_actions(id,moderator_id,action,sanction_id,note) VALUES('m-1','mod','SANCTION_REVOKED','s-upheld','looked at')");
    await db.query("UPDATE sanctions SET revoked_at=now(),revoked_by='mod',revoke_note='x' WHERE id='s-lifted'");
    await db.query("INSERT INTO notifications(id,user_id,kind,message,sanction_id) VALUES('n-1','alice','SANCTION_ISSUED','You cannot trade','s-open')");
    await db.query("INSERT INTO user_settings(user_id,show_in_traders) VALUES('alice',true)");
    await migrate(db, config);
    assert.deepEqual((await db.query<{ id: string }>('SELECT id FROM sanctions ORDER BY id')).map(s => s.id), ['s-lifted', 's-upheld']);
    assert.deepEqual((await db.query('SELECT trade_id,reason,statement,status FROM agreement_cases ORDER BY reason DESC')), [{ trade_id: ids[0], reason: 'NOT_SENT', statement: null, status: 'OPEN' }, { trade_id: ids[1], reason: 'CANCELED', statement: 'Bob asked me to', status: 'OPEN' }]);
    assert.deepEqual((await db.query("SELECT kind FROM notifications WHERE user_id='alice' AND kind IN ('SANCTION_ISSUED','AGREEMENT_CASE_OPENED')")).map(n => n.kind), ['AGREEMENT_CASE_OPENED', 'AGREEMENT_CASE_OPENED']);
    assert.deepEqual(await db.query("SELECT show_in_traders FROM user_settings WHERE user_id='alice'"), [{ show_in_traders: false }]);
  } finally { await db.close(); }
});

test('closed cases go 90 days after they end, with their notices and log lines; what is alive stays', async () => {
  const { db, m, mod } = await setup();
  try {
    const old = await broken(db, m); await mod.explainAgreementCase('alice', old, 'x'); const { sanctionId } = await mod.resolveAgreementCase('mod', old, { decision: 'CONFIRMED', note: 'x' });
    await mod.report('bob', { targetKind: 'USER', targetId: 'alice', reason: 'SPAM' }); const [r] = await db.query<{ id: string }>('SELECT id FROM reports');
    const long = await mod.issueSanction('mod', { userId: 'alice', kind: 'RESTRICTED', days: 30, note: 'spam', reportId: r!.id } as never) as { id: string };
    const back = (days: number) => db.exec(`UPDATE agreement_cases SET created_at=created_at-interval '${days} days',resolved_at=resolved_at-interval '${days} days';UPDATE reports SET created_at=created_at-interval '${days} days',resolved_at=resolved_at-interval '${days} days';UPDATE sanctions SET created_at=created_at-interval '${days} days',ends_at=ends_at-interval '${days} days'`);
    await back(89); assert.equal(await purgeClosedCases(db), 0);
    await back(2);
    assert.equal(await purgeClosedCases(db), 2, 'the case and its warning');
    assert.deepEqual((await db.query<{ id: string }>('SELECT id FROM sanctions')).map(s => s.id), [long.id], 'the restriction ended 61 days ago');
    assert.equal(await count(db, 'agreement_cases'), 0); assert.equal(await count(db, 'reports'), 1, 'the report waits for the sanction that came out of it');
    assert.equal((await db.query('SELECT 1 FROM moderation_actions WHERE sanction_id=$1', [sanctionId])).length, 0);
    await back(30); assert.equal(await purgeClosedCases(db), 2);
    assert.deepEqual([await count(db, 'sanctions'), await count(db, 'reports'), await count(db, 'moderation_actions')], [0, 0, 0]);
    assert.equal((await db.query('SELECT 1 FROM notifications WHERE sanction_id IS NOT NULL')).length, 0);
    await mod.report('bob', { targetKind: 'USER', targetId: 'alice', reason: 'SPAM' }); const [n] = await db.query<{ id: string }>('SELECT id FROM reports');
    await mod.resolveReport('mod', n!.id, { decision: 'DISMISSED', note: 'x', hideMessage: false });
    await assert.rejects(db.query('DELETE FROM moderation_actions'), /Immutable/, 'nobody else can delete from the log');
  } finally { await db.close(); }
});

test('an open appeal keeps its sanction, and a case nobody decided in a month closes with no consequences', async () => {
  const { db, m, mod } = await setup();
  try {
    const id = await broken(db, m); await mod.explainAgreementCase('alice', id, 'x'); await mod.resolveAgreementCase('mod', id, { decision: 'CONFIRMED', note: 'x' });
    const [s] = await mod.mySanctions('alice') as unknown as { id: string }[]; await mod.appeal('alice', s!.id, 'please');
    await db.exec("UPDATE agreement_cases SET created_at=created_at-interval '200 days',resolved_at=resolved_at-interval '200 days';UPDATE sanctions SET created_at=created_at-interval '200 days'");
    assert.equal(await purgeClosedCases(db), 0); assert.equal(await count(db, 'agreement_cases'), 1);
    const waiting = await broken(db, m);
    await db.query("UPDATE agreement_cases SET created_at=now()-interval '31 days' WHERE id=$1", [waiting]);
    assert.equal((await runMaintenance(db)).undecidedCases, 1);
    assert.deepEqual(await db.query('SELECT status,resolved_by,sanction_id FROM agreement_cases WHERE id=$1', [waiting]), [{ status: 'EXPIRED', resolved_by: null, sanction_id: null }]);
    assert.equal(await count(db, 'sanctions'), 1);
  } finally { await db.close(); }
});

test('a reported message of a deleted account loses its text when the report goes', async () => {
  const { db, m, mod } = await setup();
  try {
    const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }), said = await m.message('alice', t.id, 'pay me outside') as { id: string };
    await mod.report('bob', { targetKind: 'MESSAGE', targetId: said.id, reason: 'SCAM_ATTEMPT' });
    await new AccountService(db).remove('alice');
    const text = async () => (await db.query<{ body: string }>('SELECT body FROM messages WHERE id=$1', [said.id]))[0]!.body;
    assert.equal(await text(), 'pay me outside');
    const [r] = await db.query<{ id: string }>('SELECT id FROM reports'); await mod.resolveReport('mod', r!.id, { decision: 'ACTIONED', note: 'x', hideMessage: true });
    await db.exec("UPDATE reports SET created_at=created_at-interval '91 days',resolved_at=resolved_at-interval '91 days'"); await runMaintenance(db);
    assert.deepEqual([await text(), await count(db, 'reports')], ['[deleted]', 0]);
  } finally { await db.close(); }
});

test('terms: version and date are kept once, asked again when they change, and gone with the account', async () => {
  const { db, m } = await setup(), accounts = new AccountService(db);
  try {
    assert.deepEqual((await m.me('alice') as { terms: unknown }).terms, { version: TERMS_VERSION, accepted: false });
    await assert.rejects(accounts.acceptTerms('alice', 'another'), { code: 'TERMS_CHANGED' });
    await accounts.acceptTerms('alice', TERMS_VERSION);
    const at = async () => (await db.query<{ terms_accepted_at: Date }>("SELECT terms_accepted_at FROM users WHERE id='alice'"))[0]!.terms_accepted_at, first = String(await at());
    await accounts.acceptTerms('alice', TERMS_VERSION); assert.equal(String(await at()), first);
    assert.equal(await accounts.hasAcceptedTerms('alice'), true); assert.ok(!('terms_version' in await m.me('alice')));
    await db.query("UPDATE users SET terms_version='2020-01-01' WHERE id='alice'"); assert.equal(await accounts.hasAcceptedTerms('alice'), false);
    await accounts.remove('alice'); assert.equal(await at(), null);
  } finally { await db.close(); }
});

test('terms guard: reading and leaving work, writing does not until accepted', async () => {
  let accepted = false, asked = 0, exempt = false;
  const guard = new TermsGuard({ getAllAndOverride: () => exempt } as never, async () => { asked++; return accepted; });
  const run = (method: string, actor?: string) => guard.canActivate({ switchToHttp: () => ({ getRequest: () => ({ method, skinTandemIdentity: actor ? { actor } : undefined }) }), getHandler: () => 0, getClass: () => 0 } as never);
  assert.equal(await run('GET', 'a'), true); assert.equal(await run('POST'), true, 'public routes have no account');
  await assert.rejects(run('POST', 'a'), { code: 'TERMS_REQUIRED' });
  exempt = true; assert.equal(await run('POST', 'a'), true); exempt = false;
  accepted = true; assert.equal(await run('POST', 'a'), true); const before = asked; await run('PATCH', 'a'); assert.equal(asked, before, 'asked once');
});

test('remember me: thirty days only when chosen', async () => {
  const { db } = await setup(), now = new Date('2027-01-12T10:00:00Z'), sessions = new SessionService(db, 'STEAM', () => now), steamId64 = '76561198000000009';
  try {
    await db.query("INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES('real',$1,'Real',true)", [steamId64]);
    const days = async (remember?: boolean) => { const s = await sessions.issueSteam({ verification: 'VERIFIED', actor: 'real', steamId64, ...(remember === undefined ? {} : { remember }) }); return [s.remember, (Date.parse(s.expiresAt) - now.getTime()) / 86_400_000]; };
    assert.deepEqual([await days(), await days(false), await days(true)], [[false, 7], [false, 7], [true, 30]]);
  } finally { await db.close(); }
});

test('a broken agreement nobody decides reaches the moderators as an alert, a day after they can decide', async () => {
  const { db, m } = await setup(), id = await broken(db, m);
  const waiting = async () => { const w = new Monitor(db, createMetrics(), { site: 'https://x.test' }); await w.round(); return w.checks().find(c => c.id === 'moderation')!.ok; };
  const opened = (hours: number) => db.query("UPDATE agreement_cases SET created_at=now()-make_interval(hours=>$2::int) WHERE id=$1", [id, hours]);
  try {
    assert.equal(await waiting(), true, 'just opened');
    await opened(47); assert.equal(await waiting(), true, 'the first day belongs to the trader');
    await opened(49); assert.equal(await waiting(), false, 'and a day later somebody has to look');
    await db.query("UPDATE agreement_cases SET statement='I was away',statement_at=now() WHERE id=$1", [id]); assert.equal(await waiting(), false, 'explaining late does not restart the wait');
    await db.query("UPDATE agreement_cases SET status='DISMISSED',resolved_at=now(),resolved_by='mod',resolution_note='ok' WHERE id=$1", [id]); assert.equal(await waiting(), true);
  } finally { await db.close(); }
});

test('a reserve only sees and decides what involves every moderator', async () => {
  const { db, m } = await setup(), mod = new ModerationService(db);
  const code = (c: string) => ({ code: c }), kinds = async (u: string) => (await db.query<{ kind: string }>("SELECT kind FROM notifications WHERE user_id=$1 AND kind='MODERATION_CASE'", [u])).length;
  type Queue = { reserve: boolean; reports: { id: string }[]; disputes: { id: string }[]; agreementCases: number };
  const queue = async (who: string) => (await mod.queue(who)) as unknown as Queue;
  const report = async (from: string, about: string) => String((await mod.report(from, { targetKind: 'USER', targetId: about, reason: 'OTHER', note: 'x' } as never))!.id);
  try {
    // Bob is the only moderator and mod2 his reserve.
    await db.query('DELETE FROM staff_roles'); await db.query("INSERT INTO staff_roles(user_id,role) VALUES('bob','moderator'),('mod2','reserve')");
    const me = await m.me('mod2') as unknown as { is_moderator: boolean; is_reserve_moderator: boolean };
    assert.deepEqual([me.is_moderator, me.is_reserve_moderator, await mod.isModerator('mod2')], [false, true, false]);

    // Somebody else's case: not listed, not opened, not decided, and no notice.
    const others = await report('charlie', 'alice');
    assert.deepEqual([(await queue('bob')).reports.map(r => r.id), (await queue('mod2')).reports, await kinds('mod2')], [[others], [], 0]);
    await assert.rejects(mod.resolveReport('mod2', others, { decision: 'ACTIONED', note: 'x', hideMessage: false } as never), code('MODERATOR_REQUIRED'));
    await assert.rejects(mod.issueSanction('mod2', { userId: 'alice', kind: 'WARNING', note: 'x' } as never), code('MODERATOR_REQUIRED'));
    await assert.rejects(mod.issueSanction('mod2', { userId: 'alice', kind: 'WARNING', note: 'x', reportId: others } as never), code('MODERATOR_REQUIRED'));

    // Bob reports the same trader: that report is the reserve's, and deciding it does not touch the other one.
    const bobs = await report('bob', 'alice');
    assert.deepEqual([(await queue('mod2')).reserve, (await queue('mod2')).reports.map(r => r.id), await kinds('mod2')], [true, [bobs], 1]);
    await assert.rejects(mod.resolveReport('bob', bobs, { decision: 'DISMISSED', note: 'x', hideMessage: false } as never), code('CONFLICT_OF_INTEREST'));
    await mod.resolveReport('mod2', bobs, { decision: 'DISMISSED', note: 'x', hideMessage: false } as never);
    assert.deepEqual((await queue('bob')).reports.map(r => r.id), [others]);

    // An agreement with Bob that Alice broke, from the case to the appeal.
    const id = await broken(db, m);
    assert.deepEqual([(await queue('mod2')).agreementCases, (await mod.agreementCases('mod2')).length, await kinds('mod2')], [1, 1, 2]);
    await assert.rejects(mod.agreementCase('bob', id), code('CONFLICT_OF_INTEREST'));
    assert.equal((await mod.agreementCase('mod2', id)).case.id, id);
    await mod.explainAgreementCase('alice', id, 'x');
    const { sanctionId } = await mod.resolveAgreementCase('mod2', id, { decision: 'CONFIRMED', note: 'Never sent' });
    await assert.rejects(mod.revokeSanction('bob', sanctionId!, 'x'), code('CONFLICT_OF_INTEREST'));
    const appeal = String((await mod.appeal('alice', sanctionId!, 'Bob agreed'))!.id);
    assert.equal(await kinds('mod2'), 3);
    const seen = async (who: string) => (await mod.sanctionsOverview(who)).appeals.map(a => [a.canResolve, a.onlyModerator]);
    assert.deepEqual([await seen('bob'), await seen('mod2')], [[[false, false]], [[true, true]]]);
    await assert.rejects(mod.resolveAppeal('bob', appeal, { decision: 'UPHELD', note: 'x' }), code('CONFLICT_OF_INTEREST'));
    await assert.rejects(db.query("UPDATE appeals SET status='UPHELD',resolved_at=now(),resolved_by='bob',resolution_note='x' WHERE id=$1", [appeal]), /case of their own/);

    // With a second moderator, or with none, the reserve has nothing to see.
    await db.query("INSERT INTO staff_roles(user_id,role) VALUES('charlie','moderator')");
    assert.deepEqual([await seen('mod2'), await seen('charlie')], [[], [[true, false]]]);
    await assert.rejects(mod.resolveAppeal('mod2', appeal, { decision: 'REVOKED', note: 'x' }), code('MODERATOR_REQUIRED'));
    await db.query("DELETE FROM staff_roles WHERE role='moderator'");
    assert.deepEqual([await seen('mod2'), (await queue('mod2')).reports], [[], []]);
    await db.query("INSERT INTO staff_roles(user_id,role) VALUES('bob','moderator')");
    await mod.resolveAppeal('mod2', appeal, { decision: 'REVOKED', note: 'Both agreed' });
    assert.equal((await db.query('SELECT 1 FROM sanctions WHERE revoked_at IS NULL')).length, 0);
  } finally { await db.close(); }
});

test('a dispute with the only moderator goes to the reserve, chat included, and no other dispute does', async () => {
  const { db, m } = await setup(), mod = new ModerationService(db);
  try {
    await db.query('DELETE FROM staff_roles'); await db.query("INSERT INTO staff_roles(user_id,role) VALUES('bob','moderator'),('mod2','reserve')");
    const t = await m.send('alice', { recipientId: 'bob', offeredAssetIds: ['a-knife'], requestedAssetIds: ['b-gloves'] }); await m.change('bob', t.id, 'accept', 1);
    const d = String((await mod.openDispute('alice', t.id, { reason: 'OTHER', note: 'x' } as never))!.id);
    assert.equal((await mod.disputeCase('mod2', d)).canResolve, true);
    await assert.rejects(mod.resolveDispute('bob', d, { decision: 'DISMISSED', note: 'x' }), { code: 'CONFLICT_OF_INTEREST' });
    // The same dispute, had it been between two other people.
    await db.query("UPDATE staff_roles SET user_id='charlie' WHERE user_id='bob'");
    await assert.rejects(mod.disputeCase('mod2', d), { code: 'MODERATOR_REQUIRED' });
    await assert.rejects(mod.resolveDispute('mod2', d, { decision: 'DISMISSED', note: 'x' }), { code: 'MODERATOR_REQUIRED' });
    assert.deepEqual((await mod.queue('mod2')).disputes, []);
  } finally { await db.close(); }
});
