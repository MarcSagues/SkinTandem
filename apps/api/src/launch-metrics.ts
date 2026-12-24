import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Database } from './db.ts';
import { Actor, Anonymous } from './auth.ts';
import { fail } from './errors.ts';
import type { LogFn, Metrics } from './observability.ts';
import type { Monitor } from './monitor.ts';
import { addressKey, RateLimit } from './rate-limit.ts';

export const LAUNCH_METRICS = 'LAUNCH_METRICS';
export const SOURCE = /^[a-z0-9_.-]{1,40}$/;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|monitor/i;
const MAX_SOURCES = 40, MAX_SEEN = 200_000, ZONE = 'Europe/Madrid';
const dayOf = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(t);

/**
 * S26-B: visits, sign-ups and activity, kept in this database. A visitor is counted once a day by a keyed hash of address and
 * browser whose key lives only in memory and changes every day: nothing that identifies a visitor is stored anywhere.
 */
export class LaunchMetrics {
  private day = ''; private key = randomBytes(32);
  private readonly visitors = new Set<string>(); private readonly active = new Set<string>(); private readonly sources = new Set<string>();
  constructor(private readonly db: Database, private readonly now: () => number = Date.now) {}
  private today() { const d = dayOf(this.now()); if (d !== this.day) { this.day = d; this.key = randomBytes(32); this.visitors.clear(); this.active.clear(); this.sources.clear(); } return d; }

  async visit(address: string, agent: string, source: string) {
    const day = this.today();
    if (!agent || BOT.test(agent) || this.visitors.size >= MAX_SEEN) return false;
    const id = createHmac('sha256', this.key).update(addressKey(address) + '\n' + agent).digest('base64url').slice(0, 16);
    if (this.visitors.has(id)) return false;
    this.visitors.add(id);
    // Anybody can invent sources: past a limit they share one row.
    let from = SOURCE.test(source) ? source : 'direct';
    if (!this.sources.has(from) && this.sources.size >= MAX_SOURCES) from = 'other';
    this.sources.add(from);
    await this.db.query('INSERT INTO daily_visits(day,source,visitors) VALUES($1,$2,1) ON CONFLICT(day,source) DO UPDATE SET visitors=daily_visits.visitors+1', [day, from]);
    return true;
  }
  /** At most one write per account and day. */
  seen(actor: string) {
    const day = this.today();
    if (this.active.has(actor)) return;
    this.active.add(actor);
    this.db.query('INSERT INTO user_days(day,user_id) SELECT $1,id FROM users WHERE id=$2 AND deleted_at IS NULL ON CONFLICT DO NOTHING', [day, actor]).catch(() => this.active.delete(actor));
  }

  async overview(days = 30) {
    const today = dayOf(this.now()), local = (c: string) => `(${c} AT TIME ZONE '${ZONE}')::date`;
    const rows = await this.db.query(`SELECT to_char(d,'YYYY-MM-DD') AS day,
        COALESCE((SELECT sum(visitors) FROM daily_visits v WHERE v.day=d),0)::int AS visitors,
        COALESCE((SELECT count(*) FROM users u WHERE ${local('u.created_at')}=d),0)::int AS signups,
        COALESCE((SELECT count(*) FROM user_days a WHERE a.day=d),0)::int AS active,
        COALESCE((SELECT count(*) FROM listings l WHERE ${local('l.created_at')}=d),0)::int AS listings,
        COALESCE((SELECT count(*) FROM trades t WHERE ${local('t.created_at')}=d),0)::int AS offers,
        COALESCE((SELECT count(*) FROM trade_events e WHERE e.kind='AGREEMENT_REACHED' AND ${local('e.created_at')}=d),0)::int AS agreements,
        COALESCE((SELECT count(*) FROM trade_events e WHERE e.kind IN ('EXCHANGE_COMPLETED','STEAM_ACCEPTED_BY_BOTH') AND ${local('e.created_at')}=d),0)::int AS completed
      FROM (SELECT ($1::date-n) AS d FROM generate_series(0,$2::int-1) n) x ORDER BY d`, [today, days]);
    const sources = await this.db.query(`SELECT source,sum(visitors)::int AS visitors,sum(signups)::int AS signups FROM (
        SELECT source,visitors,0 AS signups FROM daily_visits WHERE day>$1::date-$2::int
        UNION ALL SELECT COALESCE(arrived_from,'direct'),0,1 FROM users WHERE ${local('created_at')}>$1::date-$2::int AND deleted_at IS NULL) s GROUP BY source ORDER BY 3 DESC,2 DESC,1 LIMIT 40`, [today, days]);
    const [totals] = await this.db.query(`SELECT (SELECT count(*) FROM users WHERE deleted_at IS NULL)::int AS users,(SELECT count(*) FROM steam_trading_setup)::int AS "withTradeUrl",
      (SELECT count(*) FROM steam_inventory_sync WHERE last_success_at IS NOT NULL)::int AS "withInventory",(SELECT count(DISTINCT owner_id) FROM listings WHERE status='active')::int AS "withListings",
      (SELECT count(*) FROM listings WHERE status='active')::int AS listings,(SELECT count(DISTINCT u) FROM (SELECT initiator_id AS u FROM trades UNION ALL SELECT recipient_id FROM trades) t)::int AS "withOffers"`);
    return { days: rows, sources, totals };
  }
}

const Visit = z.object({ source: z.string().max(40).default('direct') }).strict();
const ClientError = z.object({ kind: z.enum(['error', 'promise', 'render']), message: z.string().max(300), at: z.string().max(200).default(''), screen: z.string().max(40).default('') }).strict();
/** Numbers, long identifiers and anything after a question mark could belong to someone. */
export const cleanError = (s: string) => s.replace(/\?[^\s)]*/g, '?*').replace(/[A-Za-z0-9_-]{24,}/g, '*').replace(/\d{5,}/g, '#').replace(/[^\x20-\x7e\u00a0-\u024f]/g, ' ').slice(0, 200);

@ApiTags('Launch metrics')
@Controller('api/v1')
export class LaunchMetricsController {
  constructor(@Inject(LAUNCH_METRICS) private readonly svc: { launch: LaunchMetrics; monitor: Monitor; metrics: Metrics; log?: LogFn; isModerator(actor: string): Promise<boolean> }) {}
  @Anonymous() @RateLimit('public') @HttpCode(200) @Post('public/visit')
  async visit(@Req() req: Request, @Body() body: unknown) {
    const r = Visit.safeParse(body ?? {}); if (!r.success) fail(422, 'INVALID_INPUT', 'Invalid input');
    await this.svc.launch.visit(req.ip || '', String(req.headers['user-agent'] ?? '').slice(0, 300), r.data!.source.toLowerCase());
    return { ok: true };
  }
  @Anonymous() @RateLimit('public') @HttpCode(200) @Post('public/client-error')
  clientError(@Body() body: unknown) {
    const r = ClientError.safeParse(body); if (!r.success) fail(422, 'INVALID_INPUT', 'Invalid input');
    const d = r.data!; this.svc.metrics.inc('skintandem_client_errors_total', { kind: d.kind }); this.svc.monitor.clientError();
    this.svc.log?.({ level: 'warn', msg: 'client_error', kind: d.kind, error: cleanError(d.message), at: cleanError(d.at), screen: /^[a-z-]{1,40}$/.test(d.screen) ? d.screen : '' });
    return { ok: true };
  }
  /** For uptime checks from outside: no figures, only what is well and what is not. */
  @Anonymous() @RateLimit('public') @Get('public/status') status() { return this.svc.monitor.publicStatus(); }
  @Get('admin/launch') async overview(@Actor() actor: string) {
    if (!(await this.svc.isModerator(actor))) fail(403, 'MODERATOR_REQUIRED', 'Moderator permission required');
    return { ...await this.svc.launch.overview(), checks: this.svc.monitor.checks() };
  }
}
