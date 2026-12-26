// S26-AF (Marc, 2026-12-26): nothing in Settings changes until Save. `saved` is what counts now; `edits` is what was touched.
// An edit that ends up like the saved value is not a change, so undoing by hand also makes the bar go away.
import {parsePercent} from './percent';
import {toEuroCents} from './currency';
import type {Appearance} from './themes';

/** null: not known (still loading, or not offered here). */
export type Saved={visible:boolean|null;steamProfile:boolean|null;push:boolean|null;heatmaps:boolean|null;/** News about skins looked for or saved. */alerts:boolean|null;auto:boolean|null;autoMin:number;margin:number|null;discount:number|null;mode:Appearance['mode'];accent:Appearance['accent'];locale:string;currency:string};
/** The three amounts are kept as typed. */
export type Edits=Partial<{visible:boolean;steamProfile:boolean;push:boolean;heatmaps:boolean;alerts:boolean;auto:boolean;autoMin:string;margin:string;discount:string;mode:Appearance['mode'];accent:Appearance['accent'];locale:string;currency:string}>;
export type Field=keyof Edits;

export const discountOf=(text:string)=>text.trim()===''?null:parsePercent(text);
export function pending(saved:Saved,edits:Edits,cents:(text:string)=>number|null|undefined=toEuroCents):Field[]{
 return (Object.keys(edits) as Field[]).filter(k=>{
  if(edits[k]===undefined)return false;
  if(k==='margin')return parsePercent(edits.margin!)!==saved.margin;
  if(k==='discount')return discountOf(edits.discount!)!==saved.discount;
  // The minimum only counts, and is only seen, while listing by itself is on.
  if(k==='autoMin'){const c=cents(edits.autoMin!);return !!(edits.auto??saved.auto)&&(c===undefined||(c??0)!==saved.autoMin)}
  return edits[k]!==saved[k];
 });
}
/** The first field that cannot be saved as typed. */
export function wrong(changed:readonly Field[],edits:Edits,cents:(text:string)=>number|null|undefined=toEuroCents):'margin'|'discount'|'autoMin'|null{
 if(changed.includes('margin')){const m=parsePercent(edits.margin!);if(!Number.isFinite(m)||m<-90||m>500)return 'margin'}
 if(changed.includes('discount')){const d=discountOf(edits.discount!);if(d!==null&&(!Number.isFinite(d)||d<0||d>95))return 'discount'}
 if(changed.includes('autoMin')&&cents(edits.autoMin!)===undefined)return 'autoMin';
 return null;
}
