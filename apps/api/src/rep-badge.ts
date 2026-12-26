import { randomUUID } from 'node:crypto';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Database } from './db.ts';
import { Actor } from './auth.ts';
import { fail } from './errors.ts';
import { RateLimit } from './rate-limit.ts';
import { RETENTION } from './maintenance.ts';

export const REP_BADGE_SERVICE = 'REP_BADGE_SERVICE';
/** After a no, the trader can ask again this many days later. */
const ASK_AGAIN_DAYS = RETENTION.refusedBadgeDays;
const STEAM_ID = /^7656119\d{10}$/;
/** When a moderator checked it, or null without the badge. `column` is always a constant from our code. */
export const REP_BADGE_AT = (column: string) => `(SELECT rb.decided_at FROM rep_badges rb WHERE rb.user_id=${column} AND rb.status='GRANTED')`;

/**
 * S26-AC (Marc): "Confirmed trader". The trader asks and a moderator decides, case by case, after looking at their public reputation
 * (their Steam profile, csgo-rep.com…) by hand. SkinTandem never reads those sites. It is an opinion with a date, not a guarantee.
 */
export class RepBadgeService {
  constructor(private readonly db: Database) {}

  async mine(actor: string) {
    const [b] = await this.db.query<{ status: string; decided_at: string | null; again: string | null }>(
      `SELECT status,decided_at,CASE WHEN status='DECLINED' THEN decided_at+interval '${ASK_AGAIN_DAYS} days' END AS again FROM rep_badges WHERE user_id=$1`, [actor]);
    return { status: b?.status ?? 'NONE', checkedAt: b?.decided_at ?? null, askAgainAt: b?.again ?? null };
  }

  async request(actor: string) {
    await this.db.transaction(async q => {
      const [u] = await q.query<{ steam_id: string | null; staff: boolean }>("SELECT steam_id,EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=users.id AND s.role='moderator') AS staff FROM users WHERE id=$1 AND identity_verified AND deleted_at IS NULL FOR UPDATE", [actor]);
      if (!u || !STEAM_ID.test(u.steam_id ?? '')) fail(409, 'STEAM_REQUIRED', 'You need an account verified through Steam');
      if (u.staff) fail(409, 'STAFF_ACCOUNT', 'Moderators check this badge, so they cannot ask for it');
      const [old] = await q.query<{ status: string; wait: boolean }>(`SELECT status,status='DECLINED' AND decided_at>now()-interval '${ASK_AGAIN_DAYS} days' AS wait FROM rep_badges WHERE user_id=$1`, [actor]);
      if (old?.wait) fail(409, 'ASK_LATER', 'You can ask again two weeks after the last answer');
      if (old && old.status !== 'DECLINED') return;
      await q.query("INSERT INTO rep_badges(user_id) VALUES($1) ON CONFLICT(user_id) DO UPDATE SET status='PENDING',requested_at=now(),decided_at=NULL,decided_by=NULL", [actor]);
      const message = 'There are traders asking to be confirmed in Moderation.';
      for (const { user_id } of await q.query<{ user_id: string }>("SELECT user_id FROM staff_roles WHERE role='moderator'"))
        // One unread notice is enough, however many people ask.
        await q.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) SELECT $1,$2,NULL,'MODERATION_CASE',$3 WHERE NOT EXISTS(SELECT 1 FROM notifications n WHERE n.user_id=$2 AND n.message=$3 AND n.read_at IS NULL)", [randomUUID(), user_id, message]);
    });
    return this.mine(actor);
  }

  /** Takes back the request, or takes the badge off. A no stays, so that asking again still waits. */
  async withdraw(actor: string) {
    await this.db.query("DELETE FROM rep_badges WHERE user_id=$1 AND status<>'DECLINED'", [actor]);
    return this.mine(actor);
  }

  private async moderator(actor: string) {
    if (!(await this.db.query("SELECT 1 FROM staff_roles WHERE user_id=$1 AND role='moderator'", [actor])).length) fail(403, 'MODERATOR_REQUIRED', 'Moderator permission required');
  }
  async list(actor: string) {
    await this.moderator(actor);
    const rows = await this.db.query<{ steam_id: string | null; user_id: string }>("SELECT b.user_id,u.display_name AS user_name,u.steam_id,b.status,b.requested_at,b.decided_at FROM rep_badges b JOIN users u ON u.id=b.user_id WHERE b.status<>'DECLINED' AND u.deleted_at IS NULL ORDER BY (b.status='PENDING') DESC,b.requested_at LIMIT 500");
    return rows.map(({ steam_id, ...r }) => ({ ...r, rep_url: STEAM_ID.test(steam_id ?? '') ? 'https://csgo-rep.com/profile/' + steam_id : null, steam_url: STEAM_ID.test(steam_id ?? '') ? 'https://steamcommunity.com/profiles/' + steam_id : null, own: r.user_id === actor }));
  }
  async decide(actor: string, user: string, granted: boolean) {
    await this.moderator(actor);
    if (actor === user) fail(403, 'CONFLICT_OF_INTEREST', 'Another moderator must review a case that involves you');
    return this.db.transaction(async q => {
      const done = await q.query(`UPDATE rep_badges SET status=$2,decided_at=now(),decided_by=$3 WHERE user_id=$1 AND status IN ('PENDING','GRANTED') AND status<>$2 RETURNING user_id`, [user, granted ? 'GRANTED' : 'DECLINED', actor]);
      if (!done.length) fail(409, 'ALREADY_DECIDED', 'This request is no longer open. Reload the page.');
      await q.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES($1,$2,NULL,'REP_BADGE',$3)", [randomUUID(), user,
        granted ? 'You are a confirmed trader. It shows on your profile and your listings.' : 'You are not a confirmed trader for now. You can ask again in two weeks.']);
      return { granted };
    });
  }
}

@ApiTags('Reputation badge')
@ApiCookieAuth('session')
@Controller('api/v1')
export class RepBadgeController {
  constructor(@Inject(REP_BADGE_SERVICE) private readonly badges: RepBadgeService) {}
  @Get('me/rep-badge') mine(@Actor() actor: string) { return this.badges.mine(actor); }
  @RateLimit('report') @HttpCode(200) @Post('me/rep-badge') request(@Actor() actor: string) { return this.badges.request(actor); }
  @Delete('me/rep-badge') withdraw(@Actor() actor: string) { return this.badges.withdraw(actor); }
  @Get('admin/rep-badges') list(@Actor() actor: string) { return this.badges.list(actor); }
  @HttpCode(200) @Post('admin/rep-badges/:id')
  decide(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) {
    const r = z.object({ granted: z.boolean() }).strict().safeParse(body);
    if (!r.success || !id || id.length > 100) fail(422, 'INVALID_INPUT', 'Invalid input');
    return this.badges.decide(actor, id, r.data!.granted);
  }
}
