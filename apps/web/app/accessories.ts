// S07-E: what the sticker / charm tooltip says. Pure, so it is tested without a DOM.
import {money,type Decoration} from './api-types';

/** Same mapping as accessory_market_names() in migration 018. */
export function accessoryMarketName(kind:'Sticker'|'Charm',name:string):string|null{
 if(!name||name==='Applied charm')return null;
 if(kind==='Sticker')return 'Sticker | '+name;
 return name.startsWith('Sticker Slab: ')?'Sticker Slab | '+name.slice(14):'Charm | '+name;
}
/** Wear as Steam shows it: 0 % is unscraped; one decimal only below 1 %. */
export function wearPercent(wear:number){
 const p=Math.min(100,Math.max(0,wear*100));
 return (p>0&&p<1?p.toFixed(1):String(Math.round(p)))+'% wear';
}
export function decorationLines(part:Decoration,kind:'Sticker'|'Charm',prices?:Record<string,number>|null):string[]{
 const title=kind==='Charm'&&part.name.startsWith('Sticker Slab: ')?part.name:kind+' | '+part.name;
 const key=accessoryMarketName(kind,part.name),price=key?prices?.[key]:undefined;
 return [
  title,
  kind==='Sticker'&&typeof part.wear==='number'&&Number.isFinite(part.wear)?wearPercent(part.wear):null,
  kind==='Sticker'&&Number.isInteger(part.slot)?'Slot '+(part.slot!+1):null,
  kind==='Charm'&&Number.isInteger(part.pattern)?'Pattern #'+part.pattern:null,
  typeof price==='number'&&price>0?'Reference price: '+money(price):null,
 ].filter((x):x is string=>Boolean(x));
}
