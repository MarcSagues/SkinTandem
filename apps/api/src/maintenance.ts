import type { Database } from './db.ts';
import type { LogFn } from './observability.ts';

// S23-E: retention. Data that no longer serves the user is deleted, not kept for ever.
export const RETENTION = { sessionDays: 7, readNotificationDays: 90, notificationDays: 365, penaltyDays: 90, activityDays: 60 } as const;

/** One pass. Safe to run at any time and from several processes (plain deletes by age). */
export async function runMaintenance(db: Database) {
  const count = async (sql: string, days: number) => (await db.query(sql + ' RETURNING 1', [days])).length;
  return {
    sessions: await count("DELETE FROM app_sessions WHERE expires_at<now()-make_interval(days=>$1::int)", RETENTION.sessionDays),
    extensionTokens: await count("DELETE FROM extension_tokens WHERE expires_at<now()-make_interval(days=>$1::int)", RETENTION.sessionDays),
    readNotifications: await count("DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at<now()-make_interval(days=>$1::int)", RETENTION.readNotificationDays),
    oldNotifications: await count("DELETE FROM notifications WHERE created_at<now()-make_interval(days=>$1::int)", RETENTION.notificationDays),
    userDays: await count("DELETE FROM user_days WHERE day<current_date-$1::int", RETENTION.activityDays),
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
