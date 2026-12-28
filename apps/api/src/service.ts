import {WEAR_NAMES} from './market-search.ts';
import {REP_BADGE_AT} from './rep-badge.ts';
import {anonymousCertificate} from '../../../packages/steam-adapter/src/certificate.ts';
import { BLOCKED_PAIR,assertNotBlocked } from './blocks.ts';
import { randomUUID } from 'node:crypto';
import type { Database, SQL, Row } from './db.ts';
import { fail, ApiError } from './errors.ts';
import { RESTRICTED_NOW, assertCanTrade, activeRestriction } from './restrictions.ts';
import { assertTradeReady } from './trading-setup.ts';
import { createTrade, reviseTrade, acceptTrade, declineTrade, withdrawTrade, linkSteamOffer, takeSending, steamSender, supersedeTrade, applySteamObservation, requestUnverifiedClosure, withdrawUnverifiedClosure, confirmUnverifiedClosure, CLOSURE_WAIT_MS, assertParticipant, type SteamObservation, type Trade, type TradeStatus, closeUnverifiedTrade } from '../../../packages/trade-domain/src/index.ts';
import { callReserve } from './staff.ts';
import { TERMS_VERSION } from '../../../packages/contracts/src/index.ts';
import type { CreateTradeDto, ReviseTradeDto, ListingDto, BulkListingDto, SettingsDto, RequestDto, MarketQueryDto } from '../../../packages/contracts/src/index.ts';
import { searchCatalog, catalogItem, wearsOf, unobtainable } from './item-catalog.ts';
import { groupSkins, skinList, skinPage } from './skin-pages.ts';
import { MarketIndex, findListings, type Found, type IndexRow } from './market-index.ts';

type Asset=Row & {stickers?:string[]|null;id:string;owner_id:string;title:string;category:string;wear:string;phase:string|null;price_minor:number;tradable:boolean;listed:boolean;float:string|number|null;paint_seed?:number|null;paint_index?:number|null;inspect_link?:string|null;float_source?:string|null;seed_source?:string|null;finish_source?:string|null};
type Listing=Asset & {listing_id:string;wanted_kind:string;wanted_category:string|null;wanted_title:string|null;wanted_min_minor:number|null;wanted_max_minor:number|null;owner_name:string};
const uuid=()=>randomUUID();
const MAX_SIGHTING_EVENTS=8,MAX_ACTIVE_REQUESTS=50;
const STEAM_SEEN_TEXT:Record<string,string>={ACTIVE:'waiting for a reply',NEEDS_CONFIRMATION:'awaiting mobile confirmation',ACCEPTED:'accepted',DECLINED:'declined',CANCELED:'canceled',COUNTERED:'countered',IN_ESCROW:'on hold',EXPIRED:'expired',INVALID:'no longer valid'};
// S24-G: every skin a request wants: the first lives in requests, the others in request_targets (position order).
type RequestIn=Omit<RequestDto,'alsoWant'>&{alsoWant?:RequestDto['alsoWant']};
type Wanted={title:string;phase:string|null;wear:string|null;max_float:number};
type Bundle={ownerId:string;ownerName:string;items:Listing[];valueMinor:number;deltaMinor:number;deltaPercentage:number;covered:number;wanted:number;complete:boolean;twoWayMatch:boolean};
const ALSO_WANT=`(SELECT coalesce(jsonb_agg(jsonb_build_object('title',t.title,'phase',t.phase,'wear',t.wear,'maxFloat',t.max_float) ORDER BY t.position),'[]'::jsonb) FROM request_targets t WHERE t.request_id=r.id) AS also_want`;
function wantedOf(r:Row):Wanted[]{
 const extra=(Array.isArray(r.also_want)?r.also_want:[]) as {title:string;phase:string|null;wear:string|null;maxFloat:number|string}[];
 if(r.target_kind!=='skin'||!extra.length)return [{title:String(r.target_title??''),phase:r.phase==null?null:String(r.phase),wear:r.wear==null?null:String(r.wear),max_float:Number(r.max_float)}];
 return [{title:String(r.target_title),phase:r.phase==null?null:String(r.phase),wear:r.wear==null?null:String(r.wear),max_float:Number(r.max_float)},...extra.map(x=>({title:x.title,phase:x.phase,wear:x.wear,max_float:Number(x.maxFloat)}))];
}
const fits=(w:Wanted,x:{title:string;wear:string;phase:string|null;float:unknown})=>x.title.toLowerCase()===w.title.toLowerCase()&&(!w.wear||x.wear===w.wear)&&(!w.phase||x.phase===w.phase)&&(x.float==null?w.max_float===1:Number(x.float)<=w.max_float);
/** One distinct item per wanted skin, in order (greedy), or undefined where none is left. */
function pickDistinct<T extends {id:string}>(pools:T[][]):(T|undefined)[]{const used=new Set<string>();return pools.map(p=>{const x=p.find(y=>!used.has(y.id));if(x)used.add(x.id);return x})}
/**
 * Best set of distinct items, one per wanted skin where possible: most skins covered first, then the total closest to
 * the target value (or the cheapest when there is no target). At most 6 candidates per skin are tried (≤ 6^5 sets).
 */
function bestBundle<T extends {id:string;price_minor:number}>(pools:T[][],target:number|null):(T|undefined)[]{
 let best:(T|undefined)[]=pools.map(()=>undefined),bestKey=[-1,Infinity];
 const walk=(k:number,acc:(T|undefined)[],used:Set<string>,covered:number,total:number)=>{
  if(k===pools.length){const score=target==null?total:Math.abs(total-target);if(covered>bestKey[0]!||(covered===bestKey[0]&&score<bestKey[1]!)){best=[...acc];bestKey=[covered,score]}return}
  let any=false;
  for(const x of pools[k]!){if(used.has(x.id))continue;any=true;used.add(x.id);acc.push(x);walk(k+1,acc,used,covered+1,total+x.price_minor);acc.pop();used.delete(x.id)}
  if(!any||pools[k]!.length===0){acc.push(undefined);walk(k+1,acc,used,covered,total);acc.pop()}
 };
 walk(0,[],new Set(),0,0);return best;
}
async function saveAlsoWant(q:SQL,requestId:string,also:{title:string;phase:string|null;wear:string|null;maxFloat:number}[]){
 await q.query('DELETE FROM request_targets WHERE request_id=$1',[requestId]);
 for(const [i,x] of also.entries())await q.query('INSERT INTO request_targets(request_id,position,title,phase,wear,max_float) VALUES($1,$2,$3,$4,$5,$6)',[requestId,i+1,x.title,x.phase,x.wear,x.maxFloat]);
}
const timestamp=(v:unknown)=>v?(v instanceof Date?v:new Date(String(v))).toISOString():null;
// Stored snapshots survive outages for history and the owner. Never expose
// cached Steam inventory as currently actionable after privacy changes,
// a failed refresh, or 24h without a successful complete inventory.
const currentInventory=`(i.source<>'steam' OR EXISTS(
 SELECT 1 FROM steam_inventory_sync sis JOIN steam_trading_setup ss ON ss.user_id=sis.user_id
 JOIN users iu ON iu.id=sis.user_id
 WHERE sis.user_id=i.owner_id AND sis.last_result='OK' AND sis.last_success_at>=now()-interval '24 hours'
 AND ss.inventory_visibility='PUBLIC' AND iu.identity_verified AND iu.steam_id=ss.bound_steam_id))`;
// S25-A (ADR-017). The web shows the same numbers (apps/web/app/handed-phase.ts).
const OFFER_DAYS=14;
const CANCEL_GRACE_MINUTES=15,SEND_WITHIN_HOURS=24,CLAIM_CHECK_MINUTES=60,TAKEN_MINUTES=60;
/** Why an agreement went to a moderator. */
export type AgreementCaseReason='CANCELED'|'NOT_SENT'|'WITHDRAWN'|'FALSE_CLAIM'|'CLOSED_ALONE';
/** Steam no longer has that offer waiting. */
const OFFER_GONE=['DECLINED','CANCELED','EXPIRED','INVALID','COUNTERED'];
const otherTrader=(t:Trade,user:string)=>user===t.initiatorId?t.recipientId:t.initiatorId;
/** S16-D: who says the exchange is done (button for the current revision, or their browser saw the offer accepted). */
const SAID_DONE=`ARRAY(SELECT e.actor_id FROM trade_events e WHERE e.trade_id=t.id AND e.kind='EXCHANGE_CONFIRMED' AND e.payload->>'revision'=t.current_revision::text UNION SELECT o.observer_id FROM steam_offer_observations o WHERE o.trade_id=t.id AND o.state='ACCEPTED')`;
/** S20-E: the only fields of a listing a visitor gets. An allowlist: owner, SteamID, asset id and the inspect link (it
 * carries the SteamID) never leave, and a field added later stays private until someone adds it here. */
const PUBLIC_FIELDS=['listing_id','title','category','wear','phase','float','paint_seed','paint_index','float_source','seed_source','finish_source','price_minor','currency','price_known','price_source','price_observed_at','price_state','quote_listings','accessory_prices',
 'stickers','attachments','catalog_key','source','icon_path','rarity','rarity_color','collection','tradable','listed','wanted_kind','wanted_category','wanted_title','wanted_min_minor','wanted_max_minor','ask_margin_pct','ask_minor','max_discount_pct'] as const;
/** S26-AV (Marc): the certificate without the item's number, so visitors see the stickers and charm in 3D too. */
const viewCode=(link:unknown)=>typeof link==='string'?anonymousCertificate(link.slice(link.indexOf('%20')+3)):null;
const publicListing=(x:Record<string,unknown>):Row=>({...Object.fromEntries(PUBLIC_FIELDS.filter(k=>x[k]!==undefined).map(k=>[k,x[k]])),view_code:viewCode(x.inspect_link),id:x.listing_id,mine:false,accepts_items_i_own:false});
const eligible=`(i.tradable AND i.removed_at IS NULL AND ${currentInventory})`;
const inventoryColumns='i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,i.price_minor,i.currency,i.listed,i.source,i.sampled_at,i.price_known,i.price_source,i.price_observed_at,i.paint_seed,i.paint_index,i.inspect_link,i.float_source,i.seed_source,i.finish_source,i.float_observed_at,i.seed_observed_at,i.finish_observed_at,i.stickers,i.attachments,i.steam_asset_id,i.icon_path,i.removed_at,i.price_state,i.quote_listings,i.accessory_prices';
const MARKET_SELECT=`SELECT i.*, l.id AS listing_id,l.wanted_kind,l.wanted_category,l.wanted_title,l.wanted_min_minor,l.wanted_max_minor,l.ask_margin_pct::float8 AS ask_margin_pct,l.ask_minor,l.max_discount_pct::float8 AS max_discount_pct,u.display_name AS owner_name,u.avatar_hash AS owner_avatar,${REP_BADGE_AT('u.id')} AS owner_rep_at FROM listings l JOIN valued_inventory_items i ON i.id=l.asset_id JOIN users u ON u.id=l.owner_id WHERE l.status='active' AND i.listed=TRUE AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations res WHERE res.asset_id=i.id) AND NOT ${RESTRICTED_NOW('l.owner_id')}`;
// The same rules, only what the index needs. $1 null: everybody's.
const INDEX_SELECT=MARKET_SELECT.replace(/^SELECT .*? FROM listings l/s,`SELECT l.id AS listing_id,i.id,i.owner_id,u.display_name AS owner_name,i.title,i.category,i.wear,i.phase,i.float::float8 AS float,i.price_minor,i.price_known,i.icon_path,i.rarity_color,i.catalog_key,
 CASE WHEN l.ask_minor IS NULL THEN l.ask_margin_pct::float8 WHEN i.price_known AND i.price_minor>0 THEN GREATEST(-90,(l.ask_minor::float8/i.price_minor-1)*100) END AS margin,(extract(epoch FROM l.created_at)*1000)::float8 AS listed_ms,l.wanted_kind,l.wanted_category,l.wanted_title,l.wanted_min_minor,l.wanted_max_minor,i.stickers,i.attachments FROM listings l`)+' AND ($1::text[] IS NULL OR l.owner_id=ANY($1::text[]))';
type Wants=Pick<IndexRow,'wanted_kind'|'wanted_category'|'wanted_title'|'wanted_min_minor'|'wanted_max_minor'>;type Mine={category:string;title:string;price_minor:number;price_known?:unknown};
const includeWants=(listing:Wants,assets:Mine[])=>{
 if(listing.wanted_kind==='open')return assets.length>0;
 if(listing.wanted_kind==='category')return assets.some(x=>x.category===listing.wanted_category);
 if(listing.wanted_kind==='item')return assets.some(x=>x.title.toLowerCase()===listing.wanted_title?.toLowerCase());
 if(listing.wanted_kind==='range'){assets=assets.filter(x=>x.price_known!==false);const min=Number(listing.wanted_min_minor),max=Number(listing.wanted_max_minor);const fits=(n:number)=>n>=min&&n<=max;if(!assets.length)return false;const candidates=assets.slice(0,40);if(fits(assets.reduce((n,x)=>n+x.price_minor,0)))return true;for(let i=0;i<candidates.length;i++){if(fits(candidates[i]!.price_minor))return true;for(let j=i+1;j<candidates.length;j++){const v=candidates[i]!.price_minor+candidates[j]!.price_minor;if(fits(v))return true;for(let k=j+1;k<candidates.length;k++)if(fits(v+candidates[k]!.price_minor))return true}}return false;}
 return false;
};
const listingFields='l.id AS listing_id,l.wanted_kind,l.wanted_category,l.wanted_title,l.wanted_min_minor,l.wanted_max_minor,l.ask_margin_pct::float8 AS ask_margin_pct,l.ask_minor,l.max_discount_pct::float8 AS max_discount_pct';
const tokenize=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\bak47\b/g,'ak 47').trim().split(/\s+/).filter(Boolean);
const distance=(a:string,b:string)=>{let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]!+1,prev[j]!+1,prev[j-1]!+(a[i-1]===b[j-1]?0:1));prev=next}return prev[b.length]!};
function searchScore(title:string,query:string){const normalized=tokenize(title).join(' '),q=tokenize(query).join(' ');if(!q)return 0;if(normalized.includes(q))return 0;const words=tokenize(title);let score=0;for(const term of tokenize(query)){const costs=words.map(word=>word.includes(term)?0:term.length>=4?distance(word,term):Infinity);const best=Math.min(...costs);if(best>(term.length>=7?2:term.length>=4?1:0))return Infinity;score+=best}return score}
const fullPhases=(title:string)=>/\|\s*gamma doppler$/i.test(title)?['Phase 1','Phase 2','Phase 3','Phase 4','Emerald']:/\|\s*doppler$/i.test(title)?['Phase 1','Phase 2','Phase 3','Phase 4','Ruby','Sapphire','Black Pearl']:[];
/** Offers from one trader to another that nobody has answered yet. */
export const MAX_UNANSWERED=5;
export class MarketplaceService {
 constructor(readonly db:Database,private readonly profiles?:{refresh(actor:string):Promise<boolean>},marketMaxAgeMs=0){
  this.index=new MarketIndex(owners=>this.db.query<IndexRow>(INDEX_SELECT,[owners]),marketMaxAgeMs);this.seenFor=marketMaxAgeMs?300_000:0;this.ownedFor=marketMaxAgeMs?20_000:0;
 }
 private readonly index:MarketIndex;private readonly seenFor:number;private readonly ownedFor:number;
 /** S26-A: this person changed something the Market shows. */
 touchMarket(owner:string){this.index.touch(owner);this.owned.delete(owner)}
 private readonly owned=new Map<string,{at:number;rows:Promise<(Mine&Row)[]>}>();
 /** What this person could trade, to say which listings accept it. Remembered for 20 s: the Market asks for it on every page. */
 private ownedBy(actor:string){
  const hit=this.owned.get(actor),now=Date.now();if(hit&&now-hit.at<this.ownedFor)return hit.rows;
  if(this.owned.size>=2000)for(const [k,v] of this.owned)if(now-v.at>=this.ownedFor||this.owned.size>=2000)this.owned.delete(k);
  const rows=this.db.query<Mine&Row>(`SELECT i.category,i.title,i.price_minor,i.price_known FROM valued_inventory_items i WHERE owner_id=$1 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id)`,[actor]);
  this.owned.set(actor,{at:now,rows});rows.catch(()=>this.owned.delete(actor));return rows;
 }
 // Which accounts may sign in is decided by SessionService per mode (demo fixtures or verified Steam users).
 async actor(id:string|undefined){if(!id)fail(401,'AUTH_REQUIRED','Sign in first');const [u]=await this.db.query('SELECT id,display_name,identity_verified FROM users WHERE id=$1',[id]);if(!u)fail(401,'AUTH_REQUIRED','Unknown demo identity');return String(u.id)}
 async me(actor:string){
  // S06-G: asks Steam at most once a day; a slow or failed answer (3 s) never blocks signing in.
  await this.profiles?.refresh(actor).catch(()=>false);
  const [u]=await this.db.query("SELECT id,display_name,avatar_hash,identity_verified,terms_version,EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=users.id AND s.role='moderator') AS is_moderator,EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=users.id AND s.role='reserve') AS is_reserve_moderator FROM users WHERE id=$1",[actor]);const {terms_version:accepted,...who}=u as Row;const r=await activeRestriction(this.db,actor);const [ts]=await this.db.query<{bound:boolean}>('SELECT bound_steam_id IS NOT NULL AS bound FROM steam_trading_setup WHERE user_id=$1',[actor]);return {...who,terms:{version:TERMS_VERSION,accepted:accepted===TERMS_VERSION},restriction:r?{id:r.id,ends_at:timestamp(r.ends_at),note:r.note}:null,trade_setup:{configured:Boolean(ts),bound_to_verified_steam:Boolean(ts?.bound)}}}
 async inventory(actor:string){return this.db.query(`SELECT ${inventoryColumns}, ${eligible} AS tradable, NOT ${currentInventory} AS sync_required, ${listingFields}, EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id) AS reserved FROM valued_inventory_items i LEFT JOIN listings l ON l.asset_id=i.id AND l.owner_id=i.owner_id AND l.status='active' WHERE i.owner_id=$1 AND i.removed_at IS NULL ORDER BY i.title,i.id`,[actor])}
 // Demo-only public profile: reputational claims are never inferred from reported offers.
 async traderProfile(id:string,viewer?:string){
  const [profile]=await this.db.query(`SELECT u.id,u.display_name,u.avatar_hash,u.identity_verified,CASE WHEN EXISTS(SELECT 1 FROM user_settings us WHERE us.user_id=u.id AND NOT us.show_steam_profile) THEN NULL ELSE u.steam_id END AS steam_id,
   (SELECT count(*)::int FROM listings l JOIN valued_inventory_items i ON i.id=l.asset_id WHERE l.owner_id=u.id AND l.status='active' AND i.listed AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id)) AS listed_count,
   (SELECT sum(i.price_minor) FILTER (WHERE i.price_known AND i.price_minor>0)::text FROM listings l JOIN valued_inventory_items i ON i.id=l.asset_id WHERE l.owner_id=u.id AND l.status='active' AND i.listed AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id)) AS listed_estimate_minor,
   (SELECT count(*)::int FROM trades t WHERE (t.initiator_id=u.id OR t.recipient_id=u.id) AND t.status='FINAL' AND t.steam_verification='VERIFIED') AS completed_trades,
   ${REP_BADGE_AT('u.id')} AS rep_badge_at,
   EXISTS(SELECT 1 FROM user_blocks ub WHERE ub.blocker_id=$2 AND ub.blocked_id=u.id) AS blocked_by_me
   FROM users u WHERE u.id=$1`,[id,viewer??null]);if(!profile)fail(404,'NOT_FOUND','Trader not found');
  // S10-P: a link to the trader's own Steam profile, only for accounts verified through Steam sign-in.
  const {steam_id,...rest}=profile as Record<string,unknown>&{steam_id:string|null;identity_verified:boolean};
  const steamProfileUrl=rest.identity_verified&&typeof steam_id==='string'&&/^7656119[0-9]{10}$/.test(steam_id)?'https://steamcommunity.com/profiles/'+steam_id:null;
  return {...rest,steam_profile_url:steamProfileUrl,listed_estimate_minor:profile.listed_estimate_minor===null?null:Number(profile.listed_estimate_minor),reversals_last_90_days:null,steam_account_age_days:null,member_since:null};
 }
 // In the local demo all fixture tradable assets are offer-discoverable even if
 // not listed on Market. Production needs explicit inventory-sharing consent.
 // An existing room may see only reservations belonging to that exact room.
 async traderInventory(actor:string,id:string,tradeId?:string){
  if(actor===id)fail(422,'INVALID_TARGET','Use your own inventory endpoint');
  await this.traderProfile(id);
  if(tradeId){const trade=await this.load(this.db,tradeId,actor);if(![trade.initiatorId,trade.recipientId].includes(id))fail(404,'NOT_FOUND','Trade not found');}
  return this.db.query(`SELECT i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,i.price_minor,i.currency,i.tradable,i.listed,i.source,i.sampled_at,i.price_known,i.price_source,i.price_observed_at,i.paint_seed,i.paint_index,i.inspect_link,i.float_source,i.seed_source,i.finish_source,i.float_observed_at,i.seed_observed_at,i.finish_observed_at,i.stickers,i.attachments,i.accessory_prices,i.icon_path,${listingFields},
   EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id) AS reserved
   FROM valued_inventory_items i LEFT JOIN listings l ON l.asset_id=i.id AND l.owner_id=i.owner_id AND l.status='active'
   WHERE i.owner_id=$1 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id AND r.trade_id IS DISTINCT FROM $2::text) ORDER BY i.title,i.id`,[id,tradeId??null]);
 }
 /** S24-H: every CS2 item, whether or not a trader here has had it. Without a query, only what traders have. */
 async catalog(query=''){return searchCatalog(query.slice(0,100),await this.seenItems()).map(({rarity_color,...row})=>({...row,wears:wearsOf(row.title),phases:fullPhases(row.title)}))}
 /** S26-BC (Marc): what a skin nobody has to own is worth, per condition ('' has none). Same sources, ages and phase rule as valued_inventory_items. */
 async catalogPrices(title:string,phase:string|null):Promise<Record<string,number>>{
  const known=catalogItem(title);if(!known||(!phase&&/[|] (gamma )?doppler$/i.test(known.title)))return {};
  const wears=wearsOf(known.title)??[],keys=wears.length?wears:[''],names=keys.map(w=>w?`${known.title} (${WEAR_NAMES[w]})`:known.title);
  const rows=await this.db.query<{wear:string;price:number}>(`SELECT n.wear,COALESCE(a.price_minor,s.price_minor)::int AS price
   FROM unnest($1::text[],$2::text[]) n(wear,name) CROSS JOIN (SELECT main_price_feed() AS provider) feed
   LEFT JOIN csfloat_quotes a ON feed.provider='csfloat' AND a.market_hash_name=n.name AND a.variant=$3 AND a.price_minor IS NOT NULL AND a.observed_at BETWEEN now()-interval '26 hours' AND now()+interval '60 seconds'
   LEFT JOIN skinport_catalog s ON s.market_hash_name=n.name AND s.variant=$3 AND s.price_minor IS NOT NULL AND s.observed_at BETWEEN now()-interval '24 hours' AND now()+interval '60 seconds'
    AND ($3<>'' OR NOT EXISTS(SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=s.market_hash_name AND v.variant<>''))
   WHERE COALESCE(a.price_minor,s.price_minor) IS NOT NULL`,[keys,names,phase??'']);
  return Object.fromEntries(rows.map(r=>[r.wear,r.price]));
 }
 private seen:{at:number;rows:ReturnType<MarketplaceService['readSeenItems']>}|null=null;
 /** Grouping every inventory for each search did not scale: remembered for five minutes. */
 private seenItems(){
  const old=this.seen;if(old&&Date.now()-old.at<this.seenFor)return old.rows;
  // Nobody waits for the new one while there is an old one.
  const rows=this.readSeenItems();if(old&&this.seenFor){old.at=Date.now();rows.then(()=>{this.seen={at:Date.now(),rows}},()=>{});return old.rows}
  this.seen={at:Date.now(),rows};rows.catch(()=>{this.seen=null});return rows;
 }
 private async readSeenItems(){
  // S10-T (Marc): each Doppler phase shows its own picture. Steam's icon differs per phase, so the catalogue keeps one
  // public icon per (skin, phase) seen in any synced inventory; '' is the skin without a phase.
  const rows=await this.db.query<{catalog_key:string;title:string;category:string;wears:string[];icons:Record<string,string>|null}>(`SELECT i.catalog_key,i.title,i.category,array_agg(DISTINCT i.wear ORDER BY i.wear) AS wears,
   (SELECT jsonb_object_agg(x.k,x.icon) FROM (SELECT COALESCE(j.phase,'') AS k,min(j.icon_path) AS icon FROM inventory_items j WHERE j.catalog_key=i.catalog_key AND j.icon_path IS NOT NULL GROUP BY 1) x) AS icons
   FROM inventory_items i GROUP BY i.catalog_key,i.title,i.category ORDER BY i.title LIMIT 5000`);
  return rows;
 }

 /** S20-B: traders whose listings this person does not see: blocked by them, or who blocked them. */
 private async hiddenFrom(actor?:string){return new Set(actor?(await this.db.query<{id:string}>('SELECT blocked_id AS id FROM user_blocks WHERE blocker_id=$1 UNION SELECT blocker_id FROM user_blocks WHERE blocked_id=$1',[actor])).map(r=>r.id):[])}
 async market(actor?:string,category?:string,q?:string,onlyOwn=false){
  const titles=q?.trim()? (await this.seenItems()).filter(x=>Number.isFinite(searchScore(x.title,q.slice(0,100)))).map(x=>x.title):null;
  const rows=await this.db.query<Listing>(MARKET_SELECT+` AND ($1::text IS NULL OR i.category=$1) AND ($2::text[] IS NULL OR i.title=ANY($2::text[])) ORDER BY i.price_known DESC,i.price_minor ASC,i.id LIMIT 100`,[category||null,titles]);
  const mine=actor?await this.db.query<Asset>(`SELECT i.* FROM valued_inventory_items i WHERE owner_id=$1 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id)`,[actor]):[];
  // Your own listings are shown too (marked `mine`), so you can see how your skin appears on the Market. You cannot offer on them.
  const hidden=await this.hiddenFrom(actor);
  return rows.filter(x=>!hidden.has(String(x.owner_id))).map(x=>{const own=x.owner_id===actor;return {...x,mine:own,accepts_items_i_own:!own&&includeWants(x,mine)}}).filter(x=>!onlyOwn||x.accepts_items_i_own);
 }
 private shop:{at:number;data:Promise<{total:number;items:Row[]}>}|null=null;
 /** Landing: the most valuable skins on the Market, varied. One query a minute for everybody. */
 publicListings(){
  if(!this.shop||Date.now()-this.shop.at>60_000){
   const read=async()=>{await this.index.ready();const rows=this.index.by('value-high');
    const seen=new Set<string>(),per:Record<string,number>={};
    const one=rows.filter(x=>x.price_known!==false&&x.price_minor>0&&!seen.has(x.title)&&(per[x.category]??0)<4&&!!seen.add(x.title)&&!!(per[x.category]=(per[x.category]??0)+1)).slice(0,12);
    return {total:rows.length,items:one.map(x=>({listing_id:x.listing_id,title:x.title,category:x.category,wear:x.wear,phase:x.phase,price_minor:x.price_minor,icon_path:x.icon_path??null,rarity_color:x.rarity_color??null,catalog_key:x.catalog_key}))}};
   const data=read();data.catch(()=>{this.shop=null});this.shop={at:Date.now(),data};
  }
  return this.shop.data;
 }
 private readonly visitorPages=new Map<string,{at:number;data:Promise<Row>}>();
 /** S20-E (Marc): the whole Market without signing in, never who has each skin. The same question is answered from
  * memory for 30 s, so visitors and link previews do not reach the database every time. */
 publicMarket(f:MarketQueryDto){
  if(f.owner!==undefined||f.acceptsOwn)fail(401,'AUTH_REQUIRED','Sign in to see traders');
  const key=JSON.stringify(f),now=Date.now(),hit=this.visitorPages.get(key);
  if(hit&&now-hit.at<30_000)return hit.data;
  for(const [k,v] of this.visitorPages)if(now-v.at>=30_000||this.visitorPages.size>=200)this.visitorPages.delete(k);
  const data=this.marketPage(undefined,f).then(p=>({...p,items:p.items.map(x=>publicListing(x as unknown as Record<string,unknown>))} as Row));
  this.visitorPages.set(key,{at:now,data});data.catch(()=>this.visitorPages.delete(key));
  return data;
 }
 private skinGroups:{at:number;data:Promise<ReturnType<typeof groupSkins>>}|null=null;
 /** S26-S: every listed skin, grouped. Once a minute for everybody. */
 private groups(){
  if(!this.skinGroups||Date.now()-this.skinGroups.at>(this.seenFor?60_000:0)){const data=this.index.ready().then(()=>groupSkins(this.index.by('value-low')));this.skinGroups={at:Date.now(),data};data.catch(()=>{this.skinGroups=null})}
  return this.skinGroups.data;
 }
 async publicSkins(){return {items:skinList(await this.groups())}}
 async publicSkin(slug:string){const page=skinPage(await this.groups(),slug);if(!page)fail(404,'NOT_FOUND','Unknown skin');return page!}
 async publicListing(id:string){
  const [row]=await this.db.query<Listing>(MARKET_SELECT+' AND l.id=$1',[id]);
  if(!row)fail(404,'NOT_FOUND','This listing is no longer available');
  return publicListing(row as unknown as Record<string,unknown>);
 }
 /** S06-M: one listing by its link, with the same rules as the Market. */
 async listing(actor:string,id:string){
  const [row]=await this.db.query<Listing>(MARKET_SELECT+' AND l.id=$1',[id]);
  if(!row||(await this.hiddenFrom(actor)).has(String(row.owner_id)))fail(404,'NOT_FOUND','This listing is no longer available');
  const mine=await this.db.query<Asset>(`SELECT i.* FROM valued_inventory_items i WHERE owner_id=$1 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations r WHERE r.asset_id=i.id)`,[actor]),own=row!.owner_id===actor;
  return {...row!,mine:own,accepts_items_i_own:!own&&includeWants(row!,mine)};
 }
 private readonly found=new Map<string,Found>();private foundVersion=-1;
 /** S10-J: one page of the Market. Filters, search and sort cover every active listing (S26-A: over market-index.ts), then the
  * page is read from the database, so what was sold or reserved a moment ago is never shown. Category counts ignore the
  * category filter, so the rail shows what each tab holds. */
 async marketPage(actor:string|undefined,f:MarketQueryDto){
  const [hidden]=await Promise.all([this.hiddenFrom(actor),this.index.ready()]);
  const readMine=()=>actor?this.ownedBy(actor):Promise.resolve([]);
  let mine:Mine[]|null=null,found:Found|undefined;
  const {cursor,limit,...what}=f,rows=this.index.by(f.sort);
  if(!hidden.size&&!f.acceptsOwn&&!(f.hideMine&&actor)){
   // The same question from anybody has the same answer until a listing changes.
   if(this.foundVersion!==this.index.version||this.found.size>=200){this.found.clear();this.foundVersion=this.index.version}
   const key=(actor?'1':'0')+JSON.stringify(what);found=this.found.get(key);
   if(!found)this.found.set(key,found=findListings(rows,f,!!actor));
  }else{
   if(f.acceptsOwn)mine=await readMine();
   found=findListings(rows,f,!!actor,x=>!hidden.has(x.owner_id)&&!(f.hideMine&&x.owner_id===actor)&&(!f.acceptsOwn||(x.owner_id!==actor&&includeWants(x,mine!))));
  }
  const {ids:all,counts,icons,weapons,skins}=found,slice=all.slice(cursor,cursor+limit);
  const [full,own]=await Promise.all([slice.length?this.db.query<Listing&{listed_at:string}>(MARKET_SELECT.replace(' FROM listings l',',l.created_at AS listed_at FROM listings l')+' AND l.id=ANY($1::text[])',[slice.map(x=>x.listing_id)]):[],mine??(slice.length?readMine():[])]);
  const byId=new Map(full.map(x=>[x.listing_id,x])),items=slice.flatMap(x=>{const r=byId.get(x.listing_id);if(!r)return [];const isMine=r.owner_id===actor;return [{...r,mine:isMine,accepts_items_i_own:!isMine&&includeWants(r,own)}]});
  return {items,total:all.length,counts,icons,weapons,skins,nextCursor:cursor+slice.length<all.length?String(cursor+slice.length):null,truncated:false};
 }
 private async assets(q:SQL,owner:string,ids:string[],lock=true){
  if(!ids.length||new Set(ids).size!==ids.length)fail(422,'INVALID_ASSETS','Select distinct assets');
  const rows=await q.query<Asset>(`SELECT i.* FROM inventory_items i WHERE id=ANY($1::text[]) ORDER BY id ${lock?'FOR UPDATE':''}`,[ids]);
  if(rows.length!==ids.length||rows.some(r=>r.owner_id!==owner||!r.tradable))fail(422,'ASSET_UNAVAILABLE','Asset is unavailable or not owned by the correct participant');
  const usable=await q.query(`SELECT i.id FROM valued_inventory_items i WHERE i.id=ANY($1::text[]) AND ${eligible}`,[ids]);if(usable.length!==ids.length)fail(422,'ASSET_UNAVAILABLE','Steam inventory needs a fresh successful sync');
  return rows;
 }
 async createListing(actor:string,dto:ListingDto){return this.db.transaction(async q=>{
  await assertCanTrade(q,actor);await assertTradeReady(q,actor);
  const [asset]=await this.assets(q,actor,[dto.assetId]);if(!asset)fail(422,'ASSET_UNAVAILABLE','Asset missing');
  if((await q.query('SELECT asset_id FROM trade_reservations WHERE asset_id=$1',[asset.id])).length)fail(409,'ASSET_RESERVED','Asset belongs to an existing agreement');
  const w=dto.wants,id=uuid();const [listing]=await q.query(`INSERT INTO listings(id,owner_id,asset_id,wanted_kind,wanted_category,wanted_title,wanted_min_minor,wanted_max_minor,status,ask_margin_pct,max_discount_pct,ask_minor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'active',$9,$10,$11) ON CONFLICT(asset_id) DO UPDATE SET wanted_kind=EXCLUDED.wanted_kind,wanted_category=EXCLUDED.wanted_category,wanted_title=EXCLUDED.wanted_title,wanted_min_minor=EXCLUDED.wanted_min_minor,wanted_max_minor=EXCLUDED.wanted_max_minor,status='active',ask_margin_pct=EXCLUDED.ask_margin_pct,max_discount_pct=EXCLUDED.max_discount_pct,ask_minor=EXCLUDED.ask_minor RETURNING *`,[id,actor,asset.id,w.kind,w.kind==='category'?w.category:null,w.kind==='item'?w.title:null,w.kind==='range'?w.minMinor:null,w.kind==='range'?w.maxMinor:null,dto.marginPct??8,dto.maxDiscountPct??null,dto.askMinor??null]);
  await q.query('UPDATE inventory_items SET listed=true WHERE id=$1 AND owner_id=$2',[asset.id,actor]);return listing;
 })}
 /** S10-E: one listing per asset, each in its own transaction, so one locked or reserved skin does not stop the rest.
  * Account-level refusals (restriction, missing Trade URL) are not per-skin: they stop the whole request. */
 async createListings(actor:string,dto:BulkListingDto){return this.db.transaction(async q=>{
  // S25-A: up to 1000 skins, so it works on the whole set instead of one transaction per skin. Same checks as createListing.
  await assertCanTrade(q,actor);await assertTradeReady(q,actor);
  const ids=[...dto.assetIds],w=dto.wants;
  await q.query('SELECT id FROM inventory_items WHERE id=ANY($1::text[]) AND owner_id=$2 ORDER BY id FOR UPDATE',[ids,actor]);
  const usable=new Set((await q.query<{id:string}>(`SELECT i.id FROM valued_inventory_items i WHERE i.id=ANY($1::text[]) AND i.owner_id=$2 AND ${eligible}`,[ids,actor])).map(r=>r.id));
  const reserved=new Set((await q.query<{asset_id:string}>('SELECT asset_id FROM trade_reservations WHERE asset_id=ANY($1::text[])',[ids])).map(r=>r.asset_id));
  const listed=ids.filter(id=>usable.has(id)&&!reserved.has(id)),skipped=ids.filter(id=>!usable.has(id)||reserved.has(id)).map(assetId=>({assetId,code:usable.has(assetId)?'ASSET_RESERVED':'ASSET_UNAVAILABLE'}));
  if(listed.length){
   await q.query(`INSERT INTO listings(id,owner_id,asset_id,wanted_kind,wanted_category,wanted_title,wanted_min_minor,wanted_max_minor,status,ask_margin_pct,max_discount_pct)
     SELECT x.id,$1,x.asset_id,$4,$5,$6,$7::int,$8::int,'active',$9::numeric,$10::numeric FROM unnest($2::text[],$3::text[]) AS x(id,asset_id)
     ON CONFLICT(asset_id) DO UPDATE SET wanted_kind=CASE WHEN $11::boolean AND listings.status='active' THEN listings.wanted_kind ELSE EXCLUDED.wanted_kind END,wanted_category=CASE WHEN $11::boolean AND listings.status='active' THEN listings.wanted_category ELSE EXCLUDED.wanted_category END,wanted_title=CASE WHEN $11::boolean AND listings.status='active' THEN listings.wanted_title ELSE EXCLUDED.wanted_title END,wanted_min_minor=CASE WHEN $11::boolean AND listings.status='active' THEN listings.wanted_min_minor ELSE EXCLUDED.wanted_min_minor END,wanted_max_minor=CASE WHEN $11::boolean AND listings.status='active' THEN listings.wanted_max_minor ELSE EXCLUDED.wanted_max_minor END,
     status='active',ask_margin_pct=EXCLUDED.ask_margin_pct,max_discount_pct=CASE WHEN $12::boolean AND listings.status='active' THEN listings.max_discount_pct ELSE EXCLUDED.max_discount_pct END,
     ask_minor=CASE WHEN listings.status='active' THEN listings.ask_minor END`,
    [actor,listed.map(()=>uuid()),listed,w.kind,w.kind==='category'?w.category:null,w.kind==='item'?w.title:null,w.kind==='range'?w.minMinor:null,w.kind==='range'?w.maxMinor:null,dto.marginPct??8,dto.maxDiscountPct??null,dto.keep?.includes('wants')??false,dto.keep?.includes('discount')??false]);
   await q.query('UPDATE inventory_items SET listed=true WHERE id=ANY($1::text[]) AND owner_id=$2',[listed,actor]);
  }
  return {listed,skipped};
 })}
 /** S25-A: takes many skins off the Market at once. Skins that are not listed are ignored. */
 async closeListings(actor:string,ids:string[]){return this.db.transaction(async q=>{
  await q.query('SELECT id FROM inventory_items WHERE id=ANY($1::text[]) AND owner_id=$2 ORDER BY id FOR UPDATE',[ids,actor]);
  const closed=await q.query<{asset_id:string}>("UPDATE listings SET status='closed' WHERE asset_id=ANY($1::text[]) AND owner_id=$2 AND status='active' RETURNING asset_id",[ids,actor]);
  await q.query('UPDATE inventory_items SET listed=false WHERE id=ANY($1::text[]) AND owner_id=$2',[closed.map(r=>r.asset_id),actor]);
  return {closed:closed.map(r=>r.asset_id)};
 })}
 /** S06-A: defaults for new listings; +8 % and no minimum until the player changes them. */
 async settings(actor:string){
  const [row]=await this.db.query<{m:number;d:number|null}>('SELECT default_margin_pct::float8 AS m,default_max_discount_pct::float8 AS d FROM user_settings WHERE user_id=$1',[actor]);
  return {defaultMarginPct:row?Number(row.m):8,defaultMaxDiscountPct:row?.d==null?null:Number(row.d)};
 }
 async saveSettings(actor:string,dto:SettingsDto){
  await this.db.query(`INSERT INTO user_settings(user_id,default_margin_pct,default_max_discount_pct,updated_at) VALUES($1,$2,$3,now())
   ON CONFLICT(user_id) DO UPDATE SET default_margin_pct=EXCLUDED.default_margin_pct,default_max_discount_pct=EXCLUDED.default_max_discount_pct,updated_at=now()`,[actor,dto.defaultMarginPct,dto.defaultMaxDiscountPct]);
  return this.settings(actor);
 }
 async hideListing(actor:string,id:string){return this.db.transaction(async q=>{
  const [existing]=await q.query<{asset_id:string}>('SELECT asset_id FROM listings WHERE id=$1 AND owner_id=$2',[id,actor]);if(!existing)fail(404,'NOT_FOUND','Listing not found');
  // Asset first, listing second: same order as createListing and sync.
  await q.query('SELECT id FROM inventory_items WHERE id=$1 AND owner_id=$2 FOR UPDATE',[existing.asset_id,actor]);
  const [listing]=await q.query('UPDATE listings SET status=$1 WHERE id=$2 AND owner_id=$3 RETURNING asset_id',['closed',id,actor]);if(!listing)fail(404,'NOT_FOUND','Listing not found');
  await q.query('UPDATE inventory_items SET listed=false WHERE id=$1 AND owner_id=$2',[listing.asset_id,actor]);return {id,status:'closed'};
 })}

 private async validateRequestAssets(q:SQL,actor:string,ids:string[]){if(!ids.length)return;await this.assets(q,actor,ids);if((await q.query('SELECT asset_id FROM trade_reservations WHERE asset_id=ANY($1::text[])',[ids])).length)fail(409,'ASSET_RESERVED','An offered request item is already reserved');}
 /** S26-AW (Marc): nobody can ask for a skin in a condition it does not have. */
 private assertExists(dto:RequestIn){if(dto.target.kind!=='skin')return;
  for(const x of [{title:dto.target.title,wear:dto.wear,maxFloat:dto.maxFloat},...(dto.alsoWant??[])]){const why=unobtainable(x);if(why)fail(422,'CONDITION_DOES_NOT_EXIST',why)}}
 async createRequest(actor:string,dto:RequestIn){this.assertExists(dto);return this.db.transaction(async q=>{
  await assertCanTrade(q,actor);await assertTradeReady(q,actor);
  await q.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[actor]);
  const [active]=await q.query<{n:number}>('SELECT count(*)::int AS n FROM requests WHERE owner_id=$1 AND active',[actor]);
  if(Number(active?.n)>=MAX_ACTIVE_REQUESTS)fail(409,'TOO_MANY_REQUESTS',`You already have ${MAX_ACTIVE_REQUESTS} active requests. Pause or edit one first.`);
  await this.validateRequestAssets(q,actor,dto.offeredAssetIds);const id=uuid(),t=dto.target;
  const [request]=await q.query('INSERT INTO requests(id,owner_id,target_kind,target_category,target_title,wear,phase,max_float,tolerance) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[id,actor,t.kind,t.kind==='category'?t.category:null,t.kind==='skin'?t.title:null,dto.wear,dto.phase,dto.maxFloat,dto.tolerance]);
  for(const a of dto.offeredAssetIds)await q.query('INSERT INTO request_assets(request_id,asset_id) VALUES($1,$2)',[id,a]);await saveAlsoWant(q,id,dto.alsoWant??[]);return {...request,offeredAssetIds:dto.offeredAssetIds,also_want:dto.alsoWant??[]};
 })}
 /** S06-I: the picture and rarity of each wanted skin, from any synced copy of it (the phase's own picture when known). */
 private async withPictures<T extends Row>(rows:T[]):Promise<T[]>{
  const also=(r:T)=>(Array.isArray(r.also_want)?r.also_want:[]) as {title:string;phase:string|null}[];
  const titles=[...new Set(rows.flatMap(r=>[r.target_title,...also(r).map(x=>x.title)]).filter(Boolean).map(t=>String(t).toLowerCase()))];
  if(!titles.length)return rows;
  const found=await this.db.query<{title:string;phase:string;icon:string;rarity:string|null}>(`SELECT lower(title) AS title,COALESCE(phase,'') AS phase,min(icon_path) AS icon,min(rarity_color) AS rarity FROM inventory_items WHERE lower(title)=ANY($1::text[]) AND icon_path IS NOT NULL GROUP BY 1,2`,[titles]);
  // A known phase without its own picture stays without one: another phase's picture would mislead.
  const art=(title:unknown,phase:unknown)=>{const same=found.filter(x=>x.title===String(title).toLowerCase()),own=same.find(x=>x.phase===(phase??''))??(phase?undefined:same[0]);const known=catalogItem(String(title)),icons=known?.icons??{};
   return {icon_path:own?.icon??icons[String(phase??'')]??(phase?null:Object.values(icons)[0]??null),rarity_color:(own??same[0])?.rarity??known?.rarity_color??null}};
  return rows.map(r=>({...r,...(r.target_title?{target_icon:art(r.target_title,r.phase).icon_path,target_rarity:art(r.target_title,r.phase).rarity_color,target_wears:wearsOf(String(r.target_title))}:{}),also_want:also(r).map(x=>({...x,...art(x.title,x.phase),wears:wearsOf(x.title)}))}));
 }
 async deleteRequest(actor:string,id:string){const [row]=await this.db.query('DELETE FROM requests WHERE id=$1 AND owner_id=$2 RETURNING id',[id,actor]);if(!row)fail(404,'NOT_FOUND','Request not found');return {id,deleted:true}}
 async requests(actor:string){return this.withPictures(await this.db.query('SELECT r.*, ARRAY(SELECT asset_id FROM request_assets WHERE request_id=r.id ORDER BY asset_id) AS offered_asset_ids,'+ALSO_WANT+' FROM requests r WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100',[actor]))}
 async community(actor:string){
  const mine=await this.db.query<Asset>(`SELECT i.* FROM valued_inventory_items i WHERE owner_id=$1 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations res WHERE res.asset_id=i.id)`,[actor]);
  const requests=await this.withPictures(await this.db.query(`SELECT r.*,u.display_name AS owner_name,u.avatar_hash AS owner_avatar,(SELECT count(*)::int FROM request_assets a WHERE a.request_id=r.id) AS offered_count,${ALSO_WANT} FROM requests r JOIN users u ON u.id=r.owner_id WHERE r.active AND r.owner_id<>$1 AND NOT ${BLOCKED_PAIR('$1','r.owner_id')} AND NOT ${RESTRICTED_NOW('r.owner_id')} ORDER BY r.created_at DESC LIMIT 100`,[actor]));
  // One query for every request's items (it was one per request).
  const offers=requests.length?await this.db.query<Asset&{request_id:string}>(`SELECT i.*,a.request_id FROM request_assets a JOIN requests r ON r.id=a.request_id JOIN valued_inventory_items i ON i.id=a.asset_id AND i.owner_id=r.owner_id WHERE a.request_id=ANY($1::text[]) AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations res WHERE res.asset_id=i.id)`,[requests.map(r=>r.id)]):[];
  const byRequest=new Map<string,Asset[]>();for(const {request_id,...x} of offers){const list=byRequest.get(request_id);if(list)list.push(x as Asset);else byRequest.set(request_id,[x as Asset])}
  return requests.map(r=>{const offered=byRequest.get(String(r.id))??[];const wanted=wantedOf(r);
   // S24-G: with several wanted skins, you can fulfil it only with one distinct item for each (fulfillAssetIds = that set).
   if(wanted.length>1){const pick=pickDistinct(wanted.map(w=>mine.filter(x=>fits(w,x)).sort((a,b)=>b.price_minor-a.price_minor)));const have=pick.filter(Boolean).length;
    return {...r,offeredAssets:offered,canFulfill:have===wanted.length&&offered.length===Number(r.offered_count),openRequest:Number(r.offered_count)===0,offerUnavailable:offered.length!==Number(r.offered_count),fulfillAssetIds:have===wanted.length?pick.map(x=>x!.id):[],fulfillAll:true,fulfilledCount:have,wantedCount:wanted.length}}
   const fulfill=mine.filter(x=>(!r.target_category||x.category===r.target_category)&&(!r.target_title||x.title.toLowerCase()===String(r.target_title).toLowerCase())&&(!r.wear||x.wear===r.wear)&&(!r.phase||x.phase===r.phase)&&(x.float===null?Number(r.max_float)===1:Number(x.float)<=Number(r.max_float)));return {...r,offeredAssets:offered,canFulfill:fulfill.length>0&&offered.length===Number(r.offered_count),openRequest:Number(r.offered_count)===0,offerUnavailable:offered.length!==Number(r.offered_count),fulfillAssetIds:fulfill.map(x=>x.id)}});
 }
 async editRequest(actor:string,id:string,dto:RequestIn){this.assertExists(dto);return this.db.transaction(async q=>{await assertCanTrade(q,actor);await assertTradeReady(q,actor);const locked=await q.query('SELECT id FROM requests WHERE id=$1 AND owner_id=$2 FOR UPDATE',[id,actor]);if(!locked.length)fail(404,'NOT_FOUND','Request not found');await this.validateRequestAssets(q,actor,dto.offeredAssetIds);const t=dto.target;const [request]=await q.query('UPDATE requests SET target_kind=$1,target_category=$2,target_title=$3,wear=$4,phase=$5,max_float=$6,tolerance=$7,alerts_from=now() WHERE id=$8 AND owner_id=$9 RETURNING *',[t.kind,t.kind==='category'?t.category:null,t.kind==='skin'?t.title:null,dto.wear,dto.phase,dto.maxFloat,dto.tolerance,id,actor]);await q.query('DELETE FROM request_assets WHERE request_id=$1',[id]);for(const a of dto.offeredAssetIds)await q.query('INSERT INTO request_assets(request_id,asset_id) VALUES($1,$2)',[id,a]);await saveAlsoWant(q,id,dto.alsoWant??[]);return {...request,offeredAssetIds:dto.offeredAssetIds,also_want:dto.alsoWant??[]}})}
 async setRequestActive(actor:string,id:string,active:boolean){if(active){await assertCanTrade(this.db,actor);await assertTradeReady(this.db,actor);}const [row]=await this.db.query('UPDATE requests SET active=$1,alerts_from=now() WHERE id=$2 AND owner_id=$3 RETURNING *',[active,id,actor]);if(!row)fail(404,'NOT_FOUND','Request not found');return row}
 /**
  * S24-G: a request that wants several skins is matched against traders, not single listings. For each trader the
  * best set of distinct listings covering every wanted skin is chosen (closest total to the offered value, or the
  * cheapest when nothing is offered). Traders who have only some of them are near matches.
  */
 private async bundleMatches(actor:string,r:Row,wanted:Wanted[],offered:Asset[],value:number,open:boolean,offerUnavailable:boolean){
  const base={offeredValueMinor:value,openRequest:open,matches:[],nearMatches:[],offerUnavailable,valuationUnavailable:false,bundles:[] as Bundle[],nearBundles:[] as Bundle[]};
  if(!r.active||offerUnavailable)return base;
  if(!open&&(offered.some(a=>a.price_known===false)||!value))return {...base,valuationUnavailable:true};
  const pools=await Promise.all(wanted.map(w=>this.db.query<Listing>(MARKET_SELECT+` ${open?'':'AND i.price_known'} AND i.owner_id<>$1 AND NOT ${BLOCKED_PAIR('$1','i.owner_id')} AND lower(i.title)=lower($2) AND ($3::text IS NULL OR i.wear=$3) AND ($4::text IS NULL OR i.phase=$4) AND (i.float<=$5 OR (i.float IS NULL AND $5=1)) ORDER BY i.price_minor,i.id LIMIT 300`,[actor,w.title,w.wear,w.phase,w.max_float])));
  const owners=new Map<string,Listing[][]>();
  pools.forEach((pool,k)=>{for(const x of pool){const o=String(x.owner_id);if(!owners.has(o))owners.set(o,wanted.map(()=>[]));owners.get(o)![k]!.push(x)}});
  const bundles:Bundle[]=[];
  for(const per of owners.values()){
   const choice=bestBundle(per.map(c=>c.slice(0,6)),open?null:value);
   const items=choice.filter((x):x is Listing=>!!x);if(!items.length)continue;
   const total=items.reduce((n,x)=>n+x.price_minor,0),delta=total-value;
   bundles.push({ownerId:String(items[0]!.owner_id),ownerName:String((items[0] as {owner_name?:string}).owner_name??''),items,valueMinor:total,deltaMinor:open?0:delta,deltaPercentage:open||!value?0:delta*100/value,covered:items.length,wanted:wanted.length,complete:items.length===wanted.length,twoWayMatch:!open&&items.every(x=>includeWants(x,offered))});
  }
  const fitsValue=(b:Bundle)=>open||Math.abs(b.deltaMinor)*100<=value*Number(r.tolerance);
  const order=(a:Bundle,b:Bundle)=>b.covered-a.covered||Math.abs(a.deltaMinor)-Math.abs(b.deltaMinor)||a.valueMinor-b.valueMinor;
  return {...base,bundles:bundles.filter(b=>b.complete&&fitsValue(b)).sort(order).slice(0,30),nearBundles:bundles.filter(b=>!(b.complete&&fitsValue(b))).sort(order).slice(0,10)};
 }
 async matches(actor:string,id:string){
  const [r]=await this.db.query(`SELECT r.*,${ALSO_WANT} FROM requests r WHERE id=$1 AND owner_id=$2`,[id,actor]);if(!r)fail(404,'NOT_FOUND','Request not found');
  const offered=await this.db.query<Asset>(`SELECT i.* FROM request_assets a JOIN valued_inventory_items i ON i.id=a.asset_id WHERE a.request_id=$1 AND i.owner_id=$2 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM trade_reservations res WHERE res.asset_id=i.id)`,[id,actor]);
  const value=offered.reduce((n,x)=>n+x.price_minor,0);const [count]=await this.db.query('SELECT count(*)::int AS count FROM request_assets WHERE request_id=$1',[id]);const offerUnavailable=offered.length!==Number(count?.count);
  const wanted=wantedOf(r);
  if(wanted.length>1)return this.bundleMatches(actor,r,wanted,offered,value,!Number(count?.count),offerUnavailable);
  // S24-C: nothing offered: every listing of the wanted skin is a match; the other side proposes what it wants in return.
  if(!Number(count?.count)){
   if(!r.active)return {matches:[],nearMatches:[],offeredValueMinor:0,openRequest:true,offerUnavailable:false};
   const open=await this.db.query<Listing>(MARKET_SELECT+` AND i.owner_id<>$1 AND NOT ${BLOCKED_PAIR('$1','i.owner_id')} AND ($2::text IS NULL OR i.category=$2) AND ($3::text IS NULL OR lower(i.title)=lower($3)) AND ($4::text IS NULL OR i.wear=$4) AND ($5::text IS NULL OR i.phase=$5) AND (i.float<=$6 OR (i.float IS NULL AND $6=1)) ORDER BY i.price_known DESC,i.price_minor ASC,i.id LIMIT 30`,[actor,r.target_category,r.target_title,r.wear,r.phase,r.max_float]);
   return {offeredValueMinor:0,openRequest:true,matches:open.map(x=>({...x,deltaMinor:0,deltaPercentage:0,twoWayMatch:false})),nearMatches:[],offerUnavailable:false};
  }const valuationUnavailable=offered.some(a=>a.price_known===false);if(!value||!r.active||offerUnavailable||valuationUnavailable)return {matches:[],nearMatches:[],offeredValueMinor:value,offerUnavailable,valuationUnavailable};
  const rows=await this.db.query<Listing>(MARKET_SELECT+` AND i.price_known AND i.owner_id<>$1 AND NOT ${BLOCKED_PAIR('$1','i.owner_id')} AND ($2::text IS NULL OR i.category=$2) AND ($3::text IS NULL OR lower(i.title)=lower($3)) AND ($4::text IS NULL OR i.wear=$4) AND ($5::text IS NULL OR i.phase=$5) AND (i.float<=$6 OR (i.float IS NULL AND $6=1)) ORDER BY abs(i.price_minor-$7),i.id LIMIT 100`,[actor,r.target_category,r.target_title,r.wear,r.phase,r.max_float,value]);
  const all=rows.map(x=>({...x,deltaMinor:x.price_minor-value,deltaPercentage:(x.price_minor-value)*100/value,twoWayMatch:includeWants(x,offered)}));
  const fits=(x:typeof all[number])=>Math.abs(x.deltaMinor)*100<=value*Number(r.tolerance);
  return {offeredValueMinor:value,matches:all.filter(fits).slice(0,30),nearMatches:all.filter(x=>!fits(x)).slice(0,10),offerUnavailable:false};
 }
 private async load(q:SQL,id:string,actor:string,lock=false):Promise<Trade>{
  // Membership is part of the query, preventing object enumeration and IDOR.
  const [r]=await q.query(`SELECT * FROM trades WHERE id=$1 AND (initiator_id=$2 OR recipient_id=$2) ${lock?'FOR UPDATE':''}`,[id,actor]);if(!r)fail(404,'NOT_FOUND','Trade not found');
  const [rev]=await q.query('SELECT proposer_id FROM trade_revisions WHERE trade_id=$1 AND revision=$2',[id,r.current_revision]);if(!rev)fail(500,'DATA_INTEGRITY','Missing trade revision');
  const a=await q.query('SELECT asset_id,side FROM revision_assets WHERE trade_id=$1 AND revision=$2 ORDER BY asset_id',[id,r.current_revision]);
  return {id:String(r.id),initiatorId:String(r.initiator_id),recipientId:String(r.recipient_id),status:r.status as TradeStatus,version:Number(r.version),acceptedRevision:r.accepted_revision==null?null:Number(r.accepted_revision),revision:{number:Number(r.current_revision),proposerId:String(rev.proposer_id),offeredAssetIds:a.filter(x=>x.side==='offered').map(x=>String(x.asset_id)),requestedAssetIds:a.filter(x=>x.side==='requested').map(x=>String(x.asset_id))},steamOfferId:r.steam_offer_id?String(r.steam_offer_id):null,protectedUntil:timestamp(r.protected_until),steamVerification:r.steam_verification as Trade['steamVerification'],lastSteamObservationAt:timestamp(r.last_steam_observation_at),steamOutcome:r.steam_outcome as Trade['steamOutcome'],senderId:r.steam_sender_id?String(r.steam_sender_id):null,senderAt:timestamp(r.steam_sender_at),closureRequest:r.closure_requested_by?{requestedBy:String(r.closure_requested_by),requestedAt:timestamp(r.closure_requested_at)!,canFinishAt:new Date(Date.parse(timestamp(r.closure_requested_at)!)+CLOSURE_WAIT_MS).toISOString()}:null};
 }
 private async validateTradeAssets(q:SQL,t:Trade){
  // All asset rows locked in deterministic order to avoid concurrent agreement races.
  const ids=[...t.revision.offeredAssetIds,...t.revision.requestedAssetIds].sort();
  const rows=await q.query<Asset>('SELECT * FROM inventory_items WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[ids]);
  if(rows.length!==ids.length||rows.some(x=>!x.tradable||x.owner_id!==(t.revision.offeredAssetIds.includes(x.id)?t.initiatorId:t.recipientId)))fail(422,'ASSET_UNAVAILABLE','An agreed item is missing, locked or belongs to the wrong trader');
  const usable=await q.query(`SELECT i.id FROM valued_inventory_items i WHERE i.id=ANY($1::text[]) AND ${eligible}`,[ids]);if(usable.length!==ids.length)fail(422,'ASSET_UNAVAILABLE','Steam inventory needs a fresh successful sync');
  const reserved=await q.query('SELECT asset_id FROM trade_reservations WHERE asset_id=ANY($1::text[]) AND trade_id<>$2',[ids,t.id]);if(reserved.length)fail(409,'ASSET_RESERVED','An item is already reserved in another agreement');return q.query<Asset>('SELECT * FROM valued_inventory_items WHERE id=ANY($1::text[]) ORDER BY id',[ids]);
 }
 private async appendRevision(q:SQL,t:Trade,assets:Asset[]){
  await q.query('INSERT INTO trade_revisions(trade_id,revision,proposer_id) VALUES($1,$2,$3)',[t.id,t.revision.number,t.revision.proposerId]);
  for(const a of assets)await q.query('INSERT INTO revision_assets(trade_id,revision,asset_id,side,snapshot_owner_id,snapshot_title,snapshot_price_minor,snapshot_price_source,snapshot_price_observed_at,snapshot_wear,snapshot_float,snapshot_phase,snapshot_paint_seed,snapshot_paint_index,snapshot_float_source,snapshot_seed_source,snapshot_finish_source,snapshot_stickers,snapshot_attachments) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19::jsonb)',[t.id,t.revision.number,a.id,t.revision.offeredAssetIds.includes(a.id)?'offered':'requested',a.owner_id,a.title,a.price_minor,a.price_source??null,a.price_observed_at??null,a.wear,a.float,a.phase,a.paint_seed??null,a.paint_index??null,a.float_source??null,a.seed_source??null,a.finish_source??null,a.stickers?JSON.stringify(a.stickers):null,a.attachments?JSON.stringify(a.attachments):null]);
 }
 /** S06-M: a notification says who did what, and nobody is notified of what they just did themselves. {0} is the actor's name. */
 private async event(q:SQL,t:Trade,actor:string|null,kind:string,message:string,extra:Record<string,unknown>={}){
  if(actor&&message.includes('{0}')){const [u]=await q.query<{display_name:string}>('SELECT display_name FROM users WHERE id=$1',[actor]);message=message.replace('{0}',()=>u?.display_name??'The other trader')}
  const eid=uuid();await q.query('INSERT INTO trade_events(id,trade_id,actor_id,status,kind,payload) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[eid,t.id,actor,t.status,kind,JSON.stringify({...extra,version:t.version,revision:t.revision.number})]);
  for(const uid of [t.initiatorId,t.recipientId])if(uid!==actor)await q.query('INSERT INTO notifications(id,user_id,trade_id,event_id,kind,message) VALUES($1,$2,$3,$4,$5,$6)',[uuid(),uid,t.id,eid,kind,message]);
 }
 // Serialize lifecycle writes before any individual trade or asset row locks.
 // PostgreSQL reservation uniqueness is still the final invariant. A short global
 // writer gate is deliberately simple for MVP; replace with a scalable strategy
 // after testing concurrent multi-connection workloads.
 private async lockTradeWrites(q:SQL){await q.exec('LOCK TABLE trades IN SHARE ROW EXCLUSIVE MODE')}
 private async closeCompetingOffers(q:SQL,winner:Trade){
  const ids=[...winner.revision.offeredAssetIds,...winner.revision.requestedAssetIds];
  const competing=await q.query(`SELECT DISTINCT t.id,t.initiator_id FROM trades t JOIN revision_assets a ON a.trade_id=t.id AND a.revision=t.current_revision WHERE t.id<>$1 AND t.status IN ('SENT','COUNTERED') AND a.asset_id=ANY($2::text[]) ORDER BY t.id`,[winner.id,ids]);
  for(const other of competing){
   const old=await this.load(q,String(other.id),String(other.initiator_id),true);
   const closed=supersedeTrade(old,old.version);
   await q.query("UPDATE trades SET status=$1,version=$2,updated_at=now() WHERE id=$3 AND version=$4",[closed.status,closed.version,closed.id,old.version]);
   await this.event(q,closed,null,'OFFER_SUPERSEDED','Offer closed: an item was committed to another agreement');
  }
 }
 async send(actor:string,dto:CreateTradeDto){return this.db.transaction(async q=>{
  await this.lockTradeWrites(q);
  if(!(await q.query('SELECT id FROM users WHERE id=$1',[dto.recipientId])).length)fail(404,'NOT_FOUND','Trader not found');
  await assertNotBlocked(q,actor,dto.recipientId);await assertCanTrade(q,actor,dto.recipientId);await assertTradeReady(q,actor,dto.recipientId);
  // S26-G (Marc, against spam): as many people as you like, but only so many offers waiting for the same person's answer.
  const [waiting]=await q.query<{n:number}>("SELECT count(*)::int AS n FROM trades WHERE initiator_id=$1 AND recipient_id=$2 AND status='SENT'",[actor,dto.recipientId]);
  if(waiting!.n>=MAX_UNANSWERED)fail(409,'TOO_MANY_UNANSWERED','This trader already has 5 offers from you waiting for an answer. Withdraw one or wait for a reply.');
  const t=createTrade({id:uuid(),initiatorId:actor,...dto}),assets=await this.validateTradeAssets(q,t);
  await q.query('INSERT INTO trades(id,initiator_id,recipient_id,status,version,current_revision) VALUES($1,$2,$3,$4,$5,$6)',[t.id,t.initiatorId,t.recipientId,t.status,t.version,t.revision.number]);await this.appendRevision(q,t,assets);await this.event(q,t,actor,'OFFER_SENT','{0} sent you an offer');return t;
 })}
 async listTrades(actor:string){
 // S06-F: the four most valuable skins of each side, so the list can show pictures instead of only a count.
 const preview=(side:'offered'|'requested')=>`(SELECT COALESCE(jsonb_agg(jsonb_build_object('title',x.snapshot_title,'phase',x.snapshot_phase,'catalog_key',x.catalog_key,'icon_path',x.icon_path,'rarity_color',x.rarity_color) ORDER BY x.snapshot_price_minor DESC,x.asset_id),'[]'::jsonb) FROM (SELECT a.asset_id,a.snapshot_title,a.snapshot_phase,a.snapshot_price_minor,i.catalog_key,i.icon_path,i.rarity_color FROM revision_assets a LEFT JOIN inventory_items i ON i.id=a.asset_id WHERE a.trade_id=t.id AND a.revision=t.current_revision AND a.side='${side}' ORDER BY a.snapshot_price_minor DESC,a.asset_id LIMIT 4) x) AS ${side}_preview`;
 return this.db.query(`SELECT t.*, COALESCE(t.steam_sender_id,t.initiator_id) AS sender_id, rev.proposer_id, u.display_name AS counterparty_name,u.avatar_hash AS counterparty_avatar,
 ${preview('offered')},${preview('requested')},
 (SELECT count(*)::int FROM revision_assets a WHERE a.trade_id=t.id AND a.revision=t.current_revision AND a.side='offered') AS offered_count,
 (SELECT jsonb_build_object('state',o.state,'observerId',o.observer_id,'offerId',o.steam_offer_id,'seenAt',o.seen_at) FROM steam_offer_observations o WHERE o.trade_id=t.id ORDER BY o.seen_at DESC,o.observer_id LIMIT 1) AS steam_seen,
 EXISTS(SELECT 1 FROM trade_events e WHERE e.trade_id=t.id AND e.kind IN ('STEAM_ACCEPTED_BY_BOTH','EXCHANGE_COMPLETED')) AS steam_accepted_both,
 EXISTS(SELECT 1 FROM trade_events e WHERE e.trade_id=t.id AND e.kind IN ('AGREEMENT_CANCELED','AGREEMENT_NOT_SENT')) AS canceled,
 ${SAID_DONE} AS said_done,
 (SELECT count(*)::int FROM revision_assets a WHERE a.trade_id=t.id AND a.revision=t.current_revision AND a.side='requested') AS requested_count,
 (SELECT CASE WHEN bool_or(a.snapshot_price_minor<=0) THEN NULL ELSE COALESCE(sum(a.snapshot_price_minor),0)::text END FROM revision_assets a WHERE a.trade_id=t.id AND a.revision=t.current_revision AND a.side='offered') AS offered_minor,
 (SELECT CASE WHEN bool_or(a.snapshot_price_minor<=0) THEN NULL ELSE COALESCE(sum(a.snapshot_price_minor),0)::text END FROM revision_assets a WHERE a.trade_id=t.id AND a.revision=t.current_revision AND a.side='requested') AS requested_minor,
 CASE WHEN t.status IN ('SENT','COUNTERED') THEN CASE WHEN rev.proposer_id=$1 THEN 'Waiting' ELSE 'Action needed' END WHEN t.closure_requested_by IS NOT NULL THEN CASE WHEN t.closure_requested_by<>$1 OR now()>=t.closure_requested_at+interval '48 hours' THEN 'Action needed' ELSE 'Waiting' END WHEN t.status='AGREED' AND COALESCE(t.steam_sender_id,t.initiator_id)=$1 AND t.steam_offer_id IS NULL AND NOT EXISTS(SELECT 1 FROM steam_offer_observations o WHERE o.trade_id=t.id) AND NOT $1=ANY(${SAID_DONE}) THEN 'Action needed' WHEN t.status IN ('AGREED','PENDING_ON_STEAM') AND cardinality(${SAID_DONE})=1 AND NOT $1=ANY(${SAID_DONE}) THEN 'Action needed' WHEN t.status IN ('AGREED','PENDING_ON_STEAM','TRADE_PROTECTION','MISMATCH') THEN 'On Steam' ELSE 'Completed' END AS tab FROM trades t JOIN trade_revisions rev ON rev.trade_id=t.id AND rev.revision=t.current_revision JOIN users u ON u.id=CASE WHEN t.initiator_id=$1 THEN t.recipient_id ELSE t.initiator_id END WHERE t.initiator_id=$1 OR t.recipient_id=$1 ORDER BY t.updated_at DESC LIMIT 100`,[actor])}
 async detail(actor:string,id:string){const t=await this.load(this.db,id,actor),history=await this.db.query('SELECT r.revision,r.proposer_id,a.side,a.asset_id,a.snapshot_title,a.snapshot_owner_id,a.snapshot_price_minor,a.snapshot_price_source,a.snapshot_price_observed_at,a.snapshot_wear,a.snapshot_float,a.snapshot_phase,a.snapshot_paint_seed,a.snapshot_paint_index,a.snapshot_float_source,a.snapshot_seed_source,a.snapshot_finish_source,a.snapshot_stickers,a.snapshot_attachments,i.icon_path,i.rarity_color,i.catalog_key FROM trade_revisions r JOIN revision_assets a ON a.trade_id=r.trade_id AND a.revision=r.revision LEFT JOIN inventory_items i ON i.id=a.asset_id WHERE r.trade_id=$1 ORDER BY r.revision,a.side,a.asset_id',[id]),events=await this.db.query('SELECT id,actor_id,status,kind,created_at,payload FROM trade_events WHERE trade_id=$1 ORDER BY created_at,id',[id]);const steamObservations=(await this.db.query('SELECT observer_id,steam_offer_id,state,seen_at FROM steam_offer_observations WHERE trade_id=$1 ORDER BY seen_at DESC,observer_id',[id])).map(o=>({observerId:String(o.observer_id),offerId:String(o.steam_offer_id),state:String(o.state),seenAt:timestamp(o.seen_at)!}));return {...t,history,events,steamObservations,verificationAvailable:false,closureCanFinishNow:Boolean(t.closureRequest&&(t.closureRequest.requestedBy!==actor||(await this.db.query<{ready:boolean}>("SELECT now() >= $1::timestamptz AS ready",[t.closureRequest.canFinishAt]))[0]?.ready))}}
 /**
  * S16-B (ADR-014 phase 3): sightings of a trade's Steam offer on the user's own Steam trade offers page, relayed by
  * the optional extension. Matched by trade code among the actor's own trades; recorded as a participant observation.
  * It never changes the trade status, never counts as Steam evidence and never affects reputation.
  */
 async observeSteam(actor:string,items:{code:string;offerId:string;state:string;seenAt:string}[]){
  const accepted:{code:string;offerId:string;state:string}[]=[],ignored:{code:string;offerId:string;state:string;reason:string}[]=[];
  for(const it of items){
   const key={code:it.code,offerId:it.offerId,state:it.state},seen=Date.parse(it.seenAt);
   if(!(seen<=Date.now()+60_000&&seen>=Date.now()-30*86_400_000)){ignored.push({...key,reason:'OUT_OF_RANGE'});continue}
   const rows=await this.db.query<{id:string}>(`SELECT id FROM trades WHERE (initiator_id=$1 OR recipient_id=$1)
     AND status IN ('AGREED','PENDING_ON_STEAM','TRADE_PROTECTION','MISMATCH','CLOSED_UNVERIFIED')
     AND 'ST-'||left(upper(regexp_replace(id,'[^A-Za-z0-9]','','g'))||'00000000',8)=$2`,[actor,it.code]);
   if(rows.length!==1){ignored.push({...key,reason:rows.length?'AMBIGUOUS':'UNKNOWN_TRADE'});continue}
   const reason=await this.db.transaction(async q=>{
    await this.lockTradeWrites(q);
    const t=await this.load(q,String(rows[0]!.id),actor,true);
    if(t.steamOfferId&&t.steamOfferId!==it.offerId)return 'OTHER_OFFER';
    const [prev]=await q.query('SELECT steam_offer_id,state,seen_at FROM steam_offer_observations WHERE trade_id=$1 AND observer_id=$2',[t.id,actor]);
    if(prev&&Date.parse(timestamp(prev.seen_at)!)>=seen)return null;
    // Steam offer ids are unique: one already reported in another trade cannot belong to this one.
    if((await q.query('SELECT 1 FROM trades WHERE steam_offer_id=$1 AND id<>$2',[it.offerId,t.id])).length)return 'OTHER_TRADE';
    // A real offer changes state a handful of times. The cap stops a forged stream from flooding the other trader's inbox.
    const [seenEvents]=await q.query<{n:number}>("SELECT count(*)::int AS n FROM trade_events WHERE trade_id=$1 AND actor_id=$2 AND kind LIKE 'STEAM_SEEN_%'",[t.id,actor]);
    if(Number(seenEvents?.n)>=MAX_SIGHTING_EVENTS&&it.state!=='ACCEPTED')return 'TOO_MANY';
    if(Number(seenEvents?.n)>=MAX_SIGHTING_EVENTS*2)return 'TOO_MANY';
    await q.query(`INSERT INTO steam_offer_observations(trade_id,observer_id,steam_offer_id,state,seen_at) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT (trade_id,observer_id) DO UPDATE SET steam_offer_id=EXCLUDED.steam_offer_id,state=EXCLUDED.state,seen_at=EXCLUDED.seen_at,received_at=now()`,[t.id,actor,it.offerId,it.state,new Date(seen).toISOString()]);
    if(!prev||prev.state!==it.state||String(prev.steam_offer_id)!==it.offerId)
     await this.event(q,t,actor,'STEAM_SEEN_'+it.state,`Steam offer seen as ${STEAM_SEEN_TEXT[it.state]??it.state.toLowerCase()} by a participant's browser — not verified`+(it.state==='ACCEPTED'?". The other trader confirms it by opening their Steam trade offers with the Helper.":''),{steamOfferId:it.offerId,source:'EXTENSION'});
    // S16-C (Marc, 2026-12-21): when BOTH traders' browsers saw the same Steam offer accepted, the trade is closed in
    // SkinTandem and both are notified. Still a participant observation: closed as unverified (not a Steam result,
    // no reputation), reservations released and the items resynced, exactly like a closure confirmed by both.
    // S16-D: one trader may have pressed "I have my skins" instead of having the extension.
    if(it.state==='ACCEPTED')await this.completeIfBoth(q,t);
    return null;
   });
   if(reason)ignored.push({...key,reason});else accepted.push(key);
  }
  return {accepted,ignored};
 }
 /** Closes an agreed trade as completed: unverified, no reputation, reservations released, items resynced. */
 private async completeTrade(q:SQL,t:Trade,kind:'STEAM_ACCEPTED_BY_BOTH'|'EXCHANGE_COMPLETED',message:string,offerId:string|null,extra:Record<string,unknown>):Promise<Trade>{
  const closed=closeUnverifiedTrade(t,t.version);
  const changed=await q.query('UPDATE trades SET status=$1,version=$2,closure_requested_by=NULL,closure_requested_at=NULL,steam_offer_id=COALESCE(steam_offer_id,$3),updated_at=now() WHERE id=$4 AND version=$5 RETURNING id',[closed.status,closed.version,offerId,t.id,t.version]);
  if(!changed.length)fail(409,'VERSION_CONFLICT','Trade changed; reload');
  await this.invalidateTradeInventory(q,closed,true,extra.source==='PUBLIC_INVENTORIES');
  await q.query('DELETE FROM trade_reservations WHERE trade_id=$1',[t.id]);
  await this.event(q,closed,null,kind,message,{...(offerId?{steamOfferId:offerId}:{}),...extra});
  return closed;
 }
 private canComplete(t:Trade){return (t.status==='AGREED'||t.status==='PENDING_ON_STEAM')&&t.steamVerification!=='VERIFIED'}
 /** Who says the exchange is done: pressed the button for this very agreement, or their browser saw the offer accepted. */
 private async saidDone(q:SQL,t:Trade){
  const pressed=(await q.query<{actor_id:string}>("SELECT DISTINCT actor_id FROM trade_events WHERE trade_id=$1 AND kind='EXCHANGE_CONFIRMED' AND payload->>'revision'=$2",[t.id,String(t.revision.number)])).map(r=>r.actor_id);
  const seen=(await q.query<{observer_id:string;steam_offer_id:string}>("SELECT observer_id,steam_offer_id FROM steam_offer_observations WHERE trade_id=$1 AND state='ACCEPTED'",[t.id])).filter(o=>!t.steamOfferId||String(o.steam_offer_id)===t.steamOfferId);
  return {pressed,seen};
 }
 /** S16-C/S16-D: both traders say so. When both are browser sightings, they must be of the same Steam offer. */
 private async completeIfBoth(q:SQL,t:Trade):Promise<Trade|null>{
  if(!this.canComplete(t))return null;
  const {pressed,seen}=await this.saidDone(q,t),people=[t.initiatorId,t.recipientId],offers=new Set(seen.filter(o=>!pressed.includes(o.observer_id)).map(o=>String(o.steam_offer_id)));
  if(offers.size>1||!people.every(p=>pressed.includes(p)||seen.some(o=>o.observer_id===p)))return null;
  const bySight=people.every(p=>seen.some(o=>o.observer_id===p))&&!pressed.length,offerId=seen.length&&new Set(seen.map(o=>String(o.steam_offer_id))).size===1?String(seen[0]!.steam_offer_id):null;
  return bySight?this.completeTrade(q,t,'STEAM_ACCEPTED_BY_BOTH',"Both traders' browsers saw the Steam offer accepted: trade completed and closed in SkinTandem (not verified by Steam)",offerId,{source:'EXTENSION'})
   :this.completeTrade(q,t,'EXCHANGE_COMPLETED','Exchange completed: both traders have their skins.',offerId,{source:'BOTH_TRADERS'});
 }
 /** S16-D: "I have my skins", for whoever does not use the extension. */
 async confirmReceived(actor:string,id:string):Promise<Trade>{return this.db.transaction(async q=>{
  await this.lockTradeWrites(q);
  const t=await this.load(q,id,actor,true);
  if(!this.canComplete(t))fail(409,'INVALID_TRADE_STATUS','This trade is not waiting for Steam');
  if(!(await this.saidDone(q,t)).pressed.includes(actor))await this.event(q,t,actor,'EXCHANGE_CONFIRMED','{0} says the exchange is done. Confirm it when you have your skins.',{source:'USER_REPORTED'});
  return await this.completeIfBoth(q,t)??t;
 })}
 /** Every agreed skin left its owner's public inventory after the agreement, in a good read. */
 private async allLeft(q:SQL,t:Trade):Promise<boolean>{
  const [n]=await q.query<{total:number;gone:number}>(`SELECT count(*)::int AS total,count(*) FILTER (WHERE i.source='steam' AND i.owner_id=a.snapshot_owner_id AND i.removed_at IS NOT NULL
     AND i.removed_at>=(SELECT max(e.created_at) FROM trade_events e WHERE e.trade_id=a.trade_id AND e.kind='AGREEMENT_REACHED')
     AND s.last_result='OK' AND s.last_success_at>=i.removed_at-interval '1 second')::int AS gone
    FROM revision_assets a LEFT JOIN inventory_items i ON i.id=a.asset_id LEFT JOIN steam_inventory_sync s ON s.user_id=a.snapshot_owner_id WHERE a.trade_id=$1 AND a.revision=$2`,[t.id,t.revision.number]);
  return !!n&&n.total>0&&n.gone===n.total;
 }
 /** S16-D (ADR-016): both public inventories, read after the agreement, without the agreed skins. S26-AA (Marc): nobody has to say it. */
 async completeByInventories(id:string):Promise<boolean>{return this.db.transaction(async q=>{
  await this.lockTradeWrites(q);
  const [row]=await q.query<{initiator_id:string}>('SELECT initiator_id FROM trades WHERE id=$1',[id]);if(!row)return false;
  const t=await this.load(q,id,row.initiator_id,true);if(!this.canComplete(t))return false;
  const {seen}=await this.saidDone(q,t);if(!await this.allLeft(q,t))return false;
  const offers=new Set(seen.map(o=>String(o.steam_offer_id)));
  await this.completeTrade(q,t,'EXCHANGE_COMPLETED','Exchange completed: the agreed skins have left both Steam inventories.',offers.size===1?[...offers][0]!:null,{source:'PUBLIC_INVENTORIES'});
  return true;
 })}
 /** Minutes since the agreement. The events are append-only, so tests replace this. */
 agreementMinutes=async(q:SQL,id:string)=>Number((await q.query<{minutes:number}>("SELECT extract(epoch FROM clock_timestamp()-max(created_at))/60 AS minutes FROM trade_events WHERE trade_id=$1 AND kind='AGREEMENT_REACHED'",[id]))[0]?.minutes??0);
 /** Minutes since the current sender took the job. Tests replace this. */
 senderMinutes=async(_q:SQL,t:Trade)=>t.senderAt?(Date.now()-Date.parse(t.senderAt))/60_000:Infinity;
 /** S26-I: who had the job when the day ran out. Sending it late for someone else does not move the blame. */
 private async heldBy(q:SQL,t:Trade,minutes:number){const sender=steamSender(t);return minutes-await this.senderMinutes(q,t)>=SEND_WITHIN_HOURS*60?otherTrader(t,sender):sender}
 /** Minutes since someone first said the exchange is done, for the revision agreed now. */
 claimMinutes=async(q:SQL,t:Trade)=>Number((await q.query<{minutes:number}>("SELECT extract(epoch FROM clock_timestamp()-min(created_at))/60 AS minutes FROM trade_events WHERE trade_id=$1 AND kind='EXCHANGE_CONFIRMED' AND payload->>'revision'=$2",[t.id,String(t.revision.number)]))[0]?.minutes??0);
 /** S25-C: did any agreed skin leave since the agreement, and are all of them still with their owners in a read made just now? */
 private async agreedSkins(q:SQL,t:Trade):Promise<{moved:boolean;home:boolean}>{
  const [n]=await q.query<{total:number;moved:number;home:number}>(`SELECT count(*)::int AS total,
     count(*) FILTER (WHERE i.source='steam' AND i.removed_at>=(SELECT max(e.created_at) FROM trade_events e WHERE e.trade_id=a.trade_id AND e.kind='AGREEMENT_REACHED'))::int AS moved,
     count(*) FILTER (WHERE i.source='steam' AND i.owner_id=a.snapshot_owner_id AND i.removed_at IS NULL AND s.last_result='OK' AND s.last_success_at>=now()-interval '10 minutes')::int AS home
    FROM revision_assets a LEFT JOIN inventory_items i ON i.id=a.asset_id LEFT JOIN steam_inventory_sync s ON s.user_id=a.snapshot_owner_id WHERE a.trade_id=$1 AND a.revision=$2`,[t.id,t.revision.number]);
  return {moved:!!n?.moved,home:!!n?.total&&n.home===n.total};
 }
 /** S26-A: an offer nobody answered in OFFER_DAYS is closed, so old ones do not pile up or hold out hope. Nothing was reserved. */
 async expireOffers():Promise<number>{return this.db.transaction(async q=>{
  const old=await q.query<{id:string;initiator_id:string}>("SELECT id,initiator_id FROM trades WHERE status IN ('SENT','COUNTERED') AND updated_at<now()-make_interval(days=>$1::int) ORDER BY updated_at LIMIT 200 FOR UPDATE SKIP LOCKED",[OFFER_DAYS]);
  for(const {id,initiator_id} of old){
   const t=await this.load(q,id,initiator_id,true),closed={...t,status:'EXPIRED' as const,version:t.version+1};
   await q.query("UPDATE trades SET status='EXPIRED',version=$2,updated_at=now() WHERE id=$1 AND version=$3",[id,closed.version,t.version]);
   await this.event(q,closed,null,'OFFER_EXPIRED','Offer closed: nobody answered in 14 days');
  }
  return old.length;
 })}
 /** S25-C: does someone's word need checking against the inventories before canceling? (TradeCompletion.cancel) */
 async hasClaim(id:string){return !!(await this.db.query("SELECT 1 FROM trade_events WHERE trade_id=$1 AND kind='EXCHANGE_CONFIRMED' LIMIT 1",[id])).length}
 /**
  * S25-C (Marc: "let it warn"): the sender hears about the deadline 12 and 3 hours before; when it passes, both do. Once each per
  * agreement. Not when an offer is on its way, someone says it is done, or closure was requested. `now` is only for tests.
  */
 async remindAgreements(now=new Date()):Promise<number>{return this.db.transaction(async q=>{
  const open=await q.query<{id:string;sender_id:string;receiver_id:string;sender:string;receiver:string;at:Date|string}>(`SELECT t.id,a.id AS sender_id,b.id AS receiver_id,a.display_name AS sender,b.display_name AS receiver,g.at
    FROM trades t JOIN users a ON a.id=COALESCE(t.steam_sender_id,t.initiator_id) JOIN users b ON b.id=CASE WHEN a.id=t.initiator_id THEN t.recipient_id ELSE t.initiator_id END
     JOIN LATERAL (SELECT max(e.created_at) AS at FROM trade_events e WHERE e.trade_id=t.id AND e.kind='AGREEMENT_REACHED') g ON true
    WHERE t.status='AGREED' AND t.steam_offer_id IS NULL AND t.closure_requested_by IS NULL AND g.at<=$1::timestamptz-interval '12 hours' AND g.at>$1::timestamptz-interval '3 days'
     AND NOT EXISTS(SELECT 1 FROM trade_events e WHERE e.trade_id=t.id AND e.kind='EXCHANGE_CONFIRMED' AND e.created_at>=g.at)
     AND NOT EXISTS(SELECT 1 FROM steam_offer_observations o WHERE o.trade_id=t.id AND o.state IN ('ACTIVE','NEEDS_CONFIRMATION','ACCEPTED','IN_ESCROW'))
    ORDER BY g.at LIMIT 200 FOR UPDATE OF t SKIP LOCKED`,[now.toISOString()]);
  let sent=0;
  for(const t of open){
   const hours=(now.getTime()-new Date(t.at).getTime())/3_600_000;
   const say=async(user:string,kind:string,message:string)=>{sent+=(await q.query(`INSERT INTO notifications(id,user_id,trade_id,kind,message) SELECT $1,$2,$3,$4,$5
     WHERE NOT EXISTS(SELECT 1 FROM notifications WHERE user_id=$2 AND trade_id=$3 AND kind=$4 AND created_at>=$6::timestamptz) RETURNING id`,[uuid(),user,t.id,kind,message,new Date(t.at).toISOString()])).length};
   if(hours>=SEND_WITHIN_HOURS){
    await say(t.sender_id,'SEND_OVERDUE',`The time to send the offer to ${t.receiver} has passed. Send it now or they can cancel.`);
    await say(t.receiver_id,'SEND_OVERDUE',`${t.sender} has not sent the offer in time. You can keep waiting or cancel without penalty.`);
   }else await say(t.sender_id,hours>=SEND_WITHIN_HOURS-3?'SEND_REMINDER_3':'SEND_REMINDER_12',`Less than ${hours>=SEND_WITHIN_HOURS-3?3:12} hours left to send the offer on Steam to ${t.receiver}.`);
  }
  return sent;
 })}
 /**
  * S25-A (ADR-017): either trader cancels an agreement while no offer waits on Steam. The skins are free at once. Who broke it:
  * the one who cancels, or the sender when a whole day went by without sending. Nobody in the first 15 minutes, nor when
  * Steam showed that the offer was sent and did not go through.
  */
 async cancelAgreement(actor:string,id:string,expectedVersion:number):Promise<Trade>{return this.db.transaction(async q=>{
  await this.lockTradeWrites(q);
  const t=await this.load(q,id,actor,true);
  if(!this.canComplete(t))fail(409,'INVALID_TRADE_STATUS','This agreement can no longer be canceled');
  if(t.closureRequest)fail(409,'CLOSURE_PENDING','There is already a closure request on this trade. Answer or withdraw it first.');
  if(t.version!==expectedVersion)fail(409,'VERSION_CONFLICT','Trade changed; reload');
  const [seen]=await q.query<{state:string;seen_at:Date|string}>('SELECT state,seen_at FROM steam_offer_observations WHERE trade_id=$1 ORDER BY seen_at DESC LIMIT 1',[t.id]);
  const failed=!!seen&&OFFER_GONE.includes(seen.state);
  const minutes=await this.agreementMinutes(q,t.id),grace=minutes<CANCEL_GRACE_MINUTES,late=!seen&&minutes>=SEND_WITHIN_HOURS*60;
  // S25-C: a word alone ("I have my skins", an offer number typed by hand) no longer ties the other trader down.
  const pressed=(await this.saidDone(q,t)).pressed,claimed=!!pressed.length,typed=!seen&&!!t.steamOfferId;
  if((seen&&!failed)||(typed&&!claimed&&!late))fail(409,'OFFER_ON_STEAM','There is an offer on Steam for this agreement. Cancel or decline it there first.');
  let home=false;
  if(claimed){
   const state=await this.agreedSkins(q,t);
   if(state.moved)fail(409,'SKINS_MOVED','Some of these skins have already left a Steam inventory, so this trade cannot be canceled. Confirm that you have yours, or use Close agreement in Details and help.');
   if(!grace&&await this.claimMinutes(q,t)<CLAIM_CHECK_MINUTES)fail(409,'CLAIM_CHECKING','One of you said the exchange is done. We check both inventories for an hour; after that you can cancel.');
   home=state.home;
  }
  const sender=steamSender(t),held=await this.heldBy(q,t,minutes);
  // S26-I: an offer seen before this sender took it was the other one's. And whoever took it only just now is not late yet.
  const seenFrom=seen&&t.senderAt&&Date.parse(timestamp(seen.seen_at)!)<Date.parse(t.senderAt)?otherTrader(t,sender):sender;
  const justTook=held===sender&&t.senderId===t.recipientId&&await this.senderMinutes(q,t)<TAKEN_MINUTES;
  const fault=grace?null:seen?(seen.state==='CANCELED'?seenFrom:null)
   :claimed?(actor===sender||pressed.includes(actor)?actor:home?sender:null)
   :late&&actor!==held?(typed||justTook?null:held):actor;
  const closed=closeUnverifiedTrade(t,t.version);
  const changed=await q.query('UPDATE trades SET status=$1,version=$2,updated_at=now() WHERE id=$3 AND version=$4 RETURNING id',[closed.status,closed.version,t.id,t.version]);
  if(!changed.length)fail(409,'VERSION_CONFLICT','Trade changed; reload');
  await q.query('DELETE FROM trade_reservations WHERE trade_id=$1',[t.id]);
  const unsent=!!fault&&fault!==actor&&!seen;
  await this.event(q,closed,actor,unsent?'AGREEMENT_NOT_SENT':'AGREEMENT_CANCELED',unsent?'{0} canceled the agreement because the offer was never sent on Steam.':'{0} canceled the agreement. Your skins are free again.',{source:'USER_REPORTED'});
  if(fault)await this.openAgreementCase(q,fault,t.id,seen?'WITHDRAWN':fault===actor?'CANCELED':claimed?'FALSE_CLAIM':'NOT_SENT');
  return closed;
 })}
 /**
  * S26-K (ADR-019): a broken agreement only opens a case, at most one per trade. Nothing changes for the trader until a moderator
  * who is not part of the trade decides (moderation.ts). Losing a race with another case of the same trade is not an error.
  */
 private async openAgreementCase(q:SQL,user:string,tradeId:string,reason:AgreementCaseReason){
  const added=await q.query('INSERT INTO agreement_cases(id,trade_id,user_id,reason) VALUES($1,$2,$3,$4) ON CONFLICT(trade_id) DO NOTHING RETURNING id',[uuid(),tradeId,user,reason]);
  if(!added.length)return;
  const [t]=await q.query<{initiator_id:string;recipient_id:string}>('SELECT initiator_id,recipient_id FROM trades WHERE id=$1',[tradeId]);await callReserve(q,[t!.initiator_id,t!.recipient_id]);
  await q.query("INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES($1,$2,NULL,'AGREEMENT_CASE_OPENED',$3)",[uuid(),user,'A moderator will review a trade you had agreed. Nothing changes in your account until they decide. Tell them what happened.']);
 }
 async tradeByCode(actor:string,code:string):Promise<string|null>{
  const rows=await this.db.query<{id:string}>("SELECT id FROM trades WHERE (initiator_id=$1 OR recipient_id=$1) AND status IN ('AGREED','PENDING_ON_STEAM') AND 'ST-'||left(upper(regexp_replace(id,'[^A-Za-z0-9]','','g'))||'00000000',8)=$2",[actor,code]);
  return rows.length===1?rows[0]!.id:null;
 }
 async change(actor:string,id:string,kind:'revise'|'accept'|'decline'|'withdraw'|'link',expectedVersion:number,extra?:ReviseTradeDto|string){return this.db.transaction(async q=>{
  await this.lockTradeWrites(q);
  const old=await this.load(q,id,actor,true);let t:Trade;
  if(kind==='revise'||kind==='accept'){const other=old.initiatorId===actor?old.recipientId:old.initiatorId;await assertNotBlocked(q,actor,other);await assertCanTrade(q,actor,other);await assertTradeReady(q,actor,other);}
  // S25-C (ADR-017): reopening and then withdrawing was a way out without penalty. After the first minutes, keep it or cancel it.
  if(kind==='revise'&&old.status==='AGREED'){
   if(await this.agreementMinutes(q,id)>=CANCEL_GRACE_MINUTES)fail(409,'REOPEN_CLOSED','An agreement can only be changed in the first 15 minutes. After that, go ahead with it or cancel it.');
   if((await q.query("SELECT 1 FROM steam_offer_observations WHERE trade_id=$1 AND state IN ('ACTIVE','NEEDS_CONFIRMATION','ACCEPTED','IN_ESCROW') LIMIT 1",[id])).length||(await this.saidDone(q,old)).pressed.length)fail(409,'OFFER_ON_STEAM','There is an offer on Steam for this agreement. Cancel or decline it there first.');
  }
  if(kind==='revise'){const d=extra as ReviseTradeDto;t=reviseTrade(old,actor,expectedVersion,d.offeredAssetIds,d.requestedAssetIds);const rows=await this.validateTradeAssets(q,t);await this.appendRevision(q,t,rows);if(old.status==='AGREED')await q.query('DELETE FROM trade_reservations WHERE trade_id=$1',[id]);}
  else if(kind==='accept'){t=acceptTrade(old,actor,expectedVersion);const rows=await this.validateTradeAssets(q,t);
   // Item IDs alone cannot detect a sticker change. Recheck under the asset locks.
   const changedStickers=await q.query(`SELECT 1 FROM revision_assets a JOIN inventory_items i ON i.id=a.asset_id
    WHERE a.trade_id=$1 AND a.revision=$2 AND (a.snapshot_stickers IS DISTINCT FROM i.stickers
      OR a.snapshot_attachments#>>'{charms,0,name}' IS DISTINCT FROM i.attachments#>>'{charms,0,name}'
      OR (i.attachments#>>'{charms,0,name}'='Applied charm' AND a.snapshot_attachments#>>'{charms,0,icon}' IS DISTINCT FROM i.attachments#>>'{charms,0,icon}')
      OR a.snapshot_paint_index IS DISTINCT FROM i.paint_index) LIMIT 1`,[id,t.revision.number]);
   if(changedStickers.length)fail(409,'STICKERS_CHANGED','Stickers, charm or finish changed. Review the items and send a new revision before accepting.');
   for(const r of rows){const a=await q.query('INSERT INTO trade_reservations(asset_id,trade_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING asset_id',[r.id,id]);if(!a.length)fail(409,'ASSET_RESERVED','An item was reserved by another agreement')}}
  else if(kind==='decline')t=declineTrade(old,actor,expectedVersion);
  else if(kind==='withdraw')t=withdrawTrade(old,actor,expectedVersion);
  else t=linkSteamOffer(old,actor,expectedVersion,String(extra));
  const changed=await q.query(`UPDATE trades SET status=$1,version=$2,current_revision=$3,accepted_revision=$4,steam_offer_id=$5,protected_until=$6,steam_verification=$7,last_steam_observation_at=$8,steam_outcome=$9,steam_sender_id=$12,steam_sender_at=CASE WHEN $12::text IS NULL THEN NULL ELSE COALESCE($13::timestamptz,now()) END,updated_at=now() WHERE id=$10 AND version=$11 RETURNING id`,[t.status,t.version,t.revision.number,t.acceptedRevision,t.steamOfferId??null,t.protectedUntil??null,t.steamVerification??null,t.lastSteamObservationAt??null,t.steamOutcome??null,id,old.version,t.senderId??null,t.senderAt??null]);if(!changed.length)fail(409,'VERSION_CONFLICT','Trade changed; reload');
  const eventKinds={revise:'REVISION_SENT',accept:'AGREEMENT_REACHED',decline:'DECLINED_WEB',withdraw:'WITHDRAWN_WEB',link:'STEAM_OFFER_REPORTED'};
  if(kind==='accept')await this.closeCompetingOffers(q,t);
  await this.event(q,t,actor,eventKinds[kind],kind==='link'?'{0} says the offer is on Steam. Check it there before accepting.':kind==='accept'?(actor===t.initiatorId?'{0} accepted. Either of you can now send the offer on Steam.':'{0} accepted. Your turn: send the offer on Steam.'):kind==='revise'?'{0} changed the offer. Review it.':kind==='decline'?'{0} declined the offer':'{0} withdrew the offer');return t;
 })}
 /**
  * S26-I (Marc: "either of the two, whoever gets there first"): whoever opens the agreed offer on Steam takes the job of sending
  * it. The other one is told, and can still take it while Steam shows no offer. The same skins twice do no harm: when one is
  * accepted, Steam cancels the other.
  */
 async takeSending(actor:string,id:string):Promise<Trade>{return this.db.transaction(async q=>{
  await this.lockTradeWrites(q);
  const old=await this.load(q,id,actor,true);
  const [seen]=await q.query<{state:string}>('SELECT state FROM steam_offer_observations WHERE trade_id=$1 ORDER BY seen_at DESC LIMIT 1',[id]);
  if((seen&&!OFFER_GONE.includes(seen.state))||(await this.saidDone(q,old)).pressed.length)fail(409,'OFFER_ON_STEAM','There is an offer on Steam for this agreement. Cancel or decline it there first.');
  const t=takeSending(old,actor,new Date().toISOString());if(t===old)return old;
  const changed=await q.query('UPDATE trades SET steam_sender_id=$1,steam_sender_at=$2,version=$3,updated_at=now() WHERE id=$4 AND version=$5 RETURNING id',[t.senderId,t.senderAt,t.version,id,old.version]);
  if(!changed.length)fail(409,'VERSION_CONFLICT','Trade changed; reload');
  // Who made the offer was going to send it anyway: nothing new for the other one, so no notice.
  if(old.senderId||actor!==old.initiatorId)await this.event(q,t,actor,'SENDER_CHANGED','{0} is sending the offer on Steam. You only have to accept it there.');
  return t;
 })}
 /** Invalidate current inventory and fence responses that began before the trade outcome.
  * Called only under the trade write gate. Never infer ownership or Steam outcome.
  * RATE_LIMITED is retained so closure cannot evade upstream backoff.
  * S16-E: `justRead` keeps a good read made after the skins left (completeByInventories). Without it every other
  * listing of both traders disappears from the Market until they sync again (Marc, 2026-12-23).
  */
 private async invalidateTradeInventory(q:SQL,t:Trade,realOnly:boolean,justRead=false){
  const ids=[...t.revision.offeredAssetIds,...t.revision.requestedAssetIds];
  await q.query("UPDATE steam_inventory_sync SET last_result=CASE WHEN last_result='RATE_LIMITED' OR ($2::boolean AND last_result='OK') THEN last_result ELSE 'REFRESH_REQUIRED' END,attempt_id=NULL,lease_until=NULL WHERE user_id=ANY($1::text[])",[[t.initiatorId,t.recipientId],justRead]);
  await q.query("UPDATE inventory_items SET tradable=false,listed=false WHERE id=ANY($1::text[])"+(realOnly?" AND source='steam'":""),[ids]);
  await q.query("UPDATE listings SET status='closed' WHERE asset_id IN (SELECT id FROM inventory_items WHERE id=ANY($1::text[])"+(realOnly?" AND source='steam'":"")+")",[ids]);
 }
 /** Participant-only local closure, no Steam result or reputation signal. */
 async changeClosure(actor:string,id:string,kind:'request'|'withdraw'|'confirm',expectedVersion:number,attested=false){
  if(kind!=='withdraw'&&attested!==true)fail(422,'CLOSURE_ATTESTATION_REQUIRED','Check Steam and confirm that no offer for this agreement remains open.');
  return this.db.transaction(async q=>{
   await this.lockTradeWrites(q);
   const old=await this.load(q,id,actor,true);
   const [clock]=await q.query<{clock:Date}>('SELECT clock_timestamp() AS clock');
   const now=new Date(clock!.clock).toISOString();
   const t=kind==='request'?requestUnverifiedClosure(old,actor,expectedVersion,now):kind==='withdraw'?withdrawUnverifiedClosure(old,actor,expectedVersion):confirmUnverifiedClosure(old,actor,expectedVersion,now);
   const changed=await q.query('UPDATE trades SET status=$1,version=$2,closure_requested_by=$3,closure_requested_at=$4,updated_at=now() WHERE id=$5 AND version=$6 RETURNING id',[t.status,t.version,t.closureRequest?.requestedBy??null,t.closureRequest?.requestedAt??null,id,old.version]);
   if(!changed.length)fail(409,'VERSION_CONFLICT','Trade changed; reload');
   if(kind==='confirm'){
    // Demo items are fictional and may be offered again; actual items must be resynced.
    await this.invalidateTradeInventory(q,t,true);
    await q.query('DELETE FROM trade_reservations WHERE trade_id=$1',[id]);
   }
   const eventKind=kind==='request'?'CLOSURE_REQUESTED':kind==='withdraw'?'CLOSURE_WITHDRAWN':old.closureRequest?.requestedBy===actor?'CLOSED_UNVERIFIED_AFTER_WAIT':'CLOSED_UNVERIFIED_BY_BOTH';
   // S25-A: waiting 48 hours alone is not a way around the review when the offer was never sent. S25-C: the sender only answers
   // for it if the whole day passed before closure was requested; asking earlier is breaking the agreement oneself.
   if(eventKind==='CLOSED_UNVERIFIED_AFTER_WAIT'&&!old.steamOfferId&&!(await q.query('SELECT 1 FROM steam_offer_observations WHERE trade_id=$1 LIMIT 1',[id])).length&&!(await this.saidDone(q,old)).pressed.length){
    const total=await this.agreementMinutes(q,id),asked=total-(Date.parse(now)-Date.parse(old.closureRequest!.requestedAt))/60_000,sender=await this.heldBy(q,old,total),fault=actor===sender||asked<SEND_WITHIN_HOURS*60?actor:sender;
    if(asked>=CANCEL_GRACE_MINUTES)await this.openAgreementCase(q,fault,id,fault===sender?'NOT_SENT':'CLOSED_ALONE');
   }
   const message=kind==='request'?'A trader requested closure in SkinTandem. Check Steam before confirming.':kind==='withdraw'?'Closure request withdrawn. The agreement remains active.':'Agreement closed in SkinTandem only. Steam result unverified; sync inventory before trading again.';
   await this.event(q,t,actor,eventKind,message,{source:'USER_REPORTED',confirmedNoOpenOffer:kind==='withdraw'?null:true,closureRequestedBy:(t.closureRequest??old.closureRequest)?.requestedBy??null,closureRequestedAt:(t.closureRequest??old.closureRequest)?.requestedAt??null});
   return t;
  });
 }
 /**
  * INTERNAL ONLY: called after an authorized server-side adapter has resolved
  * external Steam IDs and original asset IDs to immutable platform IDs.
  * Never expose this to HTTP clients or use a user report as authorization.
  * No live producer exists in this MVP. The integration gate remains closed.
  */
 async reconcileTrustedSteamObservation(id:string,observation:SteamObservation){
  if(observation.source!=='AUTHORIZED_SOURCE')return {applied:false};
  return this.db.transaction(async q=>{
   await this.lockTradeWrites(q);
   const [trade]=await q.query('SELECT initiator_id FROM trades WHERE id=$1 FOR UPDATE',[id]);if(!trade)return {applied:false};
   const old=await this.load(q,id,String(trade.initiator_id),true);
   const t=applySteamObservation(old,old.version,observation);if(t===old)return {applied:false};
   await q.query(`UPDATE trades SET status=$1,version=$2,steam_verification=$3,last_steam_observation_at=$4,steam_outcome=$5,protected_until=$6,closure_requested_by=NULL,closure_requested_at=NULL,updated_at=now() WHERE id=$7 AND version=$8`,[t.status,t.version,t.steamVerification,t.lastSteamObservationAt,t.steamOutcome??null,t.protectedUntil??null,id,old.version]);
   // A transfer invalidates the old ownership snapshot. Until a fresh authorized
   // inventory sync, never publish these assets under their former owners again.
   if(t.status==='TRADE_PROTECTION')await this.invalidateTradeInventory(q,t,false);
   if(['DECLINED','WITHDRAWN','EXPIRED','FINAL','REVERSED'].includes(t.status)){
    // Even a declined offer does not prove inventory is fresh.
    await this.invalidateTradeInventory(q,t,false);
    await q.query('DELETE FROM trade_reservations WHERE trade_id=$1',[id]);
   }
   const messages:Partial<Record<TradeStatus,[string,string]>>={
    DECLINED:['STEAM_DECLINED','Offer declined on Steam'],
    WITHDRAWN:['STEAM_CANCELED','Offer canceled on Steam'],
    EXPIRED:['STEAM_EXPIRED','Offer expired on Steam'],
    MISMATCH:['STEAM_MISMATCH','Steam offer does not match the agreed items'],
    TRADE_PROTECTION:['STEAM_COMPLETED','Exchange verified; trade protection active'],
    FINAL:['STEAM_FINAL','Exchange verified as final'],
    REVERSED:['STEAM_REVERSED','Exchange reversed on Steam; initiator not established'],
   };
   const [kind,message]=messages[t.status]??['STEAM_OFFER_VERIFIED','Steam offer verified as pending'];
   await this.event(q,t,null,kind,message);
   return {applied:true,trade:t};
  });
 }
 // The cursor is an opaque message ID belonging to this trade. A composite timestamp/ID
 // order guarantees stable page boundaries even when multiple messages share a timestamp.
 async messages(actor:string,id:string,before?:string){
  await this.load(this.db,id,actor);
  if(before&&!(await this.db.query('SELECT id FROM messages WHERE trade_id=$1 AND id=$2',[id,before])).length)fail(404,'NOT_FOUND','Message not found');
  const cursor=before?' AND (created_at,id)<(SELECT created_at,id FROM messages WHERE trade_id=$1 AND id=$2)':'';
  return this.db.query(`SELECT * FROM (
   SELECT id,sender_id,CASE WHEN moderation_status='HIDDEN' THEN NULL ELSE body END AS body,moderation_status='HIDDEN' AS hidden,created_at
   FROM messages WHERE trade_id=$1${cursor} ORDER BY created_at DESC,id DESC LIMIT 100
  ) AS page ORDER BY created_at,id`,before?[id,before]:[id]);
 }
 async message(actor:string,id:string,body:string){return this.db.transaction(async q=>{
  const t=await this.load(q,id,actor,true);await assertCanTrade(q,actor);assertParticipant(t,actor);await assertNotBlocked(q,actor,t.initiatorId===actor?t.recipientId:t.initiatorId);
  const [row]=await q.query('INSERT INTO messages(id,trade_id,sender_id,body) VALUES($1,$2,$3,$4) RETURNING id,sender_id,body,false AS hidden,created_at',[uuid(),id,actor,body]);
  const recipient=t.initiatorId===actor?t.recipientId:t.initiatorId;
  // The trade row lock serializes chat sends. Keep at most one unread message
  // alert per recipient/trade; never include private chat text in the inbox.
  const unread=await q.query("UPDATE notifications SET created_at=GREATEST(created_at,now()) WHERE user_id=$1 AND trade_id=$2 AND kind='MESSAGE_RECEIVED' AND read_at IS NULL RETURNING id",[recipient,id]);
  if(!unread.length)await q.query('INSERT INTO notifications(id,user_id,trade_id,kind,message) VALUES($1,$2,$3,$4,$5)',[uuid(),recipient,id,'MESSAGE_RECEIVED',`New message from ${(await q.query<{display_name:string}>('SELECT display_name FROM users WHERE id=$1',[actor]))[0]?.display_name??'the other trader'}`]);
  return row;
 })}
 async notifications(actor:string){return this.db.query('SELECT id,trade_id,kind,message,created_at,read_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC,id LIMIT 100',[actor])}
 async markAllRead(actor:string){const rows=await this.db.query('UPDATE notifications SET read_at=GREATEST(created_at,now()) WHERE user_id=$1 AND read_at IS NULL RETURNING id',[actor]);return {read:rows.length}}
 async markRead(actor:string,id:string){const [row]=await this.db.query('UPDATE notifications SET read_at=COALESCE(read_at,GREATEST(created_at,now())) WHERE id=$1 AND user_id=$2 RETURNING id,read_at',[id,actor]);if(!row)fail(404,'NOT_FOUND','Notification not found');return row}
}
