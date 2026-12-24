import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Database } from './db.ts';
import { Actor } from './auth.ts';
import { fail } from './errors.ts';
import { RESTRICTED_NOW } from './restrictions.ts';
import type { MarketplaceService } from './service.ts';

export const AUTO_LIST = 'AUTO_LIST';
type Item = { id: string };

/**
 * S25-C (Marc): new skins of whoever turned it on go to the Market by themselves, with their usual margin and discount.
 * Only skins first seen after turning it on, with a known price, that were never listed: what someone takes off the Market
 * stays off. Nothing is sent or accepted for them; every offer still needs their yes.
 */
export class AutoList {
  constructor(private readonly db: Database, private readonly market: Pick<MarketplaceService, 'createListings' | 'settings'>) {}
  /** The one place to ask who may use it: everybody today; Marc plans to keep it for premium accounts. */
  private async allowed(_actor: string) { return true; }

  async get(actor: string) {
    const [r] = await this.db.query<{ on: boolean; min: number }>('SELECT auto_list_since IS NOT NULL AS on,auto_list_min_minor AS min FROM user_settings WHERE user_id=$1', [actor]);
    return { available: await this.allowed(actor), on: r?.on ?? false, minMinor: Number(r?.min ?? 0) };
  }
  async set(actor: string, on: boolean, minMinor: number) {
    if (on && !(await this.allowed(actor))) fail(403, 'NOT_AVAILABLE', 'This option is not available for your account');
    // Changing only the minimum does not start again from today.
    await this.db.query(`INSERT INTO user_settings(user_id,auto_list_since,auto_list_min_minor) VALUES($1,CASE WHEN $2::boolean THEN now() END,$3)
      ON CONFLICT(user_id) DO UPDATE SET auto_list_since=CASE WHEN $2::boolean THEN COALESCE(user_settings.auto_list_since,now()) END,auto_list_min_minor=$3,updated_at=now()`, [actor, on, minMinor]);
    return this.get(actor);
  }
  /** One pass over everybody who turned it on. One person's problem never stops the others. */
  async run(): Promise<number> {
    const people = await this.db.query<{ id: string }>(`SELECT DISTINCT u.id FROM user_settings s JOIN users u ON u.id=s.user_id JOIN inventory_items i ON i.owner_id=u.id
      WHERE s.auto_list_since IS NOT NULL AND u.deleted_at IS NULL AND NOT ${RESTRICTED_NOW('u.id')} AND ${NEW} LIMIT 100`);
    let total = 0;
    for (const { id } of people) try {
      if (!(await this.allowed(id))) continue;
      const items = await this.db.query<Item>(`SELECT i.id FROM valued_inventory_items v JOIN inventory_items i ON i.id=v.id JOIN user_settings s ON s.user_id=i.owner_id
        WHERE i.owner_id=$1 AND ${NEW} AND v.price_known AND v.price_minor>0 AND v.price_minor>=s.auto_list_min_minor ORDER BY v.price_minor DESC,i.id LIMIT 1000`, [id]);
      if (!items.length) continue;
      const d = await this.market.settings(id);
      const { listed } = await this.market.createListings(id, { assetIds: items.map(x => x.id), marginPct: d.defaultMarginPct, maxDiscountPct: d.defaultMaxDiscountPct, wants: { kind: 'open' } });
      if (!listed.length) continue;
      total += listed.length;
      await this.db.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES($1,$2,NULL,'AUTO_LISTED',$3)", [randomUUID(), id, listed.length === 1 ? '1 new skin was listed on the Market for you.' : `${listed.length} new skins were listed on the Market for you.`]);
    } catch { /* no Trade URL, restricted meanwhile…: the next pass tries again */ }
    return total;
  }
}
const NEW = "i.first_seen_at>=s.auto_list_since AND i.tradable AND NOT i.listed AND i.removed_at IS NULL AND NOT EXISTS(SELECT 1 FROM listings l WHERE l.asset_id=i.id)";

const Input = z.object({ on: z.boolean(), minMinor: z.number().int().min(0).max(100_000_000).default(0) }).strict();
@ApiTags('Automatic listing')
@ApiCookieAuth('session')
@Controller('api/v1/me/auto-list')
export class AutoListController {
  constructor(@Inject(AUTO_LIST) private readonly auto: AutoList) {}
  @Get() get(@Actor() actor: string) { return this.auto.get(actor); }
  @Put() set(@Actor() actor: string, @Body() body: unknown) { const r = Input.safeParse(body); if (!r.success) fail(422, 'INVALID_INPUT', 'Invalid input'); return this.auto.set(actor, r.data!.on, r.data!.minMinor); }
}
