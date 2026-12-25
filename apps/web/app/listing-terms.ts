// S09-A: asking price and minimum offer of a listing, and the warning both sides see.
// Marc's decision (2026-12-21): never block an offer; warn whenever it is below the minimum or cannot be fully
// checked, and show the reference value of applied stickers and charms, which estimates do not include.
import {tr} from './i18n';
import {money} from './api-types';
import {accessoryMarketName} from './accessories';

export const DEFAULT_MARGIN_PCT=8;
type Priced={price_minor:number;price_known?:boolean};
type Listed=Priced&{listing_id?:string|null;ask_margin_pct?:number|null;ask_minor?:number|null;max_discount_pct?:number|null};
type WithAccessories=Priced&{stickers?:string[]|null;attachments?:{charms:{name:string}[]}|null;accessory_prices?:Record<string,number>|null};
const priced=(x:Priced)=>x.price_known!==false&&x.price_minor>0;

/** The owner's own price (S26-Y), or estimate × (1 + margin %) when there is an estimate. Only for a listed item. */
export function askingPrice(x:Listed):number|null{
 if(!x.listing_id)return null;
 if(x.ask_minor)return x.ask_minor;
 if(!priced(x))return null;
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
  ?tr('Your offer ({0} estimated) is {1} below {2}\'s minimum of {3}.',money(c.offered),money(c.shortBy),otherName,money(c.minimum))
  :tr('This offer ({0} estimated) is {1} below your minimum of {2}.',money(c.offered),money(c.shortBy),money(c.minimum)));
 if(c.unpriced)parts.push(tr('{0} offered {1} no estimate, so the minimum could not be fully checked.',c.unpriced,c.unpriced===1?tr('item has'):tr('items have')));
 if(c.accessories)parts.push(tr('Applied stickers and charms on the offered items: about {0} reference value, not included in the estimate.',money(c.accessories)));
 parts.push(side==='buyer'?tr('You can still send it.'):tr('You decide whether to accept it.'));
 return parts.join(' ');
}
