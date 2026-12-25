import {phaseForFinish} from '../../../packages/steam-adapter/src/finish-catalog.ts';
import { randomUUID } from 'node:crypto';
import { Controller, Get, Post, Inject, HttpCode } from '@nestjs/common';
import { ApiTags, ApiCookieAuth } from '@nestjs/swagger';
import type { Database, SQL } from './db.ts';
import { fail } from './errors.ts';
import { Actor } from './auth.ts';
import { RateLimit } from './rate-limit.ts';
import { SERVICE } from './controller.ts';
import type { MarketplaceService } from './service.ts';
import type { Enrichment,InspectionEnrichment } from './inspection-enrichment.ts';
import type { Metadata } from '../../../packages/steam-adapter/src/inspection.ts';
import { SteamInventoryClient, type SteamInventoryItem, type SteamInventoryResult } from '../../../packages/steam-adapter/src/inventory.ts';

// Steam inventory sync (MVP 0.10, ADR-001 option A, approved by Marc on 2026-12-19).
// Rules:
// - only a verified Steam account whose Trade URL is bound to that same SteamID may sync (Marc's rule:
//   the Trade URL comes first; it is also what lets offers be sent without being Steam friends);
// - on demand only, with an atomic per-user cooldown (longer after Steam answers 429), and one Steam
//   request at a time per API process, so SkinTandem never hammers the unpublished rate limit;
// - Steam's answer replaces the user's synced items as a whole: new ones are added, gone ones get
//   removed_at (never deleted: trades reference them) and lose any active listing;
// - only tradable items are kept (Marc's rule); non-tradable ones count as not in the inventory;
// - no float, no price: price_known = false until a price source is approved.

export const INVENTORY_SYNC_SERVICE = 'INVENTORY_SYNC_SERVICE';
/** S14-C: an inventory read this recent counts as current when an offer is made. */
export const FRESH_SECONDS=60;
const VERIFY_RETRY_SECONDS=20;
const MAX_WAITING=20;
export type SyncOptions = { cooldownSeconds: number; rateLimitedCooldownSeconds: number };
export const DEFAULT_SYNC_OPTIONS: SyncOptions = { cooldownSeconds: 60, rateLimitedCooldownSeconds: 300 };
type Eligibility = { steamId: string };
type SyncRow = { last_attempt_at: Date; last_result: string | null; last_success_at: Date | null; item_count: number | null; attempt_id: string|null; lease_until: Date|null };
const LEASE_SECONDS=120; // longer than five bounded 10s page requests, plus DB time
const validIndividualId=(id:unknown):id is string=>typeof id==='string'&&/^[1-9][0-9]{16}$/.test(id)&&BigInt(id)>76_561_197_960_265_728n&&BigInt(id)<=76_561_202_255_233_023n;

const slug = (title: string) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'steam-item';
export const syncedItemId = (userId: string, assetId: string) => `st-${userId}-${assetId}`;

export class InventorySyncService {
  private queue: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  constructor(private readonly db: Database, private readonly client: SteamInventoryClient, private readonly options: SyncOptions = DEFAULT_SYNC_OPTIONS,private readonly inspection?:InspectionEnrichment) {}

  /** Returns why the user cannot sync, or their SteamID. Never throws for the status endpoint. */
  private async eligibility(actor: string, q:SQL=this.db, lock=false): Promise<{ ok: true; value: Eligibility } | { ok: false; code: string; message: string }> {
    // Match TradingSetupService's lock order (user, then setup) when committing.
    const [user] = await q.query<{ steam_id: string | null; identity_verified: boolean }>(
      'SELECT steam_id,identity_verified FROM users WHERE id=$1'+(lock?' FOR UPDATE':''),[actor]);
    if (!user || !user.identity_verified || !validIndividualId(user.steam_id))
      return { ok: false, code: 'STEAM_ACCOUNT_REQUIRED', message: 'Sign in with Steam to sync your inventory.' };
    const [setup]=await q.query<{bound_steam_id:string|null}>('SELECT bound_steam_id FROM steam_trading_setup WHERE user_id=$1'+(lock?' FOR UPDATE':''),[actor]);
    if (setup?.bound_steam_id !== user.steam_id)
      return { ok: false, code: 'TRADE_URL_REQUIRED', message: 'Add your Steam Trade URL in your profile before syncing your inventory.' };
    return { ok: true, value: { steamId: user.steam_id } };
  }

  private cooldownFor(lastResult: string | null) {
    return lastResult === 'RATE_LIMITED' ? this.options.rateLimitedCooldownSeconds : this.options.cooldownSeconds;
  }

  async status(actor: string) {
    const eligible = await this.eligibility(actor);
    const [sync] = await this.db.query<SyncRow>('SELECT last_attempt_at,last_result,last_success_at,item_count,attempt_id,lease_until FROM steam_inventory_sync WHERE user_id=$1', [actor]);
    const [setup] = await this.db.query<{ inventory_visibility: string }>('SELECT inventory_visibility FROM steam_trading_setup WHERE user_id=$1', [actor]);
    const [feed]=await this.db.query(`SELECT provider,last_result,last_success_at,quote_count,failure_stage,failure_http,key_missing,next_attempt_at,rate_limit,rate_remaining,rate_reset_at,
      lease_until>now() AS refreshing, last_success_at>=now()-CASE WHEN provider='csfloat' THEN interval '15 minutes' ELSE interval '24 hours' END AS fresh
      FROM pricing_refresh WHERE provider=main_price_feed()`);
    // ADR-012: the Skinport catalog backs CSFloat up whenever CSFloat has no current estimate.
    const [fallback]=feed?.provider==='csfloat'?await this.db.query<{last_success_at:string|null;quote_count:number|null;fresh:boolean}>("SELECT last_success_at,quote_count,last_success_at>=now()-interval '24 hours' AS fresh FROM pricing_refresh WHERE provider='skinport'"):[];
    const [sold]=feed?await this.db.query<{sales:boolean}>("SELECT EXISTS(SELECT 1 FROM skinport_catalog WHERE basis<>'listing') AS sales"):[];
    const next = sync ? new Date(Math.max(new Date(sync.last_attempt_at).getTime() + this.cooldownFor(sync.last_result) * 1000,sync.lease_until?new Date(sync.lease_until).getTime():0)) : null;
    return {
      available: eligible.ok,
      detailsProviderAvailable:Boolean(this.inspection),
      pricing:feed?{provider:feed.provider,sales:Boolean(sold?.sales),failureStage:feed.failure_stage,httpStatus:feed.failure_http,keyMissing:feed.key_missing,retryAt:feed.next_attempt_at,result:feed.last_result,lastSuccessAt:feed.last_success_at,refreshing:Boolean(feed.refreshing),fresh:Boolean(feed.fresh),quoteCount:feed.quote_count,quota:feed.rate_limit!=null?{limit:feed.rate_limit,remaining:feed.rate_remaining,resetAt:feed.rate_reset_at}:null,fallback:feed.provider==='csfloat'?{provider:'skinport',lastSuccessAt:fallback?.last_success_at??null,quoteCount:fallback?.quote_count??null,fresh:Boolean(fallback?.fresh)}:null}:null,
      reason: eligible.ok ? null : eligible.code,
      message: eligible.ok ? null : eligible.message,
      inventoryVisibility: setup?.inventory_visibility ?? 'UNKNOWN',
      lastAttemptAt: sync?.last_attempt_at ?? null,
      lastResult: sync?.last_result ?? null,
      lastSuccessAt: sync?.last_success_at ?? null,
      itemCount: sync?.item_count ?? null,
      fresh:Boolean(eligible.ok&&sync?.last_result==='OK'&&sync.last_success_at&&setup?.inventory_visibility==='PUBLIC'&&Date.now()-new Date(sync.last_success_at).getTime()<=24*60*60*1000),
      inProgress:Boolean(sync?.attempt_id&&sync.lease_until&&new Date(sync.lease_until).getTime()>Date.now()),
      nextSyncAt: next && next.getTime() > Date.now() ? next : null,
    };
  }

  async sync(actor: string,withDetails=false) {
    if(withDetails&&!this.inspection)fail(409,'INSPECTION_UNAVAILABLE','The optional phase provider is not configured.');
    const eligible = await this.eligibility(actor);
    if (!eligible.ok) fail(409, eligible.code, eligible.message);
    // Claim a bounded per-user lease. The token fences late responses across
    // API processes, even if a previous request exceeded the cooldown.
    const attempt=randomUUID();
    const claimed = await this.db.query(
      `INSERT INTO steam_inventory_sync(user_id,last_attempt_at,attempt_id,lease_until) VALUES($1,now(),$4,now()+make_interval(secs=>$5::int))
       ON CONFLICT(user_id) DO UPDATE SET last_attempt_at=now(),attempt_id=$4,lease_until=now()+make_interval(secs=>$5::int)
       WHERE (steam_inventory_sync.lease_until IS NULL OR steam_inventory_sync.lease_until<=now())
         AND steam_inventory_sync.last_attempt_at <= now() - make_interval(secs => CASE WHEN steam_inventory_sync.last_result='RATE_LIMITED' THEN $3::int ELSE $2::int END)
       RETURNING user_id`, [actor, this.options.cooldownSeconds, this.options.rateLimitedCooldownSeconds,attempt,LEASE_SECONDS]);
    if (!claimed.length) {
      const [row] = await this.db.query<SyncRow>('SELECT last_attempt_at,last_result,last_success_at,item_count,attempt_id,lease_until FROM steam_inventory_sync WHERE user_id=$1', [actor]);
      const until=row?Math.max(new Date(row.last_attempt_at).getTime()+this.cooldownFor(row.last_result)*1000,row.lease_until?new Date(row.lease_until).getTime():0):Date.now();
      const wait=Math.max(1,Math.ceil((until-Date.now())/1000));
      fail(429,'SYNC_COOLDOWN',`You can sync your inventory again in ${wait} seconds.`);
    }
    const steamId=eligible.value.steamId;
    const result = await this.serialized(async()=>{
      // A queued request may have lost its lease or identity while waiting.
      const current=await this.eligibility(actor);
      if(!current.ok||current.value.steamId!==steamId||!(await this.db.query(
        'SELECT 1 FROM steam_inventory_sync WHERE user_id=$1 AND attempt_id=$2 AND lease_until>now()',[actor,attempt])).length)
        return {kind:'UNAVAILABLE'} as const;
      return this.client.fetchInventory(steamId);
    });
    let enrichment:Enrichment|undefined;
    if(withDetails&&result.kind==='OK'&&this.inspection){
      const current=await this.eligibility(actor);
      if(current.ok&&current.value.steamId===steamId&&(await this.db.query('SELECT 1 FROM steam_inventory_sync WHERE user_id=$1 AND attempt_id=$2 AND lease_until>now()',[actor,attempt])).length){
       enrichment=await this.inspection.enrich(steamId,result.items.filter(i=>i.tradable)).catch(()=>({kind:'UNAVAILABLE' as const}));
      }
    }
    const applied=await this.apply(actor,steamId,attempt,result,enrichment?.kind==='OK'?enrichment.items:undefined);
    return withDetails?{...applied,inspectionResult:enrichment?.kind??'UNAVAILABLE'}:applied;
  }

  /**
   * S14-C (Marc, 2026-12-21): before an offer, make sure the owner still holds these skins on Steam; they may have
   * sold them elsewhere seconds ago. Reads the owner's public inventory at most once per FRESH_SECONDS. A successful
   * read is applied as an ordinary sync (gone skins leave the Market). A failed read changes nothing for the owner:
   * a buyer's click must never hide the seller's listings because Steam hiccuped. Demo items are not checked.
   */
  async verifyHolding(owner:string,assetIds:readonly string[]):Promise<{verified:boolean;missing:string[]}>{
    const ids=[...new Set(assetIds)];
    if(!ids.length)return {verified:true,missing:[]};
    const steamRows=await this.db.query<{id:string}>("SELECT id FROM inventory_items WHERE owner_id=$1 AND id=ANY($2::text[]) AND source='steam'",[owner,ids]);
    if(!steamRows.length)return {verified:true,missing:[]};
    const missing=async()=>(await this.db.query<{id:string}>(
      `SELECT id FROM inventory_items WHERE owner_id=$1 AND id=ANY($2::text[]) AND source='steam' AND (removed_at IS NOT NULL OR NOT tradable)`,[owner,ids])).map(r=>r.id);
    const fresh=async()=>Boolean((await this.db.query<{fresh:boolean}>(
      `SELECT last_result='OK' AND last_success_at>=now()-make_interval(secs=>$2::int) AS fresh FROM steam_inventory_sync WHERE user_id=$1`,[owner,FRESH_SECONDS]))[0]?.fresh);
    if(await fresh())return {verified:true,missing:await missing()};
    const eligible=await this.eligibility(owner);
    if(!eligible.ok)return {verified:false,missing:await missing()};
    // Same lease as a manual sync, but a recent attempt or a Steam rate limit means "not verified", never a wait.
    const attempt=randomUUID();
    const claimed=await this.db.query(
      `INSERT INTO steam_inventory_sync(user_id,last_attempt_at,attempt_id,lease_until) VALUES($1,now(),$2,now()+make_interval(secs=>$3::int))
       ON CONFLICT(user_id) DO UPDATE SET last_attempt_at=now(),attempt_id=$2,lease_until=now()+make_interval(secs=>$3::int)
       WHERE (steam_inventory_sync.lease_until IS NULL OR steam_inventory_sync.lease_until<=now())
         AND steam_inventory_sync.last_attempt_at<=now()-make_interval(secs=>CASE WHEN steam_inventory_sync.last_result='RATE_LIMITED' THEN $5::int ELSE $4::int END)
       RETURNING user_id`,[owner,attempt,LEASE_SECONDS,VERIFY_RETRY_SECONDS,this.options.rateLimitedCooldownSeconds]);
    if(!claimed.length)return {verified:await fresh(),missing:await missing()};
    const steamId=eligible.value.steamId;
    const result=await this.serialized(()=>this.client.fetchInventory(steamId)).catch(()=>({kind:'UNAVAILABLE'} as const));
    if(result.kind!=='OK'){
      // Release the lease only. last_result, eligibility and the owner's listings stay as they were.
      await this.db.query('UPDATE steam_inventory_sync SET attempt_id=NULL,lease_until=NULL WHERE user_id=$1 AND attempt_id=$2',[owner,attempt]);
      return {verified:false,missing:await missing()};
    }
    const applied=await this.apply(owner,steamId,attempt,result).catch(()=>null);
    return {verified:applied?.result==='OK',missing:await missing()};
  }

  /** One Steam request at a time. When too many are already waiting, answer "unavailable" now instead of hanging. */
  private async serialized(task: () => Promise<SteamInventoryResult>): Promise<SteamInventoryResult> {
    if (this.waiting >= MAX_WAITING) return { kind: 'UNAVAILABLE' };
    this.waiting++;
    const run = this.queue.then(task, task).finally(() => { this.waiting--; });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async apply(actor:string,steamId:string,attempt:string,result:SteamInventoryResult,enrichment?:ReadonlyMap<string,Metadata>) {
    return this.db.transaction(async q=>{
      // Serialize with agreement acceptance/revision/reconciliation. Preserve
      // revision history and reservations; no offer outcome follows from a sync.
      await q.exec('LOCK TABLE trades IN SHARE ROW EXCLUSIVE MODE');
      const eligible=await this.eligibility(actor,q,true);
      const active=await q.query('SELECT 1 FROM steam_inventory_sync WHERE user_id=$1 AND attempt_id=$2 AND lease_until>now() FOR UPDATE',[actor,attempt]);
      if(!active.length)fail(409,'SYNC_SUPERSEDED','Inventory sync expired or was superseded. Try again.');
      if(!eligible.ok||eligible.value.steamId!==steamId)result={kind:'UNAVAILABLE'};
      if(result.kind!=='OK'){
        await q.query('UPDATE steam_inventory_sync SET last_result=$2,attempt_id=NULL,lease_until=NULL WHERE user_id=$1 AND attempt_id=$3',[actor,result.kind,attempt]);
        if(result.kind==='PRIVATE'&&eligible.ok&&eligible.value.steamId===steamId)
          await q.query("UPDATE steam_trading_setup SET inventory_visibility='NOT_PUBLIC',inventory_checked_at=now() WHERE user_id=$1",[actor]);
        return {result:result.kind,itemCount:null,removedCount:0,notTradableCount:0};
      }
    // Marc's rule (2026-12-19): only tradable skins appear. Trade-locked or never-tradable items (medals, coins, 7-day holds)
    // are left out; a skin coming out of a trade hold shows up on the next sync.
    const items: readonly SteamInventoryItem[] = result.items.filter(i => i.tradable);
    const notTradable = result.items.length - items.length;
    const notVisibleCount = result.total - result.items.length;
      const ids = items.map(i => syncedItemId(actor, i.assetId));
      // Consistent row-lock order with trade and listing commands.
      await q.query("SELECT id FROM inventory_items WHERE owner_id=$1 AND source='steam' ORDER BY id FOR UPDATE",[actor]);
      const previous=await q.query<{steam_asset_id:string;title:string;category:string;wear:string;steam_market_hash_name:string|null;float:number|null;paint_seed:number|null;paint_index:number|null;phase:string|null;float_source:string|null;seed_source:string|null;finish_source:string|null;float_observed_at:Date|null;seed_observed_at:Date|null;finish_observed_at:Date|null}>("SELECT steam_asset_id,title,category,wear,steam_market_hash_name,float,paint_seed,paint_index,phase,float_source,seed_source,finish_source,float_observed_at,seed_observed_at,finish_observed_at FROM inventory_items WHERE owner_id=$1 AND source='steam'",[actor]);
      const identities=new Map(previous.map(x=>[x.steam_asset_id,x]));
      if(items.some(x=>{const old=identities.get(x.assetId);return old&&(old.title!==x.title||(old.category!==x.category&&old.category!=='other')||old.wear!==x.wear||(old.steam_market_hash_name!==null&&old.steam_market_hash_name!==x.marketHashName)||(old.float_source==='steam'&&old.float!==null&&x.details?.float!=null&&Math.fround(old.float)!==Math.fround(x.details.float))||(old.finish_source==='steam'&&x.paintIndex!=null&&old.paint_index!==x.paintIndex)||(old.seed_source==='steam'&&old.paint_seed!==null&&x.details?.paintSeed!=null&&old.paint_seed!==x.details.paintSeed))})){
        await q.query("UPDATE steam_inventory_sync SET last_result='UNAVAILABLE',attempt_id=NULL,lease_until=NULL WHERE user_id=$1 AND attempt_id=$2",[actor,attempt]);
        return {result:'UNAVAILABLE' as const,itemCount:null,removedCount:0,notTradableCount:0};
      }
      const observedAt=new Date().toISOString();
      const metadata=items.map(x=>{
       const old=identities.get(x.assetId),d=x.details,m=enrichment?.get(x.assetId);
       const directConflict=(x.paintIndex!=null&&old?.finish_source==='cs2-space'&&old.paint_index!==x.paintIndex)||(d?.float!=null&&old?.float_source==='cs2-space'&&old.float!==null&&Math.fround(old.float)!==Math.fround(d.float))||(d?.paintSeed!=null&&old?.seed_source==='cs2-space'&&old.paint_seed!==null&&old.paint_seed!==d.paintSeed);
       const previous=directConflict?undefined:old;
       const providerConflict=(x.paintIndex!=null&&m?.paintIndex!=null&&x.paintIndex!==m.paintIndex)||(m?.float!=null&&previous?.float_source&&previous.float!==null&&Math.fround(previous.float)!==Math.fround(m.float))||(m?.paintSeed!=null&&previous?.seed_source&&previous.paint_seed!==null&&previous.paint_seed!==m.paintSeed)||(m?.paintIndex!=null&&previous?.finish_source&&previous.paint_index!==null&&previous.paint_index!==m.paintIndex);
       const provider=providerConflict?undefined:m;
       const float=d?.float??(previous?.float_source?previous.float:null)??provider?.float??null;
       const seed=d?.paintSeed??(previous?.seed_source?previous.paint_seed:null)??provider?.paintSeed??null;
       const index=x.paintIndex??(previous?.finish_source?previous.paint_index:null)??provider?.paintIndex??null;
       const phase=index==null?null:phaseForFinish(x.marketHashName,index);
       return {float,seed,index,phase,link:d?.inspectLink??null,
        floatSource:float===null?null:d?.float!=null?'steam':previous?.float_source??'cs2-space',
        seedSource:seed===null?null:d?.paintSeed!=null?'steam':previous?.seed_source??'cs2-space',
        finishSource:index===null?null:x.paintIndex!=null?'steam':previous?.finish_source??'cs2-space',
        floatAt:float===null?null:d?.float!=null?observedAt:previous?.float_observed_at??provider?.observedAt??null,
        seedAt:seed===null?null:d?.paintSeed!=null?observedAt:previous?.seed_observed_at??provider?.observedAt??null,
        finishAt:index===null?null:x.paintIndex!=null?observedAt:previous?.finish_observed_at??provider?.observedAt??null};
      });
      if (items.length) await q.query(
        `INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,phase,price_minor,currency,tradable,listed,source,sampled_at,price_known,steam_asset_id,icon_path,steam_market_hash_name,paint_seed,paint_index,inspect_link,float_source,seed_source,finish_source,float_observed_at,seed_observed_at,finish_observed_at,stickers,attachments,rarity,rarity_color,collection)
         SELECT x.id,$1,x.catalog_key,x.title,x.category,x.wear,x.float,x.phase,0,'EUR',x.tradable,false,'steam',now(),false,x.asset_id,x.icon_path,x.market_hash_name,x.paint_seed,x.paint_index,x.inspect_link,x.float_source,x.seed_source,x.finish_source,x.float_at,x.seed_at,x.finish_at,x.stickers::jsonb,x.attachments::jsonb,x.rarity,x.rarity_color,x.collection
         FROM unnest($2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::boolean[],$8::text[],$9::text[],$10::text[],$11::float8[],$12::text[],$13::int[],$14::int[],$15::text[],$16::text[],$17::text[],$18::text[],$19::timestamptz[],$20::timestamptz[],$21::timestamptz[],$22::text[],$23::text[],$24::text[],$25::text[],$26::text[]) AS x(id,catalog_key,title,category,wear,tradable,asset_id,icon_path,market_hash_name,float,phase,paint_seed,paint_index,inspect_link,float_source,seed_source,finish_source,float_at,seed_at,finish_at,stickers,attachments,rarity,rarity_color,collection)
         ON CONFLICT (id) DO UPDATE SET rarity=EXCLUDED.rarity,rarity_color=EXCLUDED.rarity_color,collection=EXCLUDED.collection, catalog_key=EXCLUDED.catalog_key,title=EXCLUDED.title,category=EXCLUDED.category,wear=EXCLUDED.wear,
           tradable=EXCLUDED.tradable AND (inventory_items.tradable OR NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=inventory_items.id)),listed=inventory_items.listed AND EXCLUDED.tradable,sampled_at=EXCLUDED.sampled_at,icon_path=EXCLUDED.icon_path,steam_market_hash_name=EXCLUDED.steam_market_hash_name,float=EXCLUDED.float,phase=EXCLUDED.phase,paint_seed=EXCLUDED.paint_seed,paint_index=EXCLUDED.paint_index,inspect_link=EXCLUDED.inspect_link,float_source=EXCLUDED.float_source,seed_source=EXCLUDED.seed_source,finish_source=EXCLUDED.finish_source,float_observed_at=EXCLUDED.float_observed_at,seed_observed_at=EXCLUDED.seed_observed_at,finish_observed_at=EXCLUDED.finish_observed_at,stickers=EXCLUDED.stickers,attachments=EXCLUDED.attachments,removed_at=NULL`,
        [actor, ids, items.map(i => slug(i.title)), items.map(i => i.title), items.map(i => i.category), items.map(i => i.wear),
          items.map(i => i.tradable), items.map(i => i.assetId), items.map(i => i.iconPath),items.map(i=>i.marketHashName),metadata.map(m=>m.float),metadata.map(m=>m.phase),metadata.map(m=>m.seed),metadata.map(m=>m.index),metadata.map(m=>m.link),metadata.map(m=>m.floatSource),metadata.map(m=>m.seedSource),metadata.map(m=>m.finishSource),metadata.map(m=>m.floatAt),metadata.map(m=>m.seedAt),metadata.map(m=>m.finishAt),items.map(i=>i.stickers?JSON.stringify(i.stickers):null),items.map(i=>i.attachments?JSON.stringify(i.attachments):null),items.map(i=>i.rarity??null),items.map(i=>i.rarityColor??null),items.map(i=>i.collection??null)]);
      const removed = await q.query(
        `UPDATE inventory_items SET tradable=false,listed=false,removed_at=now()
         WHERE owner_id=$1 AND source='steam' AND removed_at IS NULL AND NOT (id = ANY($2::text[])) RETURNING id`, [actor, ids]);
      // A skin absent from the public observation or no longer tradable cannot stay on the Market. Absence establishes no ownership or Steam outcome.
      await q.query(`UPDATE listings l SET status='closed' FROM inventory_items i
        WHERE l.asset_id=i.id AND l.owner_id=$1 AND l.status='active' AND i.owner_id=$1 AND i.source='steam' AND NOT i.listed`, [actor]);
      await q.query(`UPDATE steam_trading_setup SET inventory_visibility='PUBLIC',inventory_checked_at=now() WHERE user_id=$1`, [actor]);
      await q.query(`UPDATE steam_inventory_sync SET last_result='OK',last_success_at=now(),item_count=$2,attempt_id=NULL,lease_until=NULL WHERE user_id=$1 AND attempt_id=$3`, [actor, items.length,attempt]);
      return { result: 'OK' as const, itemCount: items.length, removedCount: removed.length, notTradableCount: notTradable, notVisibleCount };
    });
  }
}

@ApiTags('Steam inventory')
@ApiCookieAuth('session')
@Controller('api/v1')
export class InventorySyncController {
  constructor(@Inject(INVENTORY_SYNC_SERVICE) private readonly sync: InventorySyncService, @Inject(SERVICE) private readonly svc: MarketplaceService) {}

  @Get('me/inventory/sync')
  async status(@Actor() actor: string) { return this.sync.status(await this.svc.actor(actor)); }

  @RateLimit('sync')
  @HttpCode(200)
  @Post('me/inventory/sync')
  async run(@Actor() actor: string) { return this.sync.sync(await this.svc.actor(actor)); }

  @RateLimit('sync')
  @HttpCode(200)
  @Post('me/inventory/sync-details')
  async runDetails(@Actor() actor: string) { return this.sync.sync(await this.svc.actor(actor),true); }
}
