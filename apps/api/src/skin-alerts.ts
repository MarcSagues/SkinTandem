import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Actor } from './auth.ts';
import { BLOCKED_PAIR } from './blocks.ts';
import type { Database, Row, SQL } from './db.ts';
import { fail } from './errors.ts';
import type { LogFn } from './observability.ts';
import { RESTRICTED_NOW } from './restrictions.ts';
import type { MarketplaceService } from './service.ts';

export const SKIN_ALERTS = 'SKIN_ALERTS';
export const MAX_FAVOURITES = 200;
const REQUESTS_PER_PASS = 100, FAVOURITES_PER_PASS = 500, QUIET_MINUTES = 60;
/** A saved skin is "cheaper" from 5 % and 0.50 € down. */
const CHEAPER = 0.95, CHEAPER_MINOR = 50;
/** What the Market shows as "Asking": the seller's own price (S26-Y) or the estimate plus their margin. */
const ASK = 'CASE WHEN l.ask_minor IS NOT NULL THEN l.ask_minor WHEN i.price_known AND i.price_minor>0 THEN GREATEST(1,round(i.price_minor*(1+l.ask_margin_pct/100.0)))::int END';
const GONE = "(l.status<>'active' OR i.removed_at IS NOT NULL)";
const WANTS_ALERTS = (user: string) => `NOT EXISTS(SELECT 1 FROM user_settings us WHERE us.user_id=${user} AND NOT us.skin_alerts)`;

/**
 * S26-Q (Marc): news about skins, not about trades.
 *  - A listing that fits an active request: at most one notice per request while it is unread, and one an hour.
 *  - A saved listing that is cheaper or gone.
 * Whether it fits is asked to the same code that fills "Looking for", so a notice never leads to an empty screen.
 */
export class SkinAlerts {
  constructor(private readonly db: Database, private readonly market: Pick<MarketplaceService, 'matches'>) {}

  async settings(actor: string) {
    const [r] = await this.db.query<{ on: boolean }>('SELECT skin_alerts AS on FROM user_settings WHERE user_id=$1', [actor]);
    return { on: r?.on ?? true };
  }
  async set(actor: string, on: boolean) {
    await this.db.query('INSERT INTO user_settings(user_id,skin_alerts) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET skin_alerts=$2,updated_at=now()', [actor, on]);
    // What happened while it was off is not news when it comes back.
    if (on) {
      await this.db.query('UPDATE requests SET alerts_from=now() WHERE owner_id=$1', [actor]);
      await this.db.query(`UPDATE favourites f SET ask_minor=COALESCE(${ASK},f.ask_minor),gone_at=CASE WHEN ${GONE} THEN COALESCE(f.gone_at,now()) END FROM listings l JOIN valued_inventory_items i ON i.id=l.asset_id WHERE l.id=f.listing_id AND f.user_id=$1`, [actor]);
    }
    return this.settings(actor);
  }

  /** Newest first. A trader who blocked, or is blocked by, this person does not appear. */
  favourites(actor: string) {
    return this.db.query<Row>(`SELECT l.id AS listing_id,i.title,i.category,i.wear,i.phase,i.float::float8 AS float,i.icon_path,i.rarity_color,i.catalog_key,f.ask_minor AS saved_ask_minor,${ASK} AS ask_minor,f.created_at,l.owner_id=$1 AS mine,
        CASE WHEN ${GONE} THEN 'gone' WHEN EXISTS(SELECT 1 FROM trade_reservations t WHERE t.asset_id=i.id) THEN 'reserved' ELSE 'listed' END AS state
      FROM favourites f JOIN listings l ON l.id=f.listing_id JOIN valued_inventory_items i ON i.id=l.asset_id
      WHERE f.user_id=$1 AND NOT ${BLOCKED_PAIR('$1', 'l.owner_id')} ORDER BY f.created_at DESC,l.id LIMIT ${MAX_FAVOURITES}`, [actor]);
  }
  async save(actor: string, listing: string) {
    return this.db.transaction(async q => {
      await q.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [actor]);
      const [l] = await q.query<{ ask: number | null }>(`SELECT ${ASK} AS ask FROM listings l JOIN valued_inventory_items i ON i.id=l.asset_id WHERE l.id=$2 AND l.owner_id<>$1 AND NOT ${GONE} AND NOT ${BLOCKED_PAIR('$1', 'l.owner_id')}`, [actor, listing]);
      if (!l) fail(404, 'NOT_FOUND', 'This listing is no longer available');
      const [n] = await q.query<{ n: number }>('SELECT count(*)::int AS n FROM favourites WHERE user_id=$1 AND listing_id<>$2', [actor, listing]);
      if (Number(n?.n) >= MAX_FAVOURITES) fail(409, 'TOO_MANY_FAVOURITES', `You can save up to ${MAX_FAVOURITES} skins. Remove one first.`);
      await q.query('INSERT INTO favourites(user_id,listing_id,ask_minor) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [actor, listing, l!.ask]);
      return { saved: true as const };
    });
  }
  async unsave(actor: string, listing: string) {
    await this.db.query('DELETE FROM favourites WHERE user_id=$1 AND listing_id=$2', [actor, listing]);
    return { saved: false as const };
  }

  async run() { return { matches: await this.newMatches(), saved: await this.savedNews() }; }

  private async newMatches(): Promise<number> {
    // Everything cheap is asked here; prices, value and blocks are left to matches().
    const looks = (t: string) => `(${t}.wear IS NULL OR i.wear=${t}.wear) AND (${t}.phase IS NULL OR i.phase=${t}.phase) AND (i.float<=${t}.max_float OR (i.float IS NULL AND ${t}.max_float=1))`;
    const due = await this.db.query<{ id: string; owner_id: string; fresh: string[] }>(`SELECT r.id,r.owner_id,array_agg(l.id ORDER BY l.created_at DESC) AS fresh
      FROM requests r JOIN users u ON u.id=r.owner_id JOIN listings l ON l.status='active' AND l.owner_id<>r.owner_id AND l.created_at>r.alerts_from AND l.created_at>now()-interval '24 hours' JOIN inventory_items i ON i.id=l.asset_id
      WHERE r.active AND u.deleted_at IS NULL AND NOT ${RESTRICTED_NOW('r.owner_id')} AND ${WANTS_ALERTS('r.owner_id')} AND i.listed AND i.tradable AND i.removed_at IS NULL
        AND ((r.target_kind='category' AND i.category=r.target_category AND ${looks('r')})
          OR (r.target_kind='skin' AND ((lower(i.title)=lower(r.target_title) AND ${looks('r')}) OR EXISTS(SELECT 1 FROM request_targets t WHERE t.request_id=r.id AND lower(i.title)=lower(t.title) AND ${looks('t')}))))
        AND NOT EXISTS(SELECT 1 FROM request_alerts a WHERE a.request_id=r.id AND a.listing_id=l.id)
        AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.request_id=r.id AND n.read_at IS NOT NULL AND n.created_at>now()-interval '${QUIET_MINUTES} minutes')
      GROUP BY r.id,r.owner_id ORDER BY max(l.created_at) DESC LIMIT ${REQUESTS_PER_PASS}`);
    let told = 0;
    for (const r of due) try {
      const m = await this.market.matches(r.owner_id, r.id) as { matches: Found[]; bundles?: { items: Found[] }[] };
      const fresh = new Set(r.fresh), hits = new Map([...m.matches, ...(m.bundles ?? []).flatMap(b => b.items)].filter(x => fresh.has(x.listing_id)).map(x => [x.listing_id, x.title]));
      if (!hits.size) continue;
      await this.db.transaction(async q => {
        const added = await q.query('INSERT INTO request_alerts(request_id,listing_id) SELECT r.id,x FROM requests r,unnest($2::text[]) AS x WHERE r.id=$1 AND r.active ON CONFLICT DO NOTHING RETURNING 1', [r.id, [...hits.keys()]]);
        // An unread notice already takes the person to the same screen.
        if (!added.length || (await q.query('SELECT 1 FROM notifications WHERE request_id=$1 AND read_at IS NULL', [r.id])).length) return;
        await tell(q, r.owner_id, 'REQUEST_MATCH', hits.size === 1 ? `Someone listed ${[...hits.values()][0]}, which you are looking for.` : `${hits.size} new listings match what you are looking for.`, r.id);
        told++;
      });
    } catch { /* deleted or changed meanwhile: the next pass looks again */ }
    return told;
  }

  private async savedNews(): Promise<number> {
    // Back on the Market: it can go again.
    await this.db.query(`UPDATE favourites f SET gone_at=NULL FROM listings l JOIN inventory_items i ON i.id=l.asset_id WHERE l.id=f.listing_id AND f.gone_at IS NOT NULL AND NOT ${GONE}`);
    const news = await this.db.query<{ user_id: string; listing_id: string; title: string; ask: number | null; gone: boolean }>(`SELECT f.user_id,f.listing_id,i.title,${ASK} AS ask,${GONE} AS gone
      FROM favourites f JOIN listings l ON l.id=f.listing_id JOIN valued_inventory_items i ON i.id=l.asset_id
      WHERE f.gone_at IS NULL AND ${WANTS_ALERTS('f.user_id')} AND NOT ${BLOCKED_PAIR('f.user_id', 'l.owner_id')}
        AND (${GONE} OR (${ASK})<=LEAST(f.ask_minor*${CHEAPER},f.ask_minor-${CHEAPER_MINOR})) LIMIT ${FAVOURITES_PER_PASS}`);
    let told = 0;
    for (const n of news) await this.db.transaction(async q => {
      const done = n.gone
        ? await q.query('UPDATE favourites SET gone_at=now() WHERE user_id=$1 AND listing_id=$2 AND gone_at IS NULL RETURNING 1', [n.user_id, n.listing_id])
        : await q.query('UPDATE favourites SET ask_minor=$3 WHERE user_id=$1 AND listing_id=$2 AND ask_minor>$3 RETURNING 1', [n.user_id, n.listing_id, n.ask]);
      if (!done.length) return;
      await tell(q, n.user_id, n.gone ? 'SAVED_GONE' : 'SAVED_CHEAPER', n.gone ? `A skin you saved is no longer available: ${n.title}` : `A skin you saved is cheaper now: ${n.title}`);
      told++;
    });
    return told;
  }
}
type Found = { listing_id: string; title: string };
const tell = (q: SQL, user: string, kind: string, message: string, request: string | null = null) =>
  q.query('INSERT INTO notifications(id,user_id,trade_id,kind,message,request_id) VALUES($1,$2,NULL,$3,$4,$5)', [randomUUID(), user, kind, message, request]);

/** Every two minutes. A failure is logged by name only and never stops the API. */
export function startSkinAlerts(alerts: SkinAlerts, log?: LogFn, everyMs = 120_000): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    alerts.run().then(n => { if (n.matches || n.saved) log?.({ level: 'info', msg: 'skin_alerts', ...n }); }, e => log?.({ level: 'warn', msg: 'skin_alerts_failed', error: e instanceof Error ? e.name : typeof e })).finally(() => { running = false; });
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}

const id = (value: string) => { const r = z.string().min(1).max(100).safeParse(value); if (!r.success) fail(422, 'INVALID_INPUT', 'Unknown listing'); return r.data!; };
@ApiTags('Saved skins and alerts')
@ApiCookieAuth('session')
@Controller('api/v1/me')
export class SkinAlertsController {
  constructor(@Inject(SKIN_ALERTS) private readonly alerts: SkinAlerts) {}
  @Get('favourites') list(@Actor() actor: string) { return this.alerts.favourites(actor); }
  @Put('favourites/:id') @HttpCode(200) save(@Actor() actor: string, @Param('id') listing: string) { return this.alerts.save(actor, id(listing)); }
  @Delete('favourites/:id') unsave(@Actor() actor: string, @Param('id') listing: string) { return this.alerts.unsave(actor, id(listing)); }
  @Get('skin-alerts') get(@Actor() actor: string) { return this.alerts.settings(actor); }
  @Put('skin-alerts') set(@Actor() actor: string, @Body() body: unknown) {
    const r = z.object({ on: z.boolean() }).strict().safeParse(body);
    if (!r.success) fail(422, 'INVALID_INPUT', 'Invalid input');
    return this.alerts.set(actor, r.data!.on);
  }
}
