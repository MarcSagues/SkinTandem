import { Controller, Delete, Get, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Database, SQL } from './db.ts';
import { Actor } from './auth.ts';
import { fail } from './errors.ts';

export const BLOCK_SERVICE = 'BLOCK_SERVICE';
const MAX_BLOCKS = 500;

/** Either of the two blocked the other. Arguments are constants from our code, never input. */
export const BLOCKED_PAIR = (a: string, b: string) =>
  `EXISTS(SELECT 1 FROM user_blocks ub WHERE (ub.blocker_id=${a} AND ub.blocked_id=${b}) OR (ub.blocker_id=${b} AND ub.blocked_id=${a}))`;

/** New offers, revisions, acceptances and messages stop. The blocked trader only learns that this one is unavailable. */
export async function assertNotBlocked(q: SQL, actor: string, other: string) {
  const rows = await q.query<{ blocker_id: string }>('SELECT blocker_id FROM user_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [actor, other]);
  if (rows.some(r => r.blocker_id === actor)) fail(409, 'TRADER_BLOCKED', 'You blocked this trader. Unblock them in Settings first.');
  if (rows.length) fail(409, 'COUNTERPARTY_RESTRICTED', 'This trader cannot trade right now');
}

export class BlockService {
  constructor(private readonly db: Database) {}

  list(actor: string) {
    return this.db.query('SELECT u.id,u.display_name,u.avatar_hash,b.created_at FROM user_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=$1 AND u.deleted_at IS NULL ORDER BY b.created_at DESC', [actor]);
  }

  async block(actor: string, other: string) {
    if (actor === other) fail(422, 'INVALID_TARGET', 'You cannot block yourself');
    return this.db.transaction(async q => {
      // Same gate as every trade write: an offer cannot be accepted while it is being closed.
      await q.exec('LOCK TABLE trades IN SHARE ROW EXCLUSIVE MODE');
      if (!(await q.query('SELECT 1 FROM users WHERE id=$1 AND deleted_at IS NULL', [other])).length) fail(404, 'NOT_FOUND', 'Trader not found');
      const [count] = await q.query<{ n: number }>('SELECT count(*)::int AS n FROM user_blocks WHERE blocker_id=$1', [actor]);
      if (Number(count?.n) >= MAX_BLOCKS) fail(409, 'TOO_MANY_BLOCKS', 'You have reached the limit of blocked traders');
      await q.query('INSERT INTO user_blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [actor, other]);
      // Open offers end here. Agreements stay: both traders already have items reserved and must close them properly.
      const open = await q.query<{ id: string; version: number; current_revision: number }>(
        "UPDATE trades SET status='EXPIRED',version=version+1,updated_at=now() WHERE ((initiator_id=$1 AND recipient_id=$2) OR (initiator_id=$2 AND recipient_id=$1)) AND status IN ('SENT','COUNTERED') RETURNING id,version,current_revision", [actor, other]);
      for (const t of open) {
        await q.query("INSERT INTO trade_events(id,trade_id,actor_id,status,kind,payload) VALUES(gen_random_uuid()::text,$1,NULL,'EXPIRED','TRADER_UNAVAILABLE',$2::jsonb)", [t.id, JSON.stringify({ version: t.version, revision: t.current_revision })]);
        await q.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES(gen_random_uuid()::text,$1,$2,'TRADER_UNAVAILABLE','Offer closed: the other trader is no longer available')", [other, t.id]);
      }
      return { blocked: true as const, closedOffers: open.length };
    });
  }

  async unblock(actor: string, other: string) {
    await this.db.query('DELETE FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2', [actor, other]);
    return { blocked: false as const };
  }
}

const id = (value: string) => { const r = z.string().min(1).max(100).safeParse(value); if (!r.success) fail(422, 'INVALID_INPUT', 'Unknown trader'); return r.data!; };

@ApiTags('Account')
@ApiCookieAuth('session')
@Controller('api/v1/me/blocks')
export class BlockController {
  constructor(@Inject(BLOCK_SERVICE) private readonly blocks: BlockService) {}
  @Get() list(@Actor() actor: string) { return this.blocks.list(actor); }
  @Put(':id') @HttpCode(200) block(@Actor() actor: string, @Param('id') other: string) { return this.blocks.block(actor, id(other)); }
  @Delete(':id') unblock(@Actor() actor: string, @Param('id') other: string) { return this.blocks.unblock(actor, id(other)); }
}
