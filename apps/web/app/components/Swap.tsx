// S06-J: the pieces that draw a swap with the skins' own pictures: Looking for, Trades and the trade room.
import type {ReactNode} from 'react';
import {phasesOf,skinLabel} from '../request-target';
import {ITEM_CATEGORIES} from '../categories';
import {steamImage,imageFor,rarityStyle,type Item} from './Market';
import './swap.css';

// S06-I (Marc): a request is a swap with two sides, "you give ⇄ you want", drawn with the skins' own pictures.
// S10-T: every Doppler phase has its own picture. Without a known Steam icon for that phase, a colour swatch stands in
// rather than another phase's picture.
const PHASE_COLOURS:Record<string,string>={'Phase 1':'linear-gradient(135deg,#1b1b22,#7a2a5c)','Phase 2':'linear-gradient(135deg,#7a2a6a,#e05aa8)','Phase 3':'linear-gradient(135deg,#1f6b5a,#4aa0b8)','Phase 4':'linear-gradient(135deg,#1d3fa8,#6a8cff)',Ruby:'linear-gradient(135deg,#6a0d16,#e0243a)',Sapphire:'linear-gradient(135deg,#0b2c8c,#2f7bff)','Black Pearl':'linear-gradient(135deg,#120c1c,#5a3a7a)',Emerald:'linear-gradient(135deg,#0b5a2c,#2fd27a)'};
export type Picture={title:string;category?:string|null;phase?:string|null;icon_path?:string|null;rarity_color?:string|null;catalog_key?:string|null};
export function Pic({item,size='md',broad=false}:{item:Picture;size?:'sm'|'md'|'lg';broad?:boolean}){
 const steam=steamImage(item),local=broad?ITEM_CATEGORIES.find(c=>c.id===item.category)?.image:imageFor({title:item.title,catalog_key:item.catalog_key} as Item);
 const src=steam??(local&&(broad||!item.phase||!PHASE_COLOURS[item.phase]||item.catalog_key)?'/assets/'+local:null);
 return <span className={'swap-pic swap-pic-'+size+(broad?' swap-pic-broad':'')} style={rarityStyle(item)} title={skinLabel(item.title,item.phase??null)}>
  {src?<img src={src} alt="" loading="lazy" referrerPolicy="no-referrer"/>:item.phase&&PHASE_COLOURS[item.phase]?<b className="swap-phase" style={{background:PHASE_COLOURS[item.phase]}}>{item.phase}</b>:<b>{broad?'?':item.title.replace('★ ','').split(' | ').pop()}</b>}</span>;
}
export function Pics({items,size='md',max=4}:{items:Picture[];size?:'sm'|'md'|'lg';max?:number}){return <span className="swap-pics">{items.slice(0,max).map((x,i)=><Pic key={i} item={x} size={size}/>)}{items.length>max&&<span className={'swap-pic swap-more swap-pic-'+size}>+{items.length-max}</span>}</span>}
/** The same swap mark as in Trades. */
export const SwapMark=()=><svg className="swap-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>;
/** An empty swap: used where there is nothing yet. */
export function EmptySwap({title,children}:{title:string;children:ReactNode}){return <div className="panel swap-empty"><div className="swap-empty-art" aria-hidden="true"><i/><SwapMark/><i/></div><h2>{title}</h2>{children}</div>}
