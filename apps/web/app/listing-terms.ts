// S09-A: asking price and minimum offer of a listing, and the warning both sides see.
// Marc's decision (2026-12-21): never block an offer; warn whenever it is below the minimum or cannot be fully
// checked, and show the reference value of applied stickers and charms, which estimates do not include.
import {money} from './api-types';
import {accessoryMarketName} from './accessories';

export const DEFAULT_MARGIN_PCT=8;
type Priced={price_minor:number;price_known?:boolean};
type Listed=Priced&{listing_id?:string|null;ask_margin_pct?:number|null;max_discount_pct?:number|null};
type WithAccessories=Priced&{stickers?:string[]|null;attachments?:{charms:{name:string}[]}|null;accessory_prices?:Record<string,number>|null};
const priced=(x:Priced)=>x.price_known!==false&&x.price_minor>0;

/** Estimate × (1 + margin %), only for a listed item with an estimate. */
export function askingPrice(x:Listed):number|null{
 if(!x.listing_id||!priced(x))return null;
 return Math.max(1,Math.round(x.price_minor*(1+(x.ask_margin_pct??DEFAULT_MARGIN_PCT)/100)));
}
/** Asking price × (1 − maximum discount %), or null when the listing sets no minimum. */
export function minimumOffer(x:Listed):number|null{
 const ask=askingPrice(x);
 return ask===null||x.max_discount_pct==null?null:Math.round(ask*(1-x.max_discount_pct/100));
}
/** Reference value of the applied stickers and charms (S07-E prices; base item only, not in the estimate). */
export function accessoryValue(x:WithAccessories):number{
 const prices=x.accessory_prices??{};
 const names=[...(x.stickers??[]).map(n=>accessoryMarketName('Sticker',n)),...(x.attachments?.charms??[]).map(c=>accessoryMarketName('Charm',c.name))];
 return names.reduce((sum,key)=>sum+(key&&prices[key]?prices[key]!:0),0);
}
export type OfferCheck={minimum:number;offered:number;shortBy:number;unpriced:number;accessories:number};
/** Minimum of the listed items asked for vs the estimate of what is offered. Null when no asked item has a minimum. */
export function offerCheck(requested:readonly Listed[],offered:readonly WithAccessories[]):OfferCheck|null{
 const minimums=requested.map(minimumOffer).filter((x):x is number=>x!==null);
 if(!minimums.length)return null;
 const minimum=minimums.reduce((a,b)=>a+b,0),value=offered.filter(priced).reduce((a,x)=>a+x.price_minor,0);
 return {minimum,offered:value,shortBy:Math.max(0,minimum-value),unpriced:offered.filter(x=>!priced(x)).length,accessories:offered.reduce((a,x)=>a+accessoryValue(x),0)};
}
/** Text for whoever offers ('buyer') or owns the listing ('seller'). Null when there is nothing to warn about. */
export function offerWarning(c:OfferCheck|null,side:'buyer'|'seller',otherName:string):string|null{
 if(!c||(!c.shortBy&&!c.unpriced))return null;
 const parts:string[]=[];
 if(c.shortBy)parts.push(side==='buyer'
  ?`Your offer (${money(c.offered)} estimated) is ${money(c.shortBy)} below ${otherName}'s minimum of ${money(c.minimum)}.`
  :`This offer (${money(c.offered)} estimated) is ${money(c.shortBy)} below your minimum of ${money(c.minimum)}.`);
 if(c.unpriced)parts.push(`${c.unpriced} offered ${c.unpriced===1?'item has':'items have'} no estimate, so the minimum could not be fully checked.`);
 if(c.accessories)parts.push(`Applied stickers and charms on the offered items: about ${money(c.accessories)} reference value, not included in the estimate.`);
 parts.push(side==='buyer'?'You can still send it.':'You decide whether to accept it.');
 return parts.join(' ');
}
