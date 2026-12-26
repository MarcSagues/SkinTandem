import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { Database } from './db.ts';
import { Actor, AUTH_SETTINGS, BeforeTerms, type AuthSettings } from './auth.ts';
import { TERMS_VERSION, TermsInput } from '../../../packages/contracts/src/index.ts';
import { SESSION_COOKIE } from './session.ts';
import { fail } from './errors.ts';
import { RateLimit } from './rate-limit.ts';
import { activeRestriction } from './restrictions.ts';

export const ACCOUNT_SERVICE = 'ACCOUNT_SERVICE';
const DELETED_NAME = 'Deleted account', DELETED_MESSAGE = '[deleted]';

/**
 * S23-E: a user can take their data away and leave.
 * Deletion removes everything that identifies the person. Trade revisions and events are immutable and belong to the
 * other trader too, so they stay, pointing to an anonymous row. Signing in again with the same Steam account creates
 * a new, empty account.
 */
export class AccountService {
  constructor(private readonly db: Database, private readonly identityHash?: (steamId: string) => string) {}

  async export(actor: string) {
    const q = <T extends Record<string, unknown>>(sql: string) => this.db.query<T>(sql, [actor]);
    const [account] = await q('SELECT id,steam_id,display_name,avatar_hash,created_at,arrived_from,terms_version,terms_accepted_at FROM users WHERE id=$1');
    return {
      exportedAt: new Date().toISOString(), account: account ?? null,
      // Never the Trade URL token: the user already has it on Steam, and an export is a file that travels.
      tradingSetup: (await q('SELECT partner_account_id,inventory_visibility,updated_at FROM steam_trading_setup WHERE user_id=$1'))[0] ?? null,
      settings: (await q('SELECT default_margin_pct,default_max_discount_pct,show_in_traders,show_steam_profile,auto_list_since,auto_list_min_minor,skin_alerts FROM user_settings WHERE user_id=$1'))[0] ?? null,
      confirmedTrader: (await q('SELECT status,requested_at,decided_at FROM rep_badges WHERE user_id=$1'))[0] ?? null,
      inventory: await q('SELECT title,wear,float,phase,steam_asset_id,listed,sampled_at,removed_at FROM inventory_items WHERE owner_id=$1 ORDER BY title,id'),
      listings: await q('SELECT id,asset_id,status,ask_margin_pct,ask_minor,created_at FROM listings WHERE owner_id=$1 ORDER BY created_at'),
      requests: await q('SELECT id,target_kind,target_category,target_title,active,created_at FROM requests WHERE owner_id=$1 ORDER BY created_at'),
      savedSkins: await q('SELECT listing_id,created_at FROM favourites WHERE user_id=$1 ORDER BY created_at'),
      trades: await q('SELECT id,status,steam_offer_id,created_at,updated_at FROM trades WHERE initiator_id=$1 OR recipient_id=$1 ORDER BY created_at'),
      messagesSent: await q('SELECT trade_id,body,created_at FROM messages WHERE sender_id=$1 ORDER BY created_at'),
      reportsSent: await q('SELECT target_kind,reason,note,status,created_at FROM reports WHERE reporter_id=$1 ORDER BY created_at'),
      blockedTraders: await q('SELECT blocked_id,created_at FROM user_blocks WHERE blocker_id=$1 ORDER BY created_at'),
      sanctions: await q('SELECT kind,note,created_at,ends_at,revoked_at FROM sanctions WHERE user_id=$1 ORDER BY created_at'),
      agreementCases: await q('SELECT trade_id,reason,status,statement,created_at,resolved_at,resolution_note FROM agreement_cases WHERE user_id=$1 ORDER BY created_at'),
    };
  }

  async hasAcceptedTerms(actor: string) {
    return (await this.db.query('SELECT 1 FROM users WHERE id=$1 AND terms_version=$2', [actor, TERMS_VERSION])).length > 0;
  }
  /** S26-K (ADR-019): keeps which version and when. Accepting the same one twice keeps the first date. */
  async acceptTerms(actor: string, version: string) {
    if (version !== TERMS_VERSION) fail(409, 'TERMS_CHANGED', 'The terms have changed. Reload the page to read them.');
    await this.db.query('UPDATE users SET terms_version=$2,terms_accepted_at=now() WHERE id=$1 AND deleted_at IS NULL AND terms_version IS DISTINCT FROM $2', [actor, version]);
    return { accepted: true as const, version };
  }

  async remove(actor: string) {
    return this.db.transaction(async q => {
      // Same gate as every trade write: no offer can be accepted while the account is going away.
      await q.exec('LOCK TABLE trades IN SHARE ROW EXCLUSIVE MODE');
      const [user] = await q.query('SELECT id,steam_id FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [actor]);
      if (!user) fail(404, 'NOT_FOUND', 'Account not found');
      if ((await q.query('SELECT 1 FROM staff_roles WHERE user_id=$1', [actor])).length) fail(409, 'STAFF_ACCOUNT', 'A moderator account must lose its role before it can be deleted.');
      if (await activeRestriction(q, actor)) fail(409, 'ACCOUNT_RESTRICTED', 'A restricted account can be deleted once the restriction ends. You can still appeal.');
      if ((await q.query("SELECT 1 FROM trades WHERE (initiator_id=$1 OR recipient_id=$1) AND status IN ('AGREED','PENDING_ON_STEAM','TRADE_PROTECTION','MISMATCH') LIMIT 1", [actor])).length)
        fail(409, 'OPEN_AGREEMENTS', 'You have agreed trades that are still open. Finish or close them first.');

      const open = await q.query<{ id: string; initiator_id: string; recipient_id: string; version: number; current_revision: number }>(
        "UPDATE trades SET status='EXPIRED',version=version+1,updated_at=now() WHERE (initiator_id=$1 OR recipient_id=$1) AND status IN ('SENT','COUNTERED') RETURNING id,initiator_id,recipient_id,version,current_revision", [actor]);
      for (const t of open) {
        const other = t.initiator_id === actor ? t.recipient_id : t.initiator_id;
        await q.query(`WITH e AS (INSERT INTO trade_events(id,trade_id,actor_id,status,kind,payload) VALUES(gen_random_uuid()::text,$1,NULL,'EXPIRED','ACCOUNT_DELETED',$3::jsonb) RETURNING id)
          INSERT INTO notifications(id,user_id,trade_id,kind,message) SELECT gen_random_uuid()::text,$2,$1,'ACCOUNT_DELETED','Offer closed: the other trader deleted their account' FROM e`,
          [t.id, other, JSON.stringify({ version: t.version, revision: t.current_revision })]);
      }
      // S25-C (ADR-017): what a moderator confirmed keeps counting for its 90 days if this Steam account comes back. Only a keyed hash is kept.
      if (user.steam_id && this.identityHash) await q.query("INSERT INTO penalty_records(sanction_id,identity_hash,created_at) SELECT id,$2,created_at FROM sanctions WHERE user_id=$1 AND trade_id IS NOT NULL AND issued_by IS NOT NULL AND revoked_at IS NULL AND created_at>now()-interval '90 days' ON CONFLICT DO NOTHING", [actor, this.identityHash(String(user.steam_id))]);
      for (const sql of [
        'DELETE FROM favourites WHERE user_id=$1',
        'DELETE FROM listings WHERE owner_id=$1',
        'DELETE FROM request_targets WHERE request_id IN (SELECT id FROM requests WHERE owner_id=$1)',
        'DELETE FROM request_assets WHERE request_id IN (SELECT id FROM requests WHERE owner_id=$1)',
        'DELETE FROM requests WHERE owner_id=$1',
        'DELETE FROM notifications WHERE user_id=$1',
        // S26-K: nobody decided these, so they are not a breach and leave no trace.
        "DELETE FROM agreement_cases WHERE user_id=$1 AND status='OPEN'",
        'DELETE FROM steam_offer_observations WHERE observer_id=$1',
        'DELETE FROM extension_tokens WHERE user_id=$1',
        'DELETE FROM user_days WHERE user_id=$1',
        'DELETE FROM push_subscriptions WHERE user_id=$1',
        'DELETE FROM user_settings WHERE user_id=$1',
        'DELETE FROM rep_badges WHERE user_id=$1',
        'DELETE FROM steam_inventory_sync WHERE user_id=$1',
        'DELETE FROM steam_trading_setup WHERE user_id=$1',
        'DELETE FROM user_blocks WHERE blocker_id=$1 OR blocked_id=$1',
        'DELETE FROM app_sessions WHERE actor_id=$1',
        // Items that trade history points to stay as an anonymous, unusable snapshot; the rest are deleted.
        'DELETE FROM inventory_items i WHERE i.owner_id=$1 AND NOT EXISTS(SELECT 1 FROM revision_assets a WHERE a.asset_id=i.id)',
        'UPDATE inventory_items SET listed=false,tradable=false,removed_at=COALESCE(removed_at,now()),inspect_link=NULL WHERE owner_id=$1',
      ]) await q.query(sql, [actor]);
      // Messages already reported stay readable for moderation; the rest lose their text.
      await q.query("UPDATE messages m SET body=$2 WHERE m.sender_id=$1 AND NOT EXISTS(SELECT 1 FROM reports r WHERE r.target_kind='MESSAGE' AND r.target_id=m.id AND r.status='OPEN')", [actor, DELETED_MESSAGE]);
      await q.query('UPDATE users SET steam_id=NULL,identity_verified=false,display_name=$2,avatar_hash=NULL,arrived_from=NULL,terms_version=NULL,terms_accepted_at=NULL,deleted_at=now() WHERE id=$1', [actor, DELETED_NAME]);
      return { deleted: true as const };
    });
  }
}

@ApiTags('Account')
@ApiCookieAuth('session')
@Controller('api/v1/me')
export class AccountController {
  constructor(@Inject(ACCOUNT_SERVICE) private readonly accounts: AccountService, @Inject(AUTH_SETTINGS) private readonly auth: Pick<AuthSettings, 'mode'>) {}

  @RateLimit('report') @Get('export') export(@Actor() actor: string) { return this.accounts.export(actor); }

  @BeforeTerms() @HttpCode(200) @Post('terms')
  acceptTerms(@Actor() actor: string, @Body() body: unknown) {
    const r = TermsInput.safeParse(body);
    if (!r.success) fail(422, 'INVALID_INPUT', 'Confirm that you are 18 or older and that you accept the terms');
    return this.accounts.acceptTerms(actor, r.data!.version);
  }

  /** Needs the literal confirmation, so a stray request can never delete an account. Off in the shared demo. */
  @BeforeTerms() @RateLimit('report') @HttpCode(200) @Delete()
  async remove(@Actor() actor: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    if (this.auth.mode !== 'steam') fail(403, 'DEMO_DISABLED', 'Demo accounts cannot be deleted');
    if (!z.object({ confirm: z.literal('DELETE') }).strict().safeParse(body).success) fail(422, 'INVALID_INPUT', 'Type DELETE to confirm');
    const result = await this.accounts.remove(actor);
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure: true, path: '/api/v1' });
    return result;
  }
}
