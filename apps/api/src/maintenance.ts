import type { Database } from './db.ts';
import type { LogFn } from './observability.ts';

// S23-E: retention. Data that no longer serves the user is deleted, not kept for ever.
export const RETENTION = { sessionDays: 7, readNotificationDays: 90, notificationDays: 365, penaltyDays: 90, activityDays: 60, closedCaseDays: 90, undecidedCaseDays: 30, requestAlertDays: 7, refusedBadgeDays: 14 } as const;

/**
 * S26-K (ADR-019): reports, disputes, broken agreements, sanctions and appeals are deleted 90 days after they end, with their notices
 * and their lines in the moderators' log. They point at each other, so one goes only when everything that needs it is over:
 *  - a sanction ends when it is lifted or runs out (a warning, the day it is given), and its appeal, if any, has been decided;
 *  - a report, dispute or broken agreement ends when it is decided, and waits for the sanction that came out of it.
 * A message of a deleted account kept for one of those reports loses its text then.
 */
export async function purgeClosedCases(db: Database, days: number = RETENTION.closedCaseDays) {
  return db.transaction(async q => {
    // Only this transaction may delete from the moderators' log (migration 034).
    await q.query("SELECT set_config('skintandem.retention','on',true)");
    const ids = async (sql: string, params: unknown[] = [days]) => (await q.query<{ id: string }>(sql, params)).map(r => r.id);
    const sanctions = await ids(`SELECT s.id FROM sanctions s WHERE COALESCE(s.revoked_at,s.ends_at,s.created_at)<now()-make_interval(days=>$1::int)
      AND NOT EXISTS(SELECT 1 FROM appeals a WHERE a.sanction_id=s.id AND (a.resolved_at IS NULL OR a.resolved_at>=now()-make_interval(days=>$1::int))) FOR UPDATE`);
    const over = (table: string, link: string) => ids(`SELECT c.id FROM ${table} c WHERE c.resolved_at<now()-make_interval(days=>$1::int) AND ${link} FOR UPDATE`, [days, sanctions]);
    const cases = await over('agreement_cases', '(c.sanction_id IS NULL OR c.sanction_id=ANY($2::text[]))');
    const reports = await over('reports', 'NOT EXISTS(SELECT 1 FROM sanctions s WHERE s.report_id=c.id AND NOT s.id=ANY($2::text[]))');
    const disputes = await over('disputes', 'NOT EXISTS(SELECT 1 FROM sanctions s WHERE s.dispute_id=c.id AND NOT s.id=ANY($2::text[]))');
    // A sanction stays while the case that points at it does.
    const kept = new Set(await ids('SELECT sanction_id AS id FROM agreement_cases WHERE sanction_id=ANY($1::text[]) AND NOT id=ANY($2::text[])', [sanctions, cases]));
    const gone = sanctions.filter(id => !kept.has(id));
    if (!gone.length && !cases.length && !reports.length && !disputes.length) return 0;
    await q.query('DELETE FROM notifications WHERE sanction_id=ANY($1::text[]) OR dispute_id=ANY($2::text[])', [gone, disputes]);
    await q.query('DELETE FROM moderation_actions WHERE sanction_id=ANY($1::text[]) OR dispute_id=ANY($2::text[]) OR report_id=ANY($3::text[]) OR agreement_case_id=ANY($4::text[])', [gone, disputes, reports, cases]);
    await q.query('DELETE FROM appeals WHERE sanction_id=ANY($1::text[])', [gone]);
    await q.query('DELETE FROM agreement_cases WHERE id=ANY($1::text[])', [cases]);
    await q.query('DELETE FROM sanctions WHERE id=ANY($1::text[])', [gone]);
    await q.query('DELETE FROM disputes WHERE id=ANY($1::text[])', [disputes]);
    await q.query('DELETE FROM reports WHERE id=ANY($1::text[])', [reports]);
    if (reports.length) await q.query(`UPDATE messages m SET body='[deleted]' FROM users u WHERE u.id=m.sender_id AND u.deleted_at IS NOT NULL AND m.body<>'[deleted]'
      AND NOT EXISTS(SELECT 1 FROM reports r WHERE r.target_kind='MESSAGE' AND r.target_id=m.id)`);
    return gone.length + cases.length + reports.length + disputes.length;
  });
}

/** One pass. Safe to run at any time and from several processes (plain deletes by age). */
export async function runMaintenance(db: Database) {
  const count = async (sql: string, days: number) => (await db.query(sql + ' RETURNING 1', [days])).length;
  return {
    sessions: await count("DELETE FROM app_sessions WHERE expires_at<now()-make_interval(days=>$1::int)", RETENTION.sessionDays),
    extensionTokens: await count("DELETE FROM extension_tokens WHERE expires_at<now()-make_interval(days=>$1::int)", RETENTION.sessionDays),
    readNotifications: await count("DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at<now()-make_interval(days=>$1::int)", RETENTION.readNotificationDays),
    oldNotifications: await count("DELETE FROM notifications WHERE created_at<now()-make_interval(days=>$1::int)", RETENTION.notificationDays),
    requestAlerts: await count("DELETE FROM request_alerts WHERE created_at<now()-make_interval(days=>$1::int)", RETENTION.requestAlertDays),
    refusedBadges: await count("DELETE FROM rep_badges WHERE status='DECLINED' AND decided_at<now()-make_interval(days=>$1::int)", RETENTION.refusedBadgeDays),
    userDays: await count("DELETE FROM user_days WHERE day<current_date-$1::int", RETENTION.activityDays),
    // Nobody decided in a month: it closes and nothing happens to the trader.
    undecidedCases: await count("UPDATE agreement_cases SET status='EXPIRED',resolved_at=now() WHERE status='OPEN' AND created_at<now()-make_interval(days=>$1::int)", RETENTION.undecidedCaseDays),
    closedCases: await purgeClosedCases(db),
    penaltyRecords: await count("DELETE FROM penalty_records WHERE created_at<now()-make_interval(days=>$1::int)", RETENTION.penaltyDays),
  };
}

/** Hourly. A failure is logged by name only and never stops the API. */
export function startMaintenance(db: Database, log?: LogFn, everyMs = 3_600_000): () => void {
  let running = false;
  const pass = async () => {
    if (running) return;
    running = true;
    try { log?.({ level: 'info', msg: 'maintenance', ...await runMaintenance(db) }); }
    catch (e) { log?.({ level: 'warn', msg: 'maintenance_failed', error: e instanceof Error ? e.name : typeof e }); }
    finally { running = false; }
  };
  const first = setTimeout(() => void pass(), 30_000), timer = setInterval(() => void pass(), everyMs);
  first.unref(); timer.unref();
  return () => { clearTimeout(first); clearInterval(timer); };
}
