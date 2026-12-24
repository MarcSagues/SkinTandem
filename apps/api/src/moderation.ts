import { randomUUID } from 'node:crypto';
import type { Database, SQL, Row } from './db.ts';
import { fail } from './errors.ts';
import type { ReportDto, DisputeDto, ResolveReportDto, ResolveDisputeDto, SanctionDto, ResolveAppealDto } from '../../../packages/contracts/src/index.ts';
import { activeRestriction } from './restrictions.ts';

// Reports and disputes are user claims for human review. Nothing here changes a trade's status,
// Steam verification, reservations or any public metric, and nothing is presented as Steam evidence.
// The reported user is not told who reported them.

const uuid = () => randomUUID();
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
/** States after both players accepted the same revision: only then is there an exchange to dispute. */
export const DISPUTABLE_STATUSES = ['AGREED', 'PENDING_ON_STEAM', 'TRADE_PROTECTION', 'FINAL', 'REVERSED', 'MISMATCH', 'CLOSED_UNVERIFIED'] as const;
const clip = (text: string, max = 1000) => (text.length <= max ? text : text.slice(0, max - 1) + '…');

type TradeRow = Row & { id: string; initiator_id: string; recipient_id: string; status: string };

export class ModerationService {
  constructor(readonly db: Database) {}

  async isModerator(actor: string, q: SQL = this.db) {
    return (await q.query("SELECT 1 FROM staff_roles WHERE user_id=$1 AND role='moderator'", [actor])).length > 0;
  }
  private async requireModerator(q: SQL, actor: string) {
    if (!(await this.isModerator(actor, q))) fail(403, 'MODERATOR_REQUIRED', 'Moderator permission required');
  }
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
      return row;
    });
  }

  async tradeDisputes(actor: string, tradeId: string) {
    await this.participantTrade(this.db, tradeId, actor);
    return this.db.query('SELECT id,opened_by,reason,note,status,created_at,resolved_at,resolution_note FROM disputes WHERE trade_id=$1 ORDER BY created_at,id', [tradeId]);
  }

  // ---- Moderators ----

  async queue(actor: string) {
    await this.requireModerator(this.db, actor);
    const reports = await this.db.query(
      `SELECT r.id,r.target_kind,r.target_id,r.reason,r.note,r.created_at,r.trade_id,
              r.reporter_id,ru.display_name AS reporter_name,r.subject_user_id,su.display_name AS subject_name,
              m.body AS message_body,m.moderation_status AS message_status,i.title AS listing_title,
              (SELECT count(*)::int FROM reports o WHERE o.target_kind=r.target_kind AND o.target_id=r.target_id AND o.status='OPEN') AS open_reports_on_target
         FROM reports r JOIN users ru ON ru.id=r.reporter_id JOIN users su ON su.id=r.subject_user_id
         LEFT JOIN messages m ON m.id=r.message_id
         LEFT JOIN listings l ON r.target_kind='LISTING' AND l.id=r.target_id LEFT JOIN inventory_items i ON i.id=l.asset_id
        WHERE r.status='OPEN' ORDER BY r.created_at,r.id LIMIT 100`);
    const disputes = await this.db.query(
      `SELECT d.id,d.trade_id,d.reason,d.note,d.created_at,d.opened_by,ou.display_name AS opened_by_name,
              t.status AS trade_status,t.steam_verification,t.initiator_id,t.recipient_id,iu.display_name AS initiator_name,ru.display_name AS recipient_name
         FROM disputes d JOIN users ou ON ou.id=d.opened_by JOIN trades t ON t.id=d.trade_id JOIN users iu ON iu.id=t.initiator_id JOIN users ru ON ru.id=t.recipient_id
        WHERE d.status='OPEN' ORDER BY d.created_at,d.id LIMIT 100`);
    return {
      reports: reports.map(r => ({ ...r, created_at: iso(r.created_at), canResolve: r.reporter_id !== actor && r.subject_user_id !== actor })),
      disputes: disputes.map(d => ({ ...d, created_at: iso(d.created_at), canResolve: d.initiator_id !== actor && d.recipient_id !== actor })),
    };
  }

  /** Full context for one dispute. Private chat is readable by moderators only through an existing dispute. */
  async disputeCase(actor: string, id: string) {
    await this.requireModerator(this.db, actor);
    const [d] = await this.db.query('SELECT * FROM disputes WHERE id=$1', [id]);
    if (!d) fail(404, 'NOT_FOUND', 'Dispute not found');
    const [t] = await this.db.query('SELECT t.id,t.initiator_id,t.recipient_id,iu.display_name AS initiator_name,ru.display_name AS recipient_name,t.status,t.current_revision,t.accepted_revision,t.steam_offer_id,t.steam_verification,t.steam_outcome,t.protected_until,t.updated_at FROM trades t JOIN users iu ON iu.id=t.initiator_id JOIN users ru ON ru.id=t.recipient_id WHERE t.id=$1', [d.trade_id]);
    const items = await this.db.query('SELECT asset_id,side,snapshot_owner_id,snapshot_title,snapshot_price_minor FROM revision_assets WHERE trade_id=$1 AND revision=$2 ORDER BY side,asset_id', [d.trade_id, t!.accepted_revision ?? t!.current_revision]);
    const messages = await this.db.query('SELECT id,sender_id,body,moderation_status,created_at FROM messages WHERE trade_id=$1 ORDER BY created_at,id LIMIT 200', [d.trade_id]);
    const actions = await this.db.query('SELECT action,moderator_id,note,created_at FROM moderation_actions WHERE dispute_id=$1 ORDER BY created_at,id', [id]);
    return { dispute: d, trade: t, items, messages, actions, canResolve: t!.initiator_id !== actor && t!.recipient_id !== actor };
  }

  async resolveReport(actor: string, id: string, dto: ResolveReportDto) {
    return this.db.transaction(async q => {
      await this.requireModerator(q, actor);
      const [r] = await q.query<Row & { reporter_id: string; subject_user_id: string; status: string; target_kind: string; target_id: string; message_id: string | null }>('SELECT * FROM reports WHERE id=$1 FOR UPDATE', [id]);
      if (!r) fail(404, 'NOT_FOUND', 'Report not found');
      if (r.reporter_id === actor || r.subject_user_id === actor) fail(403, 'CONFLICT_OF_INTEREST', 'Another moderator must review a case that involves you');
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

  /** Same decision for every open report on one target, except those that involve this moderator. */
  private async closeReports(q: SQL, actor: string, targetKind: string, targetId: string, decision: 'ACTIONED' | 'DISMISSED', note: string) {
    const same = await q.query<{ id: string; reporter_id: string }>(
      "SELECT id,reporter_id FROM reports WHERE target_kind=$1 AND target_id=$2 AND status='OPEN' AND reporter_id<>$3 AND subject_user_id<>$3 ORDER BY created_at,id FOR UPDATE", [targetKind, targetId, actor]);
    for (const rep of same) {
      await q.query('UPDATE reports SET status=$1,resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$4', [decision, actor, note, rep.id]);
      await q.query('INSERT INTO moderation_actions(id,moderator_id,action,report_id,note) VALUES($1,$2,$3,$4,$5)', [uuid(), actor, decision === 'ACTIONED' ? 'REPORT_ACTIONED' : 'REPORT_DISMISSED', rep.id, note]);
      await this.notify(q, rep.reporter_id, 'REPORT_REVIEWED', decision === 'ACTIONED' ? 'A moderator reviewed your report and took action. Thank you.' : 'A moderator reviewed your report and found no violation.', null);
    }
    return same;
  }

  async resolveDispute(actor: string, id: string, dto: ResolveDisputeDto) {
    return this.db.transaction(async q => {
      await this.requireModerator(q, actor);
      const [d] = await q.query<Row & { trade_id: string; status: string }>('SELECT id,trade_id,status FROM disputes WHERE id=$1 FOR UPDATE', [id]);
      if (!d) fail(404, 'NOT_FOUND', 'Dispute not found');
      const [t] = await q.query<TradeRow>('SELECT id,initiator_id,recipient_id,status FROM trades WHERE id=$1', [d.trade_id]);
      if (t!.initiator_id === actor || t!.recipient_id === actor) fail(403, 'CONFLICT_OF_INTEREST', 'Another moderator must review a case that involves you');
      if (d.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This dispute was already resolved');
      await q.query('UPDATE disputes SET status=$1,resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$4', [dto.decision, actor, dto.note, id]);
      await q.query('INSERT INTO moderation_actions(id,moderator_id,action,dispute_id,note) VALUES($1,$2,$3,$4,$5)', [uuid(), actor, dto.decision === 'RESOLVED' ? 'DISPUTE_RESOLVED' : 'DISPUTE_DISMISSED', id, dto.note]);
      for (const user of [t!.initiator_id, t!.recipient_id]) await this.notify(q, user, 'DISPUTE_CLOSED', `A moderator closed a dispute on your trade: ${dto.note}`, t!.id, id);
      return { id, status: dto.decision, tradeStatus: t!.status };
    });
  }

  // ---- Sanctions and appeals (0.6, ADR-006) ----
  // The moderator picks the sanction. The only automatic ones are for broken agreements (ADR-017, service.ts penalize): they have
  // no issuer and are appealed and lifted here like the rest. Sanctions are private
  // moderation records: never shown on public profiles and never turned into reputation.

  async issueSanction(actor: string, dto: SanctionDto) {
    return this.db.transaction(async q => {
      await this.requireModerator(q, actor);
      if (dto.userId === actor) fail(403, 'CONFLICT_OF_INTEREST', 'You cannot sanction yourself');
      // Row lock serializes sanctions on one user, so two moderators cannot both pass the 'already restricted' check.
      if (!(await q.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [dto.userId])).length) fail(404, 'NOT_FOUND', 'Trader not found');
      let linkedReport: { target_kind: string; target_id: string; status: string } | undefined;
      if (dto.reportId) {
        const [r] = await q.query<{ subject_user_id: string; reporter_id: string; target_kind: string; target_id: string; status: string }>('SELECT subject_user_id,reporter_id,target_kind,target_id,status FROM reports WHERE id=$1 FOR UPDATE', [dto.reportId]);
        if (!r) fail(404, 'NOT_FOUND', 'Report not found');
        if (r.subject_user_id !== dto.userId) fail(422, 'CASE_MISMATCH', 'That report is about another trader');
        if (r.reporter_id === actor) fail(403, 'CONFLICT_OF_INTEREST', 'Another moderator must act on a report you filed');
        linkedReport = r;
      }
      if (dto.disputeId) {
        const [d] = await q.query<{ initiator_id: string; recipient_id: string }>('SELECT t.initiator_id,t.recipient_id FROM disputes d JOIN trades t ON t.id=d.trade_id WHERE d.id=$1', [dto.disputeId]);
        if (!d) fail(404, 'NOT_FOUND', 'Dispute not found');
        if (![d.initiator_id, d.recipient_id].includes(dto.userId)) fail(422, 'CASE_MISMATCH', 'That trader is not part of the dispute');
        if ([d.initiator_id, d.recipient_id].includes(actor)) fail(403, 'CONFLICT_OF_INTEREST', 'Another moderator must act on a dispute that involves you');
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
      await this.requireModerator(q, actor);
      const [s] = await q.query<{ user_id: string; revoked_at: string | null }>('SELECT user_id,revoked_at FROM sanctions WHERE id=$1 FOR UPDATE', [id]);
      if (!s) fail(404, 'NOT_FOUND', 'Sanction not found');
      if (s.user_id === actor) fail(403, 'CONFLICT_OF_INTEREST', 'Another moderator must review a sanction on you');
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
      return row;
    });
  }

  async sanctionsOverview(actor: string) {
    await this.requireModerator(this.db, actor);
    const appeals = await this.db.query(
      `SELECT a.id,a.note,a.created_at,a.user_id,u.display_name AS user_name,s.id AS sanction_id,s.kind,s.note AS sanction_note,s.ends_at,s.issued_by,COALESCE(iu.display_name,'SkinTandem (automatic)') AS issued_by_name
         FROM appeals a JOIN sanctions s ON s.id=a.sanction_id JOIN users u ON u.id=a.user_id LEFT JOIN users iu ON iu.id=s.issued_by
        WHERE a.status='OPEN' ORDER BY a.created_at,a.id LIMIT 100`);
    const sanctions = await this.db.query(
      `SELECT s.id,s.user_id,u.display_name AS user_name,s.kind,s.note,s.created_at,s.ends_at,s.issued_by,COALESCE(iu.display_name,'SkinTandem (automatic)') AS issued_by_name,
              EXISTS(SELECT 1 FROM appeals a WHERE a.sanction_id=s.id AND a.status='OPEN') AS appeal_open
         FROM sanctions s JOIN users u ON u.id=s.user_id LEFT JOIN users iu ON iu.id=s.issued_by
        WHERE s.revoked_at IS NULL AND (s.kind<>'RESTRICTED' OR s.ends_at>now()) ORDER BY s.created_at DESC,s.id LIMIT 100`);
    return {
      appeals: appeals.map(a => ({ ...a, created_at: iso(a.created_at), ends_at: iso(a.ends_at), canResolve: a.issued_by !== actor && a.user_id !== actor })),
      sanctions: sanctions.map(s => ({ ...s, created_at: iso(s.created_at), ends_at: iso(s.ends_at), canRevoke: s.user_id !== actor && !s.appeal_open })),
    };
  }

  async resolveAppeal(actor: string, id: string, dto: ResolveAppealDto) {
    return this.db.transaction(async q => {
      await this.requireModerator(q, actor);
      const [a] = await q.query<{ sanction_id: string; user_id: string; status: string }>('SELECT sanction_id,user_id,status FROM appeals WHERE id=$1 FOR UPDATE', [id]);
      if (!a) fail(404, 'NOT_FOUND', 'Appeal not found');
      const [s] = await q.query<{ issued_by: string; revoked_at: string | null }>('SELECT issued_by,revoked_at FROM sanctions WHERE id=$1 FOR UPDATE', [a.sanction_id]);
      if (a.user_id === actor) fail(403, 'CONFLICT_OF_INTEREST', 'You cannot decide your own appeal');
      if (s!.issued_by === actor) fail(403, 'SECOND_MODERATOR_REQUIRED', 'A moderator other than the one who issued the sanction must decide the appeal');
      if (a.status !== 'OPEN') fail(409, 'ALREADY_RESOLVED', 'This appeal was already decided');
      await q.query('UPDATE appeals SET status=$1,resolved_at=now(),resolved_by=$2,resolution_note=$3 WHERE id=$4', [dto.decision, actor, dto.note, id]);
      if (dto.decision === 'REVOKED' && !s!.revoked_at) await q.query('UPDATE sanctions SET revoked_at=now(),revoked_by=$1,revoke_note=$2 WHERE id=$3', [actor, dto.note, a.sanction_id]);
      await q.query('INSERT INTO moderation_actions(id,moderator_id,action,sanction_id,appeal_id,note) VALUES($1,$2,$3,$4,$5,$6)', [uuid(), actor, dto.decision === 'REVOKED' ? 'APPEAL_REVOKED' : 'APPEAL_UPHELD', a.sanction_id, id, dto.note]);
      await this.notify(q, a.user_id, 'APPEAL_DECIDED', dto.decision === 'REVOKED' ? `Your appeal was accepted and the sanction was lifted: ${dto.note}` : `Your appeal was reviewed and the sanction stays: ${dto.note}`, null, null, a.sanction_id);
      return { id, status: dto.decision };
    });
  }
}
