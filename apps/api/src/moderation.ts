import { randomUUID } from 'node:crypto';
import type { Database, SQL, Row } from './db.ts';
import { fail } from './errors.ts';
import type { ReportDto, DisputeDto, ResolveReportDto, ResolveDisputeDto, SanctionDto, ResolveAppealDto, ResolveAgreementCaseDto } from '../../../packages/contracts/src/index.ts';
import { activeRestriction } from './restrictions.ts';
import { assertCanDecide, callReserve, staffRole, type StaffRole } from './staff.ts';

// Reports and disputes are user claims for human review. Nothing here changes a trade's status,
// Steam verification, reservations or any public metric, and nothing is presented as Steam evidence.
// The reported user is not told who reported them.

const uuid = () => randomUUID();
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
/** States after both players accepted the same revision: only then is there an exchange to dispute. */
export const DISPUTABLE_STATUSES = ['AGREED', 'PENDING_ON_STEAM', 'TRADE_PROTECTION', 'FINAL', 'REVERSED', 'MISMATCH', 'CLOSED_UNVERIFIED'] as const;
/** S26-K (ADR-019): what each confirmed broken agreement of the last 90 days costs. Days without trading; 0 is a warning. */
export const PENALTY_DAYS = [0, 2, 7, 30] as const;
/** Time the trader has to explain before a moderator can confirm the case. Dismissing it never waits. */
export const EXPLAIN_HOURS = 24;
const clip = (text: string, max = 1000) => (text.length <= max ? text : text.slice(0, max - 1) + '…');

type TradeRow = Row & { id: string; initiator_id: string; recipient_id: string; status: string };

export class ModerationService {
  constructor(readonly db: Database, private readonly identityHash?: (steamId: string) => string) {}

  async isModerator(actor: string, q: SQL = this.db) {
    return (await q.query("SELECT 1 FROM staff_roles WHERE user_id=$1 AND role='moderator'", [actor])).length > 0;
  }
  /** For the queries of a list: null for a moderator, who sees every row; the reserve's own id otherwise. */
  private async reserveOnly(q: SQL, actor: string) { return (await staffRole(q, actor)) === 'reserve' ? actor : null; }
  private async name(q: SQL, id: string) {
    const [u] = await q.query<{ display_name: string }>('SELECT display_name FROM users WHERE id=$1', [id]);
    return u?.display_name ?? 'another trader';
  }
  private async participantTrade(q: SQL, id: string, actor: string, lock = false) {
    // Membership is part of the query: a non-participant cannot learn the trade exists.
    const [t] = await q.query<TradeRow>(`SELECT id,initiator_id,recipient_id,status FROM trades WHERE id=$1 AND (initiator_id=$2 OR recipient_id=$2) ${lock ? 'FOR UPDATE' : ''}`, [id, actor]);
    if (!t) fail(404, 'NOT_FOUND', 'Trade not found');
    return t;
  }
  private notify(q: SQL, userId: string, kind: string, message: string, tradeId: string | null, disputeId: string | null = null, sanctionId: string | null = null) {
    return q.query('INSERT INTO notifications(id,user_id,trade_id,kind,message,dispute_id,sanction_id) VALUES($1,$2,$3,$4,$5,$6,$7)', [uuid(), userId, tradeId, kind, clip(message), disputeId, sanctionId]);
  }

  // ---- Participants ----

  async report(actor: string, dto: ReportDto) {
    return this.db.transaction(async q => {
      let subject: string, tradeId: string | null = null, messageId: string | null = null;
      if (dto.targetKind === 'USER') {
        const [u] = await q.query<{ id: string }>('SELECT id FROM users WHERE id=$1', [dto.targetId]);
        if (!u) fail(404, 'NOT_FOUND', 'Trader not found');
        subject = u.id;
      } else if (dto.targetKind === 'MESSAGE') {
        const [m] = await q.query<{ id: string; trade_id: string; sender_id: string }>(
          'SELECT m.id,m.trade_id,m.sender_id FROM messages m JOIN trades t ON t.id=m.trade_id WHERE m.id=$1 AND (t.initiator_id=$2 OR t.recipient_id=$2)', [dto.targetId, actor]);
        if (!m) fail(404, 'NOT_FOUND', 'Message not found');
        subject = m.sender_id; tradeId = m.trade_id; messageId = m.id;
      } else {
        const [l] = await q.query<{ owner_id: string }>("SELECT owner_id FROM listings WHERE id=$1 AND status='active'", [dto.targetId]);
        if (!l) fail(404, 'NOT_FOUND', 'Listing not found');
        subject = l.owner_id;
      }
      if (subject === actor) fail(422, 'CANNOT_REPORT_SELF', 'You cannot report yourself');
      const open = await q.query("SELECT 1 FROM reports WHERE reporter_id=$1 AND target_kind=$2 AND target_id=$3 AND status='OPEN'", [actor, dto.targetKind, dto.targetId]);
      if (open.length) fail(409, 'REPORT_ALREADY_OPEN', 'You already reported this. A moderator will review it.');
      const [row] = await q.query(
        'INSERT INTO reports(id,reporter_id,subject_user_id,target_kind,target_id,trade_id,message_id,reason,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,target_kind,reason,status,created_at',
        [uuid(), actor, subject, dto.targetKind, dto.targetId, tradeId, messageId, dto.reason, dto.note ?? null]);
      await callReserve(q, [actor, subject]);
      return row;
    });
  }

  /** The reporter sees status only; the moderator's note may concern the other person. */
  myReports(actor: string) {
    return this.db.query('SELECT id,target_kind,target_id,reason,status,created_at,resolved_at FROM reports WHERE reporter_id=$1 ORDER BY created_at DESC,id LIMIT 100', [actor]);
  }

  async openDispute(actor: string, tradeId: string, dto: DisputeDto) {
    return this.db.transaction(async q => {
      const t = await this.participantTrade(q, tradeId, actor, true);
      if (!(DISPUTABLE_STATUSES as readonly string[]).includes(t.status)) fail(422, 'DISPUTE_NOT_AVAILABLE', 'Disputes open once both players have accepted the same revision');
      if ((await q.query("SELECT 1 FROM disputes WHERE trade_id=$1 AND opened_by=$2 AND status='OPEN'", [tradeId, actor])).length) fail(409, 'DISPUTE_ALREADY_OPEN', 'You already have an open dispute on this trade');
      const id = uuid();
      const [row] = await q.query('INSERT INTO disputes(id,trade_id,opened_by,reason,note) VALUES($1,$2,$3,$4,$5) RETURNING id,trade_id,opened_by,reason,note,status,created_at', [id, tradeId, actor, dto.reason, dto.note]);
      const other = t.initiator_id === actor ? t.recipient_id : t.initiator_id;
      await this.notify(q, other, 'DISPUTE_OPENED', `${await this.name(q, actor)} opened a dispute on your trade. A moderator will review it. The trade status does not change.`, tradeId, id);
      await callReserve(q, [t.initiator_id, t.recipient_id]);
      return row;
    });
  }

  async tradeDisputes(actor: string, tradeId: string) {
    await this.participantTrade(this.db, tradeId, actor);
    return this.db.query('SELECT id,opened_by,reason,note,status,created_at,resolved_at,resolution_note FROM disputes WHERE trade_id=$1 ORDER BY created_at,id', [tradeId]);
  }

  // ---- Moderators ----

  async queue(actor: string) {
    const reserve = await this.reserveOnly(this.db, actor);
    const reports = await this.db.query(
      `SELECT r.id,r.target_kind,r.target_id,r.reason,r.note,r.created_at,r.trade_id,
              r.reporter_id,ru.display_name AS reporter_name,r.subject_user_id,su.display_name AS subject_name,
              m.body AS message_body,m.moderation_status AS message_status,i.title AS listing_title,
              (SELECT count(*)::int FROM reports o WHERE o.target_kind=r.target_kind AND o.target_id=r.target_id AND o.status='OPEN') AS open_reports_on_target
         FROM reports r JOIN users ru ON ru.id=r.reporter_id JOIN users su ON su.id=r.subject_user_id
         LEFT JOIN messages m ON m.id=r.message_id
         LEFT JOIN listings l ON r.target_kind='LISTING' AND l.id=r.target_id LEFT JOIN inventory_items i ON i.id=l.asset_id
        WHERE r.status='OPEN' AND ($1::text IS NULL OR ($1 NOT IN (r.reporter_id,r.subject_user_id) AND needs_reserve(ARRAY[r.reporter_id,r.subject_user_id])))
        ORDER BY r.created_at,r.id LIMIT 100`, [reserve]);
    const disputes = await this.db.query(
      `SELECT d.id,d.trade_id,d.reason,d.note,d.created_at,d.opened_by,ou.display_name AS opened_by_name,
              t.status AS trade_status,t.steam_verification,t.initiator_id,t.recipient_id,iu.display_name AS initiator_name,ru.display_name AS recipient_name
         FROM disputes d JOIN users ou ON ou.id=d.opened_by JOIN trades t ON t.id=d.trade_id JOIN users iu ON iu.id=t.initiator_id JOIN users ru ON ru.id=t.recipient_id
        WHERE d.status='OPEN' AND ($1::text IS NULL OR ($1 NOT IN (t.initiator_id,t.recipient_id) AND needs_reserve(ARRAY[t.initiator_id,t.recipient_id])))
        ORDER BY d.created_at,d.id LIMIT 100`, [reserve]);
    const [cases] = await this.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM agreement_cases c JOIN trades t ON t.id=c.trade_id
        WHERE c.status='OPEN' AND ($1::text IS NULL OR ($1 NOT IN (t.initiator_id,t.recipient_id) AND needs_reserve(ARRAY[t.initiator_id,t.recipient_id])))`, [reserve]);
    return {
      reserve: reserve !== null,
      agreementCases: cases?.n ?? 0,
      reports: reports.map(r => ({ ...r, created_at: iso(r.created_at), canResolve: r.reporter_id !== actor && r.subject_user_id !== actor })),
      disputes: disputes.map(d => ({ ...d, created_at: iso(d.created_at), canResolve: d.initiator_id !== actor && d.recipient_id !== actor })),
    };
  }

  /** Full context for one dispute. Private chat is readable by moderators only through an existing dispute. */
  async disputeCase(actor: string, id: string) {
    const role: StaffRole = await staffRole(this.db, actor);
    const [d] = await this.db.query('SELECT * FROM disputes WHERE id=$1', [id]);
    if (!d) fail(404, 'NOT_FOUND', 'Dispute not found');
    const [t] = await this.db.query('SELECT t.id,t.initiator_id,t.recipient_id,iu.display_name AS initiator_name,ru.display_name AS recipient_name,t.status,t.current_revision,t.accepted_revision,t.steam_offer_id,t.steam_verification,t.steam_outcome,t.protected_until,t.updated_at FROM trades t JOIN users iu ON iu.id=t.initiator_id JOIN users ru ON ru.id=t.recipient_id WHERE t.id=$1', [d.trade_id]);
    if (role === 'reserve') await assertCanDecide(this.db, actor, [String(t!.initiator_id), String(t!.recipient_id)]);
    const items = await this.db.query('SELECT asset_id,side,snapshot_owner_id,snapshot_title,snapshot_price_minor FROM revision_assets WHERE trade_id=$1 AND revision=$2 ORDER BY side,asset_id', [d.trade_id, t!.accepted_revision ?? t!.current_revision]);
    const messages = await this.db.query('SELECT id,sender_id,body,moderation_status,created_at FROM messages WHERE trade_id=$1 ORDER BY created_at,id LIMIT 200', [d.trade_id]);
    const actions = await this.db.query('SELECT action,moderator_id,note,created_at FROM moderation_actions WHERE dispute_id=$1 ORDER BY created_at,id', [id]);
    return { dispute: d, trade: t, items, messages, actions, canResolve: t!.initiator_id !== actor && t!.recipient_id !== actor };
  }

  async resolveReport(actor: string, id: string, dto: ResolveReportDto) {
    return this.db.transaction(async q => {
      await staffRole(q, actor);
      const [r] = await q.query<Row & { reporter_id: string; subject_user_id: string; status: string; target_kind: string; target_id: string; message_id: string | null }>('SELECT * FROM reports WHERE id=$1 FOR UPDATE', [id]);
      if (!r) fail(404, 'NOT_FOUND', 'Report not found');
      await assertCanDecide(q, actor, [r.reporter_id, r.subject_user_id]);
      if (r.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This report was already resolved');
      if (dto.hideMessage && r.target_kind !== 'MESSAGE') fail(422, 'INVALID_ACTION', 'Only message reports can hide a message');
      const same = await this.closeReports(q, actor, r.target_kind, r.target_id, dto.decision, dto.note);
      if (dto.hideMessage) {
        await q.query("UPDATE messages SET moderation_status='HIDDEN' WHERE id=$1", [r.message_id]);
        await q.query("INSERT INTO moderation_actions(id,moderator_id,action,report_id,message_id,note) VALUES($1,$2,'MESSAGE_HIDDEN',$3,$4,$5)", [uuid(), actor, id, r.message_id, dto.note]);
      }
      return { id, status: dto.decision, resolvedReports: same.length, messageHidden: dto.hideMessage };
    });
  }

  /** Same decision for every open report on one target, except those that involve this moderator or that are not the reserve's. */
  private async closeReports(q: SQL, actor: string, targetKind: string, targetId: string, decision: 'ACTIONED' | 'DISMISSED', note: string) {
    const same = await q.query<{ id: string; reporter_id: string }>(
      "SELECT id,reporter_id FROM reports WHERE target_kind=$1 AND target_id=$2 AND status='OPEN' AND reporter_id<>$3 AND subject_user_id<>$3 AND ($4::text IS NULL OR needs_reserve(ARRAY[reporter_id,subject_user_id])) ORDER BY created_at,id FOR UPDATE", [targetKind, targetId, actor, await this.reserveOnly(q, actor)]);
    for (const rep of same) {
      await q.query('UPDATE reports SET status=$1,resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$4', [decision, actor, note, rep.id]);
      await q.query('INSERT INTO moderation_actions(id,moderator_id,action,report_id,note) VALUES($1,$2,$3,$4,$5)', [uuid(), actor, decision === 'ACTIONED' ? 'REPORT_ACTIONED' : 'REPORT_DISMISSED', rep.id, note]);
      await this.notify(q, rep.reporter_id, 'REPORT_REVIEWED', decision === 'ACTIONED' ? 'A moderator reviewed your report and took action. Thank you.' : 'A moderator reviewed your report and found no violation.', null);
    }
    return same;
  }

  async resolveDispute(actor: string, id: string, dto: ResolveDisputeDto) {
    return this.db.transaction(async q => {
      await staffRole(q, actor);
      const [d] = await q.query<Row & { trade_id: string; status: string }>('SELECT id,trade_id,status FROM disputes WHERE id=$1 FOR UPDATE', [id]);
      if (!d) fail(404, 'NOT_FOUND', 'Dispute not found');
      const [t] = await q.query<TradeRow>('SELECT id,initiator_id,recipient_id,status FROM trades WHERE id=$1', [d.trade_id]);
      await assertCanDecide(q, actor, [t!.initiator_id, t!.recipient_id]);
      if (d.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This dispute was already resolved');
      await q.query('UPDATE disputes SET status=$1,resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$4', [dto.decision, actor, dto.note, id]);
      await q.query('INSERT INTO moderation_actions(id,moderator_id,action,dispute_id,note) VALUES($1,$2,$3,$4,$5)', [uuid(), actor, dto.decision === 'RESOLVED' ? 'DISPUTE_RESOLVED' : 'DISPUTE_DISMISSED', id, dto.note]);
      for (const user of [t!.initiator_id, t!.recipient_id]) await this.notify(q, user, 'DISPUTE_CLOSED', `A moderator closed a dispute on your trade: ${dto.note}`, t!.id, id);
      return { id, status: dto.decision, tradeStatus: t!.status };
    });
  }

  // ---- Sanctions and appeals (0.6, ADR-006) ----
  // The moderator picks the sanction. For a broken agreement (ADR-019) the ladder sets it, after a moderator confirms the case:
  // no sanction exists without a person who issued it. Sanctions are private
  // moderation records: never shown on public profiles and never turned into reputation.

  // ---- Broken agreements (ADR-019) ----

  /** Confirmed breaches that still count: this account's, plus those of a deleted account with the same Steam identity. */
  private async confirmedBreaches(q: SQL, userId: string) {
    const [n] = await q.query<{ n: number }>("SELECT count(*)::int AS n FROM sanctions WHERE user_id=$1 AND trade_id IS NOT NULL AND issued_by IS NOT NULL AND revoked_at IS NULL AND created_at>now()-interval '90 days'", [userId]);
    const [who] = await q.query<{ steam_id: string | null }>('SELECT steam_id FROM users WHERE id=$1', [userId]);
    const [before] = who?.steam_id && this.identityHash ? await q.query<{ n: number }>("SELECT count(*)::int AS n FROM penalty_records WHERE identity_hash=$1 AND created_at>now()-interval '90 days'", [this.identityHash(who.steam_id)]) : [];
    return (n?.n ?? 0) + (before?.n ?? 0);
  }
  private nextPenaltyDays = (breaches: number) => PENALTY_DAYS[Math.min(breaches, PENALTY_DAYS.length - 1)]!;

  /** The trader's own cases: what is being looked at, what they said and how it ended. */
  async myAgreementCases(actor: string) {
    const rows = await this.db.query('SELECT id,trade_id,reason,status,statement,created_at,resolved_at,resolution_note FROM agreement_cases WHERE user_id=$1 ORDER BY created_at DESC,id LIMIT 50', [actor]);
    return rows.map(r => ({ ...r, created_at: iso(r.created_at), resolved_at: iso(r.resolved_at) }));
  }
  /** What happened, in the trader's words. It can be corrected while the case is open. */
  async explainAgreementCase(actor: string, id: string, statement: string) {
    return this.db.transaction(async q => {
      const [c] = await q.query<{ status: string }>('SELECT status FROM agreement_cases WHERE id=$1 AND user_id=$2 FOR UPDATE', [id, actor]);
      if (!c) fail(404, 'NOT_FOUND', 'Case not found');
      if (c.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This case was already closed');
      await q.query('UPDATE agreement_cases SET statement=$2,statement_at=now() WHERE id=$1', [id, statement]);
      return { id, status: 'OPEN', statement };
    });
  }

  async agreementCases(actor: string) {
    const reserve = await this.reserveOnly(this.db, actor);
    const rows = await this.db.query<Row & { user_id: string; initiator_id: string; recipient_id: string }>(
      `SELECT c.id,c.trade_id,c.reason,c.statement,c.created_at,c.user_id,u.display_name AS user_name,t.initiator_id,t.recipient_id,o.display_name AS other_name,
              (c.statement IS NOT NULL OR c.created_at<=now()-make_interval(hours=>$1::int)) AS explained,c.created_at+make_interval(hours=>$1::int) AS explain_until
         FROM agreement_cases c JOIN users u ON u.id=c.user_id JOIN trades t ON t.id=c.trade_id
         JOIN users o ON o.id=CASE WHEN t.initiator_id=c.user_id THEN t.recipient_id ELSE t.initiator_id END
        WHERE c.status='OPEN' AND ($2::text IS NULL OR ($2 NOT IN (t.initiator_id,t.recipient_id) AND needs_reserve(ARRAY[t.initiator_id,t.recipient_id])))
        ORDER BY c.created_at,c.id LIMIT 100`, [EXPLAIN_HOURS, reserve]);
    const out = [];
    for (const { initiator_id, recipient_id, ...r } of rows) {
      const breaches = await this.confirmedBreaches(this.db, r.user_id);
      out.push({ ...r, created_at: iso(r.created_at), explain_until: iso(r.explain_until), confirmed_breaches: breaches, penalty_days: this.nextPenaltyDays(breaches), canResolve: initiator_id !== actor && recipient_id !== actor });
    }
    return out;
  }

  /** The facts of one case: what was agreed, each step, what the browsers saw on Steam, and the chat. Never for someone in the trade. */
  async agreementCase(actor: string, id: string) {
    await staffRole(this.db, actor);
    const [c] = await this.db.query<Row & { trade_id: string; user_id: string }>('SELECT id,trade_id,user_id,reason,statement,statement_at,status,created_at,resolved_at,resolution_note FROM agreement_cases WHERE id=$1', [id]);
    if (!c) fail(404, 'NOT_FOUND', 'Case not found');
    const [t] = await this.db.query<TradeRow>('SELECT t.id,t.initiator_id,t.recipient_id,iu.display_name AS initiator_name,ru.display_name AS recipient_name,t.status,COALESCE(t.steam_sender_id,t.initiator_id) AS sender_id,t.steam_offer_id,COALESCE(t.accepted_revision,t.current_revision) AS revision FROM trades t JOIN users iu ON iu.id=t.initiator_id JOIN users ru ON ru.id=t.recipient_id WHERE t.id=$1', [c.trade_id]);
    await assertCanDecide(this.db, actor, [t!.initiator_id, t!.recipient_id]);
    const [items, events, sightings, messages] = await Promise.all([
      this.db.query('SELECT asset_id,snapshot_owner_id,snapshot_title,snapshot_price_minor FROM revision_assets WHERE trade_id=$1 AND revision=$2 ORDER BY side,asset_id', [c.trade_id, t!.revision]),
      this.db.query('SELECT id,actor_id,kind,created_at FROM trade_events WHERE trade_id=$1 ORDER BY created_at,id LIMIT 200', [c.trade_id]),
      this.db.query('SELECT observer_id,steam_offer_id,state,seen_at FROM steam_offer_observations WHERE trade_id=$1 ORDER BY seen_at LIMIT 50', [c.trade_id]),
      this.db.query('SELECT id,sender_id,body,moderation_status,created_at FROM messages WHERE trade_id=$1 ORDER BY created_at,id LIMIT 200', [c.trade_id]),
    ]);
    return { case: c, trade: t, items, events, sightings, messages };
  }

  /**
   * CONFIRMED: the ladder says what it costs and the note tells the trader why. DISMISSED: nothing happens to anybody.
   * Confirming waits until the trader explained or had a day to do it.
   */
  async resolveAgreementCase(actor: string, id: string, dto: ResolveAgreementCaseDto) {
    return this.db.transaction(async q => {
      await staffRole(q, actor);
      const [c] = await q.query<{ user_id: string; trade_id: string; status: string; explained: boolean }>('SELECT user_id,trade_id,status,(statement IS NOT NULL OR created_at<=now()-make_interval(hours=>$2::int)) AS explained FROM agreement_cases WHERE id=$1 FOR UPDATE', [id, EXPLAIN_HOURS]);
      if (!c) fail(404, 'NOT_FOUND', 'Case not found');
      const [t] = await q.query<TradeRow>('SELECT id,initiator_id,recipient_id,status FROM trades WHERE id=$1', [c.trade_id]);
      await assertCanDecide(q, actor, [t!.initiator_id, t!.recipient_id]);
      if (c.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This case was already closed');
      if (dto.decision === 'DISMISSED') {
        await q.query("UPDATE agreement_cases SET status='DISMISSED',resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$1", [id, actor, dto.note]);
        await q.query("INSERT INTO moderation_actions(id,moderator_id,action,agreement_case_id,note) VALUES($1,$2,'AGREEMENT_CASE_DISMISSED',$3,$4)", [uuid(), actor, id, dto.note]);
        await this.notify(q, c.user_id, 'AGREEMENT_CASE_CLOSED', 'A moderator reviewed your trade and closed the case. Nothing changes in your account.', null);
        return { id, status: dto.decision, sanctionId: null, days: null };
      }
      if (!c.explained) fail(409, 'EXPLANATION_PENDING', `The trader has ${EXPLAIN_HOURS} hours to explain what happened. You can already dismiss the case.`);
      // One row lock per trader: two cases decided at once cannot both be "the first".
      await q.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [c.user_id]);
      const days = this.nextPenaltyDays(await this.confirmedBreaches(q, c.user_id)), sanction = uuid();
      const [row] = await q.query<{ ends_at: string | null }>(
        'INSERT INTO sanctions(id,user_id,kind,trade_id,note,issued_by,ends_at) VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $7::int=0 THEN NULL ELSE now()+make_interval(days=>$7::int) END) RETURNING ends_at',
        [sanction, c.user_id, days ? 'RESTRICTED' : 'WARNING', c.trade_id, dto.note, actor, days]);
      await q.query("UPDATE agreement_cases SET status='CONFIRMED',resolved_at=now(),resolved_by=$2,resolution_note=$3,sanction_id=$4 WHERE id=$1", [id, actor, dto.note, sanction]);
      await q.query("INSERT INTO moderation_actions(id,moderator_id,action,agreement_case_id,sanction_id,note) VALUES($1,$2,'AGREEMENT_CASE_CONFIRMED',$3,$4,$5)", [uuid(), actor, id, sanction, dto.note]);
      await this.notify(q, c.user_id, 'SANCTION_ISSUED', days ? `Your account cannot trade until ${new Date(String(row!.ends_at)).toUTCString()}: ${dto.note} You can still decline or withdraw offers, and appeal.`
        : `A moderator issued you a warning: ${dto.note} You can appeal from your account notice.`, null, null, sanction);
      return { id, status: dto.decision, sanctionId: sanction, days };
    });
  }

  async issueSanction(actor: string, dto: SanctionDto) {
    return this.db.transaction(async q => {
      // A reserve sanctions only from a case of theirs, never out of the blue.
      if ((await staffRole(q, actor)) === 'reserve' && !dto.reportId && !dto.disputeId) fail(403, 'MODERATOR_REQUIRED', 'Moderator permission required');
      if (dto.userId === actor) fail(403, 'CONFLICT_OF_INTEREST', 'You cannot sanction yourself');
      // Row lock serializes sanctions on one user, so two moderators cannot both pass the 'already restricted' check.
      if (!(await q.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [dto.userId])).length) fail(404, 'NOT_FOUND', 'Trader not found');
      let linkedReport: { target_kind: string; target_id: string; status: string } | undefined;
      if (dto.reportId) {
        const [r] = await q.query<{ subject_user_id: string; reporter_id: string; target_kind: string; target_id: string; status: string }>('SELECT subject_user_id,reporter_id,target_kind,target_id,status FROM reports WHERE id=$1 FOR UPDATE', [dto.reportId]);
        if (!r) fail(404, 'NOT_FOUND', 'Report not found');
        if (r.subject_user_id !== dto.userId) fail(422, 'CASE_MISMATCH', 'That report is about another trader');
        await assertCanDecide(q, actor, [r.reporter_id, r.subject_user_id], 'Another moderator must act on a report you filed');
        linkedReport = r;
      }
      if (dto.disputeId) {
        const [d] = await q.query<{ initiator_id: string; recipient_id: string }>('SELECT t.initiator_id,t.recipient_id FROM disputes d JOIN trades t ON t.id=d.trade_id WHERE d.id=$1', [dto.disputeId]);
        if (!d) fail(404, 'NOT_FOUND', 'Dispute not found');
        if (![d.initiator_id, d.recipient_id].includes(dto.userId)) fail(422, 'CASE_MISMATCH', 'That trader is not part of the dispute');
        await assertCanDecide(q, actor, [d.initiator_id, d.recipient_id], 'Another moderator must act on a dispute that involves you');
      }
      let listingTitle: string | null = null;
      if (dto.kind === 'LISTING_REMOVED') {
        const [l] = await q.query<{ asset_id: string; title: string }>("SELECT l.asset_id,i.title FROM listings l JOIN inventory_items i ON i.id=l.asset_id WHERE l.id=$1 AND l.owner_id=$2 AND l.status='active' FOR UPDATE OF l", [dto.listingId, dto.userId]);
        if (!l) fail(404, 'NOT_FOUND', 'Active listing not found for this trader');
        await q.query("UPDATE listings SET status='closed' WHERE id=$1", [dto.listingId]);
        await q.query('UPDATE inventory_items SET listed=false WHERE id=$1 AND owner_id=$2', [l.asset_id, dto.userId]);
        listingTitle = l.title;
      }
      if (dto.kind === 'RESTRICTED' && (await activeRestriction(q, dto.userId))) fail(409, 'ALREADY_RESTRICTED', 'This trader already has an active restriction. Revoke it first to change it.');
      const id = uuid();
      const [row] = await q.query<{ id: string; ends_at: string | null; created_at: string }>(
        `INSERT INTO sanctions(id,user_id,kind,listing_id,report_id,dispute_id,note,issued_by,ends_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $9::int IS NULL THEN NULL ELSE now()+make_interval(days=>$9::int) END)
         RETURNING id,kind,user_id,ends_at,created_at`,
        [id, dto.userId, dto.kind, dto.listingId ?? null, dto.reportId ?? null, dto.disputeId ?? null, dto.note, actor, dto.days ?? null]);
      await q.query("INSERT INTO moderation_actions(id,moderator_id,action,sanction_id,report_id,dispute_id,note) VALUES($1,$2,'SANCTION_ISSUED',$3,$4,$5,$6)", [uuid(), actor, id, dto.reportId ?? null, dto.disputeId ?? null, dto.note]);
      const until = row!.ends_at ? new Date(String(row!.ends_at)).toUTCString() : '';
      const message = dto.kind === 'WARNING' ? `A moderator issued you a warning: ${dto.note} You can appeal from your account notice.`
        : dto.kind === 'LISTING_REMOVED' ? `A moderator removed your listing for ${listingTitle}: ${dto.note} You can appeal.`
        : `Your account cannot trade until ${until}: ${dto.note} You can still decline or withdraw offers, and appeal.`;
      await this.notify(q, dto.userId, 'SANCTION_ISSUED', message, null, null, id);
      // A sanction issued from an open report is the action taken on it: close it and its duplicates.
      const closedReports = linkedReport?.status === 'OPEN' ? (await this.closeReports(q, actor, linkedReport.target_kind, linkedReport.target_id, 'ACTIONED', dto.note)).length : 0;
      return { closedReports, ...row, ends_at: iso(row!.ends_at), created_at: iso(row!.created_at) };
    });
  }

  async revokeSanction(actor: string, id: string, note: string) {
    return this.db.transaction(async q => {
      await staffRole(q, actor);
      const [s] = await q.query<{ user_id: string; revoked_at: string | null }>('SELECT user_id,revoked_at FROM sanctions WHERE id=$1 FOR UPDATE', [id]);
      if (!s) fail(404, 'NOT_FOUND', 'Sanction not found');
      await assertCanDecide(q, actor, await this.sanctionParties(q, id), 'Another moderator must review a sanction from a case that involves you');
      if (s.revoked_at) fail(409, 'ALREADY_REVOKED', 'This sanction was already revoked');
      if ((await q.query("SELECT 1 FROM appeals WHERE sanction_id=$1 AND status='OPEN'", [id])).length) fail(409, 'APPEAL_PENDING', 'Resolve the open appeal instead');
      await q.query('UPDATE sanctions SET revoked_at=now(),revoked_by=$1,revoke_note=$2 WHERE id=$3', [actor, note, id]);
      await q.query("INSERT INTO moderation_actions(id,moderator_id,action,sanction_id,note) VALUES($1,$2,'SANCTION_REVOKED',$3,$4)", [uuid(), actor, id, note]);
      await this.notify(q, s.user_id, 'SANCTION_REVOKED', `A moderator lifted a sanction on your account: ${note}`, null, null, id);
      return { id, revoked: true };
    });
  }

  /** The sanctioned user's own view: why, until when, and the appeal state. */
  async mySanctions(actor: string) {
    const rows = await this.db.query(
      `SELECT s.id,s.kind,s.note,s.created_at,s.ends_at,s.revoked_at,s.revoke_note,i.title AS listing_title,
              (s.revoked_at IS NULL AND (s.kind<>'RESTRICTED' OR s.ends_at>now())) AS active,
              a.status AS appeal_status,a.resolution_note AS appeal_resolution
         FROM sanctions s LEFT JOIN listings l ON l.id=s.listing_id LEFT JOIN inventory_items i ON i.id=l.asset_id
         LEFT JOIN appeals a ON a.sanction_id=s.id
        WHERE s.user_id=$1 ORDER BY s.created_at DESC,s.id LIMIT 50`, [actor]);
    return rows.map(r => ({ ...r, created_at: iso(r.created_at), ends_at: iso(r.ends_at), revoked_at: iso(r.revoked_at) }));
  }

  async appeal(actor: string, sanctionId: string, note: string) {
    return this.db.transaction(async q => {
      const [s] = await q.query<{ revoked_at: string | null }>('SELECT revoked_at FROM sanctions WHERE id=$1 AND user_id=$2 FOR UPDATE', [sanctionId, actor]);
      if (!s) fail(404, 'NOT_FOUND', 'Sanction not found');
      if (s.revoked_at) fail(409, 'ALREADY_REVOKED', 'This sanction was already lifted');
      if ((await q.query('SELECT 1 FROM appeals WHERE sanction_id=$1', [sanctionId])).length) fail(409, 'APPEAL_EXISTS', 'You already appealed this sanction');
      const [row] = await q.query('INSERT INTO appeals(id,sanction_id,user_id,note) VALUES($1,$2,$3,$4) RETURNING id,sanction_id,status,created_at', [uuid(), sanctionId, actor, note]);
      await callReserve(q, await this.sanctionParties(q, sanctionId));
      return row;
    });
  }

  /** Everybody in the case behind a sanction: nobody among them decides about it (sanction_parties, migration 034). */
  private async sanctionParties(q: SQL, id: string) {
    const [s] = await q.query<{ parties: string[] | null }>('SELECT sanction_parties($1) AS parties', [id]);
    return s?.parties ?? [];
  }
  /** A moderator other than whoever issued the sanction, and outside the case, who could decide the appeal. The database checks it too. */
  private async otherModerator(q: SQL, issuer: string, parties: string[]) {
    return (await q.query("SELECT 1 FROM staff_roles WHERE role='moderator' AND user_id<>$1 AND user_id<>ALL($2::text[]) LIMIT 1", [issuer, parties])).length > 0;
  }

  async sanctionsOverview(actor: string) {
    const reserve = await this.reserveOnly(this.db, actor);
    const mine = '($1::text IS NULL OR ($1<>ALL(sanction_parties(s.id)) AND needs_reserve(sanction_parties(s.id))))';
    const appeals = await this.db.query<Row & { issued_by: string; parties: string[] }>(
      `SELECT a.id,a.note,a.created_at,a.user_id,u.display_name AS user_name,s.id AS sanction_id,s.kind,s.note AS sanction_note,s.ends_at,s.issued_by,COALESCE(iu.display_name,'SkinTandem (automatic)') AS issued_by_name,sanction_parties(s.id) AS parties
         FROM appeals a JOIN sanctions s ON s.id=a.sanction_id JOIN users u ON u.id=a.user_id LEFT JOIN users iu ON iu.id=s.issued_by
        WHERE a.status='OPEN' AND ${mine} ORDER BY a.created_at,a.id LIMIT 100`, [reserve]);
    const sanctions = await this.db.query<Row & { parties: string[] }>(
      `SELECT s.id,s.user_id,u.display_name AS user_name,s.kind,s.note,s.created_at,s.ends_at,s.issued_by,COALESCE(iu.display_name,'SkinTandem (automatic)') AS issued_by_name,
              EXISTS(SELECT 1 FROM appeals a WHERE a.sanction_id=s.id AND a.status='OPEN') AS appeal_open,sanction_parties(s.id) AS parties
         FROM sanctions s JOIN users u ON u.id=s.user_id LEFT JOIN users iu ON iu.id=s.issued_by
        WHERE s.revoked_at IS NULL AND (s.kind<>'RESTRICTED' OR s.ends_at>now()) AND ${mine} ORDER BY s.created_at DESC,s.id LIMIT 100`, [reserve]);
    // S26-K: with nobody else to do it, whoever issued the sanction looks at the appeal again (`onlyModerator`).
    const own = await Promise.all(appeals.map(async a => a.issued_by === actor && !(await this.otherModerator(this.db, actor, a.parties))));
    return {
      appeals: appeals.map(({ parties, ...a }, i) => ({ ...a, created_at: iso(a.created_at), ends_at: iso(a.ends_at), onlyModerator: own[i], canResolve: !parties.includes(actor) && (a.issued_by !== actor || own[i]) })),
      sanctions: sanctions.map(({ parties, ...s }) => ({ ...s, created_at: iso(s.created_at), ends_at: iso(s.ends_at), canRevoke: !parties.includes(actor) && !s.appeal_open })),
    };
  }

  async resolveAppeal(actor: string, id: string, dto: ResolveAppealDto) {
    return this.db.transaction(async q => {
      await staffRole(q, actor);
      const [a] = await q.query<{ sanction_id: string; user_id: string; status: string }>('SELECT sanction_id,user_id,status FROM appeals WHERE id=$1 FOR UPDATE', [id]);
      if (!a) fail(404, 'NOT_FOUND', 'Appeal not found');
      const [s] = await q.query<{ issued_by: string; revoked_at: string | null }>('SELECT issued_by,revoked_at FROM sanctions WHERE id=$1 FOR UPDATE', [a.sanction_id]);
      const parties = await this.sanctionParties(q, a.sanction_id);
      await assertCanDecide(q, actor, parties, 'You cannot decide an appeal about a case that involves you');
      if (s!.issued_by === actor && await this.otherModerator(q, actor, parties)) fail(403, 'SECOND_MODERATOR_REQUIRED', 'A moderator other than the one who issued the sanction must decide the appeal');
      if (a.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This appeal was already decided');
      await q.query('UPDATE appeals SET status=$1,resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$4', [dto.decision, actor, dto.note, id]);
      if (dto.decision === 'REVOKED' && !s!.revoked_at) await q.query('UPDATE sanctions SET revoked_at=now(),revoked_by=$1,revoke_note=$2 WHERE id=$3', [actor, dto.note, a.sanction_id]);
      await q.query('INSERT INTO moderation_actions(id,moderator_id,action,sanction_id,appeal_id,note) VALUES($1,$2,$3,$4,$5,$6)', [uuid(), actor, dto.decision === 'REVOKED' ? 'APPEAL_REVOKED' : 'APPEAL_UPHELD', a.sanction_id, id, dto.note]);
      await this.notify(q, a.user_id, 'APPEAL_DECIDED', dto.decision === 'REVOKED' ? `Your appeal was accepted and the sanction was lifted: ${dto.note}` : `Your appeal was reviewed and the sanction stays: ${dto.note}`, null, null, a.sanction_id);
      return { id, status: dto.decision };
    });
  }
}
