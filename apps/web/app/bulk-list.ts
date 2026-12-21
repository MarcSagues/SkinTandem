// S10-E: list several skins at once with one margin and an optional minimum. Pure, tested without a DOM.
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
 const skipped=r.skipped.length?` ${r.skipped.length} skipped (${[...new Set(r.skipped.map(s=>why[s.code]??s.code))].join(', ')}).`:'';
 return `${r.listed.length} ${r.listed.length===1?'skin':'skins'} listed.`+skipped;
}
