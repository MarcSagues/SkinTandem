import type { SQL } from './db.ts';
import { fail } from './errors.ts';

// One definition of "restricted right now", shared by the market query and every trading write.
// Uses the database clock so expiry needs no scheduler. `column` is always a constant from our code.
export const RESTRICTED_NOW = (column: string) =>
  `EXISTS(SELECT 1 FROM sanctions rs WHERE rs.user_id=${column} AND rs.kind='RESTRICTED' AND rs.revoked_at IS NULL AND rs.ends_at>now())`;

export async function activeRestriction(q: SQL, userId: string) {
  const [row] = await q.query<{ id: string; ends_at: string; note: string }>(
    "SELECT id,ends_at,note FROM sanctions WHERE user_id=$1 AND kind='RESTRICTED' AND revoked_at IS NULL AND ends_at>now() ORDER BY ends_at DESC LIMIT 1", [userId]);
  return row;
}

/**
 * Blocks new trading activity: offers, revisions, acceptances, listings, requests and chat.
 * Declining, withdrawing, hiding listings, reporting and appealing stay available.
 * The counterparty only learns that the other trader cannot trade right now, not why.
 */
export async function assertCanTrade(q: SQL, actor: string, counterparty?: string) {
  const own = await activeRestriction(q, actor);
  if (own) fail(403, 'ACCOUNT_RESTRICTED', `Your account is restricted until ${new Date(own.ends_at).toISOString()}. You can still decline or withdraw offers and appeal.`);
  if (counterparty && (await activeRestriction(q, counterparty))) fail(409, 'COUNTERPARTY_RESTRICTED', 'This trader cannot trade right now');
}
