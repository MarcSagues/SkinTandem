import { randomUUID } from 'node:crypto';
import type { SQL } from './db.ts';
import { fail } from './errors.ts';

/**
 * S26-K (ADR-019, Marc 2026-12-25). `moderator` reviews everything except what involves them. `reserve` only sees and decides the
 * cases every moderator is part of: nothing else is listed, opened or decided for them, and they get no system alerts.
 */
export type StaffRole = 'moderator' | 'reserve';

export async function staffRole(q: SQL, actor: string): Promise<StaffRole> {
  const [s] = await q.query<{ role: StaffRole }>('SELECT role FROM staff_roles WHERE user_id=$1', [actor]);
  if (!s) fail(403, 'MODERATOR_REQUIRED', 'Moderator permission required');
  return s.role;
}

/** Whoever decides is never part of the case. A reserve, besides, only when no moderator is left to do it. */
export async function assertCanDecide(q: SQL, actor: string, parties: string[], message = 'Another moderator must review a case that involves you') {
  const role = await staffRole(q, actor);
  if (parties.includes(actor)) fail(403, 'CONFLICT_OF_INTEREST', message);
  if (role === 'reserve') {
    const [r] = await q.query<{ mine: boolean }>('SELECT needs_reserve($1::text[]) AS mine', [parties]);
    if (!r?.mine) fail(403, 'MODERATOR_REQUIRED', 'Moderator permission required');
  }
}

/** Tells the reserve that a case only they can decide is waiting. Does nothing for any other case. */
export async function callReserve(q: SQL, parties: string[]) {
  const rows = await q.query<{ user_id: string }>("SELECT user_id FROM staff_roles WHERE role='reserve' AND user_id<>ALL($1::text[]) AND needs_reserve($1::text[])", [parties]);
  for (const { user_id } of rows) await q.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES($1,$2,NULL,'MODERATION_CASE',$3)", [randomUUID(), user_id, 'A case only you can review is waiting in Moderation.']);
}
