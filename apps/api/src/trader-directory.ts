import { Body, Controller, Get, Inject, Patch, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Database } from './db.ts';
import { Actor } from './auth.ts';
import { fail } from './errors.ts';
import { RESTRICTED_NOW } from './restrictions.ts';
import { fuzzyMatches } from './market-search.ts';

/**
 * S20-C (Marc, 2026-12-22), S26-K: the traders with skins on the Market who have not said no (S26-AW), and whoever turned it on, ordered by the estimated value of their skins, with a search.
 * Values are estimates of the last synced public inventory: not proof of ownership and not a measure of trust.
 */
export const DIRECTORY_SERVICE = 'DIRECTORY_SERVICE';
const PAGE = 30, FRESH_MS = 30_000;
type Trader = { id: string; display_name: string; avatar_hash: string | null; steam_id: string | null; value_minor: number; skins: number; listed: number; items: unknown[]; rank: number };
const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
const matches = (t: Trader, q: string) => t.steam_id === q || plain(t.display_name).includes(plain(q)) || (/[a-z0-9]{3}/i.test(q) && /[a-z0-9]/i.test(t.display_name) && fuzzyMatches(t.display_name, q));

export class TraderDirectory {
  private every = FRESH_MS;
  constructor(private readonly db: Database, private readonly background = false) {}
  private cache: { at: number; rows: Promise<Trader[]> } | null = null;

  /**
   * One query for everybody, so typing in the search never recounts every inventory. S26-A: it recounts all of them (3 s with
   * 600 000 skins), so in a real deployment the old ranking is served while the new one is read, at most a twentieth of the time.
   */
  private ranking() {
    const old = this.cache;
    if (old && Date.now() - old.at <= this.every) return old.rows;
    const started = Date.now(), rows = this.read();
    if (old && this.background) {
      old.at = started; rows.then(() => { if (this.cache === old) this.cache = { at: Date.now(), rows }; this.every = Math.max(FRESH_MS, (Date.now() - started) * 20); }, () => {});
      return old.rows;
    }
    rows.catch(() => { this.cache = null; }); this.cache = { at: started, rows };
    return rows;
  }
  private async read(): Promise<Trader[]> {
    const rows = await this.db.query(`WITH worth AS (
        SELECT x.owner_id,COALESCE(sum(x.price_minor) FILTER (WHERE x.price_known),0)::text AS value_minor,count(*)::int AS skins,count(*) FILTER (WHERE x.listed)::int AS listed,
          jsonb_agg(jsonb_build_object('title',x.title,'phase',x.phase,'icon_path',x.icon_path,'rarity_color',x.rarity_color,'category',x.category,'catalog_key',x.catalog_key) ORDER BY x.n) FILTER (WHERE x.n<=4) AS items
        FROM (SELECT i.id,i.owner_id,i.title,i.phase,i.icon_path,i.rarity_color,i.category,i.catalog_key,i.price_known,i.price_minor,i.listed,row_number() OVER (PARTITION BY i.owner_id ORDER BY i.price_known DESC,i.price_minor DESC,i.id) AS n FROM valued_inventory_items i
          WHERE i.removed_at IS NULL AND (i.source<>'steam' OR EXISTS(SELECT 1 FROM steam_trading_setup ss WHERE ss.user_id=i.owner_id AND ss.inventory_visibility='PUBLIC'))) x
        GROUP BY x.owner_id)
      SELECT u.id,u.display_name,u.avatar_hash,CASE WHEN EXISTS(SELECT 1 FROM user_settings s WHERE s.user_id=u.id AND NOT s.show_steam_profile) THEN NULL ELSE u.steam_id END AS steam_id,COALESCE(w.value_minor,'0') AS value_minor,COALESCE(w.skins,0) AS skins,COALESCE(w.listed,0) AS listed,COALESCE(w.items,'[]'::jsonb) AS items
      FROM users u LEFT JOIN worth w ON w.owner_id=u.id
      WHERE u.deleted_at IS NULL AND NOT ${RESTRICTED_NOW('u.id')} AND COALESCE((SELECT s.show_in_traders FROM user_settings s WHERE s.user_id=u.id),EXISTS(SELECT 1 FROM listings l WHERE l.owner_id=u.id AND l.status='active'))
      ORDER BY COALESCE(w.value_minor,'0')::numeric DESC,COALESCE(w.skins,0) DESC,u.created_at,u.id`);
    return rows.map((r, i) => ({ ...r, value_minor: Number(r.value_minor), rank: i + 1 }) as Trader);
  }

  async list(actor: string, q = '', offset = 0, confirmed = false) {
    const [all, blocks, badges] = await Promise.all([this.ranking(), this.db.query<{ id: string }>('SELECT blocked_id AS id FROM user_blocks WHERE blocker_id=$1 UNION SELECT blocker_id FROM user_blocks WHERE blocked_id=$1', [actor]),
      // Not in the remembered ranking: a badge taken off has to disappear at once.
      this.db.query<{ id: string; at: string }>("SELECT user_id AS id,decided_at AS at FROM rep_badges WHERE status='GRANTED'")]);
    const hidden = new Set(blocks.map(b => b.id)), badge = new Map(badges.map(b => [b.id, b.at])), found = all.filter(t => !hidden.has(t.id) && (!confirmed || badge.has(t.id)) && (!q || matches(t, q)));
    return {
      total: found.length, nextOffset: offset + PAGE < found.length ? offset + PAGE : null,
      items: found.slice(offset, offset + PAGE).map(({ steam_id: _, ...t }) => ({ ...t, rep_badge_at: badge.get(t.id) ?? null, mine: t.id === actor })),
    };
  }
  async visible(actor: string) {
    const [row] = await this.db.query<{ v: boolean; s: boolean }>("SELECT COALESCE(s.show_in_traders,EXISTS(SELECT 1 FROM listings l WHERE l.owner_id=u.id AND l.status='active')) AS v,COALESCE(s.show_steam_profile,true) AS s FROM users u LEFT JOIN user_settings s ON s.user_id=u.id WHERE u.id=$1", [actor]);
    return { visible: row?.v ?? false, steamProfile: row?.s ?? true };
  }
  async setVisible(actor: string, visible?: boolean, steamProfile?: boolean) {
    await this.db.query('INSERT INTO user_settings(user_id,show_in_traders,show_steam_profile) VALUES($1,$2::boolean,COALESCE($3::boolean,true)) ON CONFLICT(user_id) DO UPDATE SET show_in_traders=COALESCE($2::boolean,user_settings.show_in_traders),show_steam_profile=COALESCE($3::boolean,user_settings.show_steam_profile),updated_at=now()', [actor, visible ?? null, steamProfile ?? null]);
    this.cache = null;
    return this.visible(actor);
  }
}

const parse = <T>(schema: z.ZodType<T>, input: unknown): T => { const r = schema.safeParse(input); if (!r.success) fail(422, 'INVALID_INPUT', r.error.issues[0]?.message ?? 'Invalid input'); return r.data; };
const ListQuery = z.object({ q: z.string().trim().max(64).default(''), offset: z.coerce.number().int().min(0).max(100_000).default(0), confirmed: z.enum(['true', 'false']).default('false') }).strict();
@ApiTags('Traders')
@ApiCookieAuth('session')
@Controller('api/v1')
export class TraderDirectoryController {
  constructor(@Inject(DIRECTORY_SERVICE) private readonly directory: TraderDirectory) {}
  @Get('traders') list(@Actor() actor: string, @Query() query: unknown) { const { q, offset, confirmed } = parse<{ q: string; offset: number; confirmed: string }>(ListQuery as never, query); return this.directory.list(actor, q, offset, confirmed === 'true'); }
  @Get('me/directory') visible(@Actor() actor: string) { return this.directory.visible(actor); }
  @Patch('me/directory') setVisible(@Actor() actor: string, @Body() body: unknown) { const v = parse(z.object({ visible: z.boolean().optional(), steamProfile: z.boolean().optional() }).strict(), body); return this.directory.setVisible(actor, v.visible, v.steamProfile); }
}
