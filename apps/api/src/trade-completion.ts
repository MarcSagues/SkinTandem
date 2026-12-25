import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createHash, randomBytes } from 'node:crypto';
import type { Database } from './db.ts';
import { ExpectedVersion, Id, SteamObservationsInput } from '../../../packages/contracts/src/index.ts';
import { Actor, Anonymous } from './auth.ts';
import { fail } from './errors.ts';
import { RateLimit } from './rate-limit.ts';
import type { MarketplaceService } from './service.ts';
import type { LogFn } from './observability.ts';

export const TRADE_COMPLETION = 'TRADE_COMPLETION';
type Holdings = { verifyHolding(owner: string, assetIds: readonly string[]): Promise<{ verified: boolean; missing: string[] }> };
type Sighting = { code: string; offerId: string; state: string; seenAt: string };
const TOKEN_DAYS = 180, MAX_TOKENS = 5, RECHECK_MS = 8 * 60_000, GIVE_UP_HOURS = 48, PER_PASS = 20, FORGOTTEN_FIRST_MS = 5 * 60_000, FORGOTTEN_MS = 15 * 60_000, FORGOTTEN_LATER_MS = 3 * 3_600_000;
const hash = (token: string) => createHash('sha256').update('skintandem-extension-v1\n' + token).digest('hex');

/**
 * S16-D (ADR-016). How SkinTandem learns that an exchange is done, without asking both people to do anything:
 *  - every agreed skin left both public Steam inventories after the agreement (S26-AA: nobody has to say it), or
 *  - both traders' word (their extension saw the offer accepted, or they pressed "I have my skins").
 * One word alone never completes a trade, and neither does a single inventory. The trade is closed as
 * unverified: no reputation, no claim about what Steam did.
 */
export class TradeCompletion {
  private readonly checked = new Map<string, number>();
  private readonly read = new Map<string, number>();
  private readonly looked = new Map<string, number>();
  constructor(private readonly db: Database, private readonly market: MarketplaceService, private readonly holdings: Holdings, private readonly now: () => number = Date.now, private readonly autoList?: { run(): Promise<number> }, private readonly pauseMs = 0) {}

  async received(actor: string, id: string) {
    const trade = await this.market.confirmReceived(actor, id);
    void (trade.status === 'CLOSED_UNVERIFIED' ? this.refresh() : this.check(id)).catch(() => {});
    return trade;
  }
  /** S25-C: when someone said the exchange is done, both inventories are read first: if it really happened, it completes. */
  async cancel(actor: string, id: string, expectedVersion: number) {
    await this.market.detail(actor, id); // only its two traders
    if (await this.market.hasClaim(id) && await this.check(id)) return this.market.detail(actor, id);
    return this.market.cancelAgreement(actor, id, expectedVersion);
  }
  async observe(actor: string, items: Sighting[]) {
    const result = await this.market.observeSteam(actor, items);
    for (const x of result.accepted) if (x.state === 'ACCEPTED') { const open = await this.market.tradeByCode(actor, x.code); void (open ? this.check(open) : this.refresh()).catch(() => {}); }
    return result;
  }
  /** Reads both public inventories again (each at most once a minute) and completes the trade when the skins left both. */
  async check(id: string | null): Promise<boolean> {
    if (!id) return false;
    this.checked.set(id, this.now());
    const sides = await this.db.query<{ owner: string; id: string }>(`SELECT a.snapshot_owner_id AS owner,a.asset_id AS id FROM trades t JOIN revision_assets a ON a.trade_id=t.id AND a.revision=t.current_revision
      WHERE t.id=$1 AND t.status IN ('AGREED','PENDING_ON_STEAM')`, [id]);
    const owners = [...new Set(sides.map(s => s.owner))];
    if (owners.length !== 2) return false;
    for (const owner of owners) await this.holdings.verifyHolding(owner, sides.filter(s => s.owner === owner).map(s => s.id));
    return this.market.completeByInventories(id);
  }
  /**
   * S16-E: after an agreement ends, both inventories must be read again before their skins count. SkinTandem does it
   * itself: nobody has to press Sync to get their listings back on the Market. The same for listings about to be hidden
   * because their inventory was last read almost a day ago, while the owner still uses SkinTandem. A failed read hides
   * nothing and is tried again later.
   */
  async refresh(): Promise<number> {
    const stale = await this.db.query<{ owner: string; id: string }>(`SELECT s.user_id AS owner,(SELECT i.id FROM inventory_items i WHERE i.owner_id=s.user_id AND i.source='steam' ORDER BY i.removed_at IS NULL DESC,i.id LIMIT 1) AS id
      FROM steam_inventory_sync s JOIN users u ON u.id=s.user_id WHERE u.deleted_at IS NULL AND s.last_success_at>now()-interval '30 days' AND EXISTS(SELECT 1 FROM app_sessions a WHERE a.actor_id=u.id)
        AND (s.last_result='REFRESH_REQUIRED' OR (s.last_success_at<now()-interval '18 hours' AND EXISTS(SELECT 1 FROM listings l WHERE l.owner_id=u.id AND l.status='active'))
          OR (s.last_success_at<now()-interval '6 hours' AND EXISTS(SELECT 1 FROM user_settings p WHERE p.user_id=u.id AND p.auto_list_since IS NOT NULL)))
      ORDER BY (s.last_result='REFRESH_REQUIRED') DESC,s.last_attempt_at LIMIT ${PER_PASS * 3}`);
    // S26-E: up to 20 a pass (some 9,600 a day), one by one and spaced. Two failures in a row mean that Steam wants us slower.
    let read = 0, failed = 0, first = true;
    for (const { owner, id } of stale.filter(x => x.id && this.now() - (this.read.get(x.owner) ?? 0) >= RECHECK_MS).slice(0, PER_PASS)) {
      if (failed >= 2) break;
      if (!first && this.pauseMs) await new Promise(r => setTimeout(r, this.pauseMs));
      first = false;
      const r = await this.holdings.verifyHolding(owner, [id]);
      if (r.verified) { read++; failed = 0; this.read.delete(owner); } else { failed++; this.read.set(owner, this.now()); }
    }
    return read;
  }
  /**
   * S26-Z: agreements nobody has said anything about. Reads one inventory and, only if every agreed skin has left it, the other one;
   * then the trade is completed (S26-AA). Every 5 minutes the first two hours, every 15 the first day and every 3 hours after that, up to 4 agreements a pass.
   */
  private async completeForgotten(): Promise<number> {
    const open = await this.db.query<{ id: string; hours: number }>(`SELECT t.id,(extract(epoch FROM now()-g.at)/3600)::float8 AS hours FROM trades t
        JOIN LATERAL (SELECT max(e.created_at) AS at FROM trade_events e WHERE e.trade_id=t.id AND e.kind='AGREEMENT_REACHED') g ON true
      WHERE t.status IN ('AGREED','PENDING_ON_STEAM') AND t.closure_requested_by IS NULL AND g.at>now()-interval '15 days'
        AND NOT EXISTS(SELECT 1 FROM trade_events e WHERE e.trade_id=t.id AND e.kind='EXCHANGE_CONFIRMED' AND e.created_at>=g.at)
        AND NOT EXISTS(SELECT 1 FROM steam_offer_observations o WHERE o.trade_id=t.id AND o.state='ACCEPTED')
      ORDER BY g.at DESC LIMIT 500`);
    const seen = (id: string) => this.looked.get(id) ?? 0;
    const due = open.filter(t => this.now() - seen(t.id) >= (t.hours < 2 ? FORGOTTEN_FIRST_MS : t.hours < 24 ? FORGOTTEN_MS : FORGOTTEN_LATER_MS)).sort((a, b) => seen(a.id) - seen(b.id)).slice(0, 4);
    let completed = 0, failed = 0;
    for (const { id } of due) {
      if (failed >= 2) break; // Steam wants us slower.
      this.looked.set(id, this.now());
      const sides = await this.db.query<{ owner: string; id: string }>('SELECT a.snapshot_owner_id AS owner,a.asset_id AS id FROM trades t JOIN revision_assets a ON a.trade_id=t.id AND a.revision=t.current_revision WHERE t.id=$1', [id]);
      const owners = [...new Set(sides.map(s => s.owner))];
      let left = owners.length === 2;
      for (const owner of owners) {
        if (!left) break;
        const ids = sides.filter(s => s.owner === owner).map(s => s.id), r = await this.holdings.verifyHolding(owner, ids);
        if (!r.verified) failed++;
        left = r.verified && r.missing.length === ids.length;
        if (this.pauseMs) await new Promise(res => setTimeout(res, this.pauseMs));
      }
      if (left && await this.market.completeByInventories(id)) completed++;
    }
    return completed;
  }
  /** Steam's public inventory can lag, so trades with one word are looked at again for two days. */
  async sweep() {
    await this.market.remindAgreements();
    await this.market.expireOffers();
    for (const [id, at] of this.checked) if (this.now() - at > GIVE_UP_HOURS * 3_600_000) this.checked.delete(id);
    for (const [id, at] of this.looked) if (this.now() - at > GIVE_UP_HOURS * 3_600_000) this.looked.delete(id);
    const open = await this.db.query<{ id: string }>(`SELECT t.id FROM trades t WHERE t.status IN ('AGREED','PENDING_ON_STEAM') AND (
        EXISTS(SELECT 1 FROM steam_offer_observations o WHERE o.trade_id=t.id AND o.state='ACCEPTED' AND o.seen_at>now()-make_interval(hours=>$1::int))
        OR EXISTS(SELECT 1 FROM trade_events e WHERE e.trade_id=t.id AND e.kind='EXCHANGE_CONFIRMED' AND e.created_at>now()-make_interval(hours=>$1::int)))
      ORDER BY t.updated_at DESC LIMIT 50`, [GIVE_UP_HOURS]);
    let completed = 0;
    // People waiting for their trade to complete go first; the spaced reads can take a minute.
    for (const { id } of open.filter(t => this.now() - (this.checked.get(t.id) ?? 0) >= RECHECK_MS).slice(0, 5)) if (await this.check(id)) completed++;
    completed += await this.completeForgotten();
    await this.refresh();
    await this.autoList?.run();
    return completed;
  }

  // ── The extension's own token ──
  async issueToken(actor: string) {
    const token = randomBytes(32).toString('base64url');
    const [row] = await this.db.query<{ expires_at: Date | string }>(`INSERT INTO extension_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+make_interval(days=>$3::int)) RETURNING expires_at`, [hash(token), actor, TOKEN_DAYS]);
    await this.db.query('DELETE FROM extension_tokens WHERE user_id=$1 AND token_hash NOT IN (SELECT token_hash FROM extension_tokens WHERE user_id=$1 ORDER BY created_at DESC,token_hash LIMIT $2)', [actor, MAX_TOKENS]);
    return { token, expiresAt: new Date(row!.expires_at).toISOString() };
  }
  async ownerOf(authorization: string | undefined): Promise<string> {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization ?? '')?.[1];
    const [row] = token ? await this.db.query<{ user_id: string }>('SELECT t.user_id FROM extension_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=$1 AND t.expires_at>now() AND u.deleted_at IS NULL', [hash(token)]) : [];
    if (!row) fail(401, 'AUTH_REQUIRED', 'Connect the extension again');
    return row!.user_id;
  }
  async revoke(authorization: string | undefined) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization ?? '')?.[1];
    if (token) await this.db.query('DELETE FROM extension_tokens WHERE token_hash=$1', [hash(token)]);
    return { revoked: true };
  }
  /**
   * S26-I: once the job of sending it changed hands, the offer can be on either page, so the extension looks at both.
   * The trades completed in the last day, so the extension can say it even with no SkinTandem page open. And, only when the person
   * pressed "Check on Steam" (`look`), the agreed trades whose Steam offer their browser has not seen accepted yet. S26-K: extensions
   * up to 0.5 opened Steam by themselves whenever this list had something. They do not ask with `look`, so they find it empty.
   */
  async watch(actor: string, look = true) {
    const code = "'ST-'||left(upper(regexp_replace(t.id,'[^A-Za-z0-9]','','g'))||'00000000',8)";
    const rows = await this.db.query<{ code: string; sent: boolean; either: boolean; seen: boolean; age: number }>(`SELECT ${code} AS code,COALESCE(t.steam_sender_id,t.initiator_id)=$1 AS sent,EXISTS(SELECT 1 FROM trade_events e WHERE e.trade_id=t.id AND e.kind='SENDER_CHANGED') AS either,extract(epoch FROM now()-t.updated_at)::int AS age,
        EXISTS(SELECT 1 FROM steam_offer_observations o WHERE o.trade_id=t.id AND o.observer_id=$1 AND o.state='ACCEPTED') AS seen
      FROM trades t WHERE (t.initiator_id=$1 OR t.recipient_id=$1) AND t.status IN ('AGREED','PENDING_ON_STEAM') AND t.updated_at>now()-interval '15 days' ORDER BY t.updated_at DESC LIMIT 20`, [actor]);
    const completed = await this.db.query<{ id: string; code: string; at: Date | string }>(`SELECT t.id,${code} AS code,max(e.created_at) AS at FROM trades t JOIN trade_events e ON e.trade_id=t.id AND e.kind IN ('STEAM_ACCEPTED_BY_BOTH','EXCHANGE_COMPLETED')
      WHERE (t.initiator_id=$1 OR t.recipient_id=$1) AND e.created_at>now()-interval '1 day' GROUP BY t.id ORDER BY max(e.created_at) DESC LIMIT 20`, [actor]);
    return { items: (look ? rows : []).filter(r => !r.seen).flatMap(r => (r.either ? ['sent', 'received'] : [r.sent ? 'sent' : 'received']).map(side => ({ code: r.code, side }))), completed: completed.map(c => ({ id: c.id, code: c.code, at: new Date(c.at).toISOString() })), nextMinutes: 15 };
  }
}

const parse = <T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, v: unknown): T => { const r = schema.safeParse(v); if (!r.success) fail(422, 'INVALID_INPUT', 'Invalid input'); return (r as { data: T }).data; };
@ApiTags('Trade completion')
@Controller('api/v1')
export class TradeCompletionController {
  constructor(@Inject(TRADE_COMPLETION) private readonly svc: TradeCompletion) {}
  @HttpCode(200) @Post('trades/:id/received') received(@Actor() actor: string, @Param('id') id: string) { return this.svc.received(actor, parse(Id, id)); }
  @RateLimit('message') @HttpCode(200) @Post('me/steam-observations') observe(@Actor() actor: string, @Body() body: unknown) { return this.svc.observe(actor, parse(SteamObservationsInput, body).items); }
  @HttpCode(200) @Post('trades/:id/cancel') cancel(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.svc.cancel(actor, parse(Id, id), parse(ExpectedVersion, body).expectedVersion); }
  @RateLimit('message') @HttpCode(200) @Post('me/extension-token') token(@Actor() actor: string) { return this.svc.issueToken(actor); }
  // Called by the extension in the background: its own token, no cookies.
  @Anonymous() @RateLimit('public') @Get('extension/watch') async watch(@Headers('authorization') auth?: string, @Query('look') look?: string) { return this.svc.watch(await this.svc.ownerOf(auth), look === '1'); }
  @Anonymous() @RateLimit('public') @HttpCode(200) @Post('extension/observations') async report(@Headers('authorization') auth: string | undefined, @Body() body: unknown) { return this.svc.observe(await this.svc.ownerOf(auth), parse(SteamObservationsInput, body).items); }
  @Anonymous() @RateLimit('public') @HttpCode(200) @Post('extension/disconnect') disconnect(@Headers('authorization') auth?: string) { return this.svc.revoke(auth); }
}

/** Every three minutes. A failure is logged by name only. */
export function startCompletionSweep(svc: TradeCompletion, log?: LogFn, everyMs = 180_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    svc.sweep().then(n => { if (n) log?.({ level: 'info', msg: 'trades_completed', count: n }); }, e => log?.({ level: 'warn', msg: 'completion_sweep_failed', error: e instanceof Error ? e.name : typeof e })).finally(() => { running = false; });
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
