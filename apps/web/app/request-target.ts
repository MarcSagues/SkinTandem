// S24-A: pure logic behind "Looking for" (request targets and Make offer prefills), kept out of the
// component so it can be tested without a DOM or CSS loader.
import {tr} from './i18n';
import {sum,hasEstimate} from './trade-view';

import {CATEGORY_IDS,anyCategory,isSkinCategory,type ItemCategory} from './categories';
/** Same categories the API accepts (packages/contracts Category). */
export type RequestCategory=ItemCategory;
const CATEGORIES:readonly RequestCategory[]=CATEGORY_IDS;
export type Target={kind:'any'}|{kind:'category';category:RequestCategory}|{kind:'skin';title:string};
type TargetRow={target_kind:string;target_category:string|null;target_title:string|null};

/** Chips shown in the form. Other categories stay editable without being converted. */
export const broadTargets:readonly {target:Target;label:string}[]=[{target:{kind:'any'},label:tr('Any')},...(['knife','glove','sticker','agent','container'] as const).map(category=>({target:{kind:'category' as const,category},label:anyCategory(category)}))];

export const targetName=(r:TargetRow)=>r.target_kind==='any'?tr('Any item'):r.target_kind==='category'?anyCategory(r.target_category):r.target_title||tr('Specific item');

/** Inverse of what the API stores. Never turns an unexpected category into another one (an "Any rifle" stays a rifle request). */
export function targetOf(r:TargetRow):Target{
 if(r.target_kind==='category'){
  const category=CATEGORIES.find(c=>c===r.target_category);
  if(category)return {kind:'category',category};
 }
 if(r.target_kind==='skin'&&r.target_title)return {kind:'skin',title:r.target_title};
 return {kind:'any'};
}
export const sameTarget=(a:Target,b:Target)=>a.kind===b.kind&&(a.kind!=='category'||a.category===(b as typeof a).category)&&(a.kind!=='skin'||a.title===(b as typeof a).title);

type Tradable={id:string;title:string;price_minor:number;price_known?:boolean;tradable:boolean;reserved?:boolean};
const available=(x:Tradable)=>x.tradable&&!x.reserved;
export type DraftPrefill={recipientId:string;recipientName:string;offeredAssetIds:string[];requestedAssetIds:string[]};

/** My request → a matching listing: I offer the request's available items and receive that one listed item. */
export function ownMatchPrefill(match:{id:string;owner_id:string;owner_name:string},offeredAssetIds:string[],inventory:Tradable[]):DraftPrefill{
 return {recipientId:match.owner_id,recipientName:match.owner_name,offeredAssetIds:offeredAssetIds.filter(id=>inventory.some(x=>x.id===id&&available(x))),requestedAssetIds:[match.id]};
}

/**
 * Their request → my inventory. Candidates are my available items the API says fulfil it, closest in estimated value
 * to what they offer (by title when a value is unknown). I receive everything they offered.
 */
export function fulfilCandidates<T extends Tradable>(inventory:T[],fulfillAssetIds:string[],offered:Tradable[]):T[]{
 const total=sum(offered);
 return inventory.filter(x=>available(x)&&fulfillAssetIds.includes(x.id)).sort((a,b)=>total!==null&&hasEstimate(a)&&hasEstimate(b)?Math.abs(a.price_minor-total)-Math.abs(b.price_minor-total)||a.title.localeCompare(b.title):a.title.localeCompare(b.title));
}
export function communityPrefill(r:{owner_id:string;owner_name:string;canFulfill:boolean;offerUnavailable?:boolean;fulfillAssetIds:string[];offeredAssets:Tradable[];fulfillAll?:boolean},inventory:Tradable[]):{prefill:DraftPrefill;canFulfill:boolean}{
 // S24-G: a request for several skins is fulfilled with one item per wanted skin: offer the whole set the API chose.
 if(r.fulfillAll){const set=r.fulfillAssetIds.filter(id=>inventory.some(x=>x.id===id&&available(x)));const ok=r.canFulfill&&set.length===r.fulfillAssetIds.length&&set.length>0&&!r.offerUnavailable;
  return {canFulfill:ok,prefill:{recipientId:r.owner_id,recipientName:r.owner_name,offeredAssetIds:ok?set:[],requestedAssetIds:r.offeredAssets.map(x=>x.id)}}}
 const candidates=fulfilCandidates(inventory,r.fulfillAssetIds,r.offeredAssets),canFulfill=r.canFulfill&&candidates.length>0&&!r.offerUnavailable;
 return {canFulfill,prefill:{recipientId:r.owner_id,recipientName:r.owner_name,offeredAssetIds:canFulfill?[candidates[0]!.id]:[],requestedAssetIds:r.offeredAssets.map(x=>x.id)}};
}

/** S24-B: Doppler phases, same lists as the API (fullPhases) and the request contract. */
export function phasesOf(title:string):string[]{
 if(/\|\s*gamma doppler$/i.test(title))return [tr('Phase 1'),tr('Phase 2'),tr('Phase 3'),tr('Phase 4'),'Emerald'];
 if(/\|\s*doppler$/i.test(title))return [tr('Phase 1'),tr('Phase 2'),tr('Phase 3'),tr('Phase 4'),'Ruby','Sapphire',tr('Black Pearl')];
 return [];
}
/** S25-A: only a painted weapon, knife or pair of gloves has a condition. A vanilla knife ("★ M9 Bayonet") does not. */
export const hasCondition=(title:string,category:string|null|undefined)=>title.includes('|')&&isSkinCategory(category);
/** What the "Skin I want" box shows for a skin and an optional phase: "★ M9 Bayonet | Doppler (Phase 2)". */
export const skinLabel=(title:string,phase:string|null)=>phase?`${title} (${phase})`:title;
/** S24-G: every skin a request wants, as one line: "★ M9 Bayonet | Doppler (Phase 1) + Sport Gloves | Vice". */
export type AlsoWant={title:string;phase:string|null;wear:string|null};
export function wantedLabel(r:TargetRow&{phase?:string|null;also_want?:readonly AlsoWant[]|null}):string{
 const first=r.target_kind==='skin'&&r.target_title?skinLabel(r.target_title,r.phase??null):targetName(r);
 return [first,...(r.target_kind==='skin'?r.also_want??[]:[]).map(x=>skinLabel(x.title,x.phase))].join(' + ');
}
/** A bundle match (one trader, several listings) → draft offer for all of them. */
export function bundlePrefill(b:{ownerId:string;ownerName:string;items:{id:string}[]},offeredAssetIds:string[],inventory:Tradable[]):DraftPrefill{
 return {recipientId:b.ownerId,recipientName:b.ownerName,offeredAssetIds:offeredAssetIds.filter(id=>inventory.some(x=>x.id===id&&available(x))),requestedAssetIds:b.items.map(x=>x.id)};
}
export type SkinOption={key:string;title:string;phase:string|null;label:string;category:string;icon?:string|null;wears?:string[]|null};
/** S24-B: each Doppler / Gamma Doppler is offered once per phase (and once for any phase) in the search results. */
export function skinOptions(catalog:readonly {catalog_key:string;title:string;category:string;wears?:string[]|null;icons?:Record<string,string>|null}[]):SkinOption[]{
 return catalog.flatMap(x=>{
  const phases=phasesOf(x.title),icons=x.icons??{};
  // S10-T: a phase shows its own Steam picture when one is known; the "any phase" row uses any of them.
  const anyIcon=icons['']??Object.values(icons)[0]??null;
  const any={key:x.catalog_key,title:x.title,phase:null,label:phases.length?x.title+tr(' (any phase)'):x.title,category:x.category,icon:anyIcon,...(x.wears!==undefined?{wears:x.wears}:{})};
  return [any,...phases.map(phase=>({key:x.catalog_key+'#'+phase,title:x.title,phase,label:skinLabel(x.title,phase),category:x.category,icon:icons[phase]??null,...(x.wears!==undefined?{wears:x.wears}:{})}))];
 });
}

/** S24-E (Marc, 2026-12-21): narrow Community requests to the ones you can answer, a type, or a specific skin. */
export type CommunityFilter={query:string;canFulfillOnly:boolean;category:string};
export function filterCommunity<T extends {canFulfill:boolean;target_category:string|null;target_kind:string;target_title:string|null;owner_name:string;offeredAssets:{title:string}[]}>(
 rows:readonly T[],f:CommunityFilter,matches:(query:string,text:string)=>boolean,label:(r:T)=>string):T[]{
 return rows.filter(r=>(!f.canFulfillOnly||r.canFulfill)
  &&(f.category==='all'||r.target_category===f.category)
  &&(!f.query.trim()||matches(f.query,[label(r),r.target_title??'',r.owner_name,...r.offeredAssets.map(x=>x.title)].join(' '))));
}
