// S10-E: list several skins at once with one margin and an optional minimum. Pure, tested without a DOM.
import {tr} from './i18n';
import {askingPrice,minimumOffer} from './listing-terms';

type BulkItem={id:string;title:string;price_minor:number;price_known?:boolean;tradable:boolean;listed:boolean;reserved?:boolean;sync_required?:boolean};
/** Skins that can be listed now: tradable, not already listed, not reserved in an agreement, inventory fresh. */
export const bulkEligible=<T extends BulkItem>(items:readonly T[])=>items.filter(x=>x.tradable&&!x.listed&&!x.reserved&&!x.sync_required);
export type BulkRow={id:string;title:string;estimate:number|null;asking:number|null;minimum:number|null};
export type BulkPreview={rows:BulkRow[];priced:number;unpriced:number;totalAsking:number;totalMinimum:number|null};
export function bulkPreview(items:readonly BulkItem[],marginPct:number,maxDiscountPct:number|null):BulkPreview{
 const rows=items.map(x=>{const terms={...x,listing_id:'preview',ask_margin_pct:marginPct,max_discount_pct:maxDiscountPct};
  return {id:x.id,title:x.title,estimate:x.price_known!==false&&x.price_minor>0?x.price_minor:null,asking:askingPrice(terms),minimum:minimumOffer(terms)}});
 const priced=rows.filter(r=>r.asking!==null);
 return {rows,priced:priced.length,unpriced:rows.length-priced.length,totalAsking:priced.reduce((a,r)=>a+r.asking!,0),
  totalMinimum:maxDiscountPct===null?null:priced.reduce((a,r)=>a+(r.minimum??0),0)};
}
/** What the player reads after the bulk request. */
export function bulkResultText(r:{listed:string[];skipped:{assetId:string;code:string}[]}):string{
 const why:Record<string,string>={ASSET_RESERVED:'reserved in an agreement',ASSET_UNAVAILABLE:'no longer tradable or needs a sync',INVALID_ASSETS:'invalid'};
 const skipped=r.skipped.length?tr(' {0} skipped ({1}).',r.skipped.length,[...new Set(r.skipped.map(s=>why[s.code]??s.code))].join(', ')):'';
 return tr('{0} {1} listed.',r.listed.length,r.listed.length===1?'skin':'skins')+skipped;
}

/** S10-K: what to leave out of a bulk listing. Filters exclude whole groups; `skipIds` are rows unticked by hand. */
export type BulkFilters={skipCategories:readonly string[];skipUnpriced:boolean;minEstimateMinor:number|null;skipIds:readonly string[]};
export const NO_BULK_FILTERS:BulkFilters={skipCategories:[],skipUnpriced:false,minEstimateMinor:null,skipIds:[]};
type Filterable={id:string;category:string;price_minor:number;price_known?:boolean};
const estimateOf=(x:Filterable)=>x.price_known!==false&&x.price_minor>0?x.price_minor:null;
/** Why a skin is left out, or null when it will be listed. Filters win over a manual tick, so the reason stays visible. */
export function bulkSkipReason(x:Filterable,f:BulkFilters):string|null{
 if(f.skipCategories.includes(x.category))return 'type skipped';
 const est=estimateOf(x);
 if(f.skipUnpriced&&est===null)return 'no estimate';
 if(f.minEstimateMinor!==null&&est!==null&&est<f.minEstimateMinor)return 'below the minimum value';
 if(f.skipIds.includes(x.id))return 'unticked';
 return null;
}
export function bulkSelection<T extends Filterable>(items:readonly T[],f:BulkFilters){
 const included:T[]=[],skipped:{item:T;reason:string}[]=[];
 for(const x of items){const reason=bulkSkipReason(x,f);if(reason)skipped.push({item:x,reason});else included.push(x)}
 return {included,skipped};
}
/** Item types present in the selection, most numerous first, for the "Skip" chips. */
export function bulkCategories(items:readonly {category:string}[]):{id:string;count:number}[]{
 const counts=new Map<string,number>();for(const x of items)counts.set(x.category,(counts.get(x.category)??0)+1);
 return [...counts].map(([id,count])=>({id,count})).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
}
/** "2.50" or "2,50" euros → cents; empty → no minimum; anything else → undefined (invalid). */
export function parseEuros(text:string):number|null|undefined{
 const t=text.trim().replace(',','.');
 if(!t)return null;
 if(!/^\d{1,6}(\.\d{1,2})?$/.test(t))return undefined;
 return Math.round(Number(t)*100);
}
