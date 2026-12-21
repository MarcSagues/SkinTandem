// S10-G: the one line of facts a compact card shows. Stickers and charms are already drawn on the image;
// finish index, wants and owner live in the detail pop-up.
import {fadeLabel} from './fade';
import {formatItemFloat} from './api-types';
import {isSkinCategory,categorySingular} from './categories';

type CardItem={title:string;category:string;float?:number|string|null;phase?:string|null;paint_seed?:number|null};
export function cardFacts(item:CardItem):{left:string;right:string}{
 if(!isSkinCategory(item.category)&&item.float==null)return {left:categorySingular(item.category).replace(/^./,c=>c.toUpperCase()),right:''};
 const float=formatItemFloat(item.float??null);
 const doppler=/\| (Gamma )?Doppler$/i.test(item.title);
 const fade=fadeLabel(item.title,item.paint_seed);
 const right=[item.phase??(doppler?'Phase unknown':null),fade&&!fade.includes('unavailable')?fade:null,item.paint_seed!=null?'#'+item.paint_seed:null].filter(Boolean).join(' · ');
 return {left:float||'Float unavailable',right};
}
