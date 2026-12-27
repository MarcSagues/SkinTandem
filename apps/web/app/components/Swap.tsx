// S06-J: the pieces that draw a swap with the skins' own pictures: Looking for, Trades and the trade room.
import type {ReactNode} from 'react';
import {phasesOf,skinLabel} from '../request-target';
import {ITEM_CATEGORIES} from '../categories';
import {steamImage,imageFor,rarityStyle,type Item} from './Market';
import {LOGO_PATH} from './Brandmark';
import {tr} from '../i18n';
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
  {src?<img src={src} alt="" loading="lazy" referrerPolicy="no-referrer"/>:item.phase&&PHASE_COLOURS[item.phase]?<b className="swap-phase" style={{background:PHASE_COLOURS[item.phase]}}>{item.phase}</b>:<b>{broad?<BoxIcon/>:item.title.replace('★ ','').split(' | ').pop()}</b>}</span>;
}
/** A whole type of item without a picture of its own. */
const BoxIcon=()=><svg className="swap-box" viewBox="0 0 48 40" aria-hidden="true"><path d="M6 14 24 5l18 9v15l-18 8-18-8Z"/><path d="m6 14 18 8 18-8M24 22v15M15 9.500l18 8.700v6"/></svg>;
export function Pics({items,size='md',max=4}:{items:Picture[];size?:'sm'|'md'|'lg';max?:number}){return <span className="swap-pics">{items.slice(0,max).map((x,i)=><Pic key={i} item={x} size={size}/>)}{items.length>max&&<span className={'swap-pic swap-more swap-pic-'+size}>+{items.length-max}</span>}</span>}
/** The same swap mark as in Trades. */
export const SwapMark=()=><svg className="swap-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>;
/**
 * S26-AD (Marc): the cut of the logo, where two sides meet. Grey is what you give and orange what you get, everywhere.
 * The cut moves with the value of each side; it stops early enough for both figures to stay readable.
 */
export function Seam({give,get,giveText,getText}:{give:number|null;get:number|null;giveText:ReactNode;getText:ReactNode}){
 const sum=(give??0)+(get??0),share=give===null||get===null||!sum?50:100*give/sum;
 return <div className="seam" style={{['--at' as string]:Math.min(68,Math.max(32,share)).toFixed(1)+'%'}}><span className="seam-give"><small>{tr('You offer')}</small><b>{giveText}</b></span><span className="seam-get"><small>{tr('You receive')}</small><b>{getText}</b></span></div>;
}
type Side={label:string;pics:ReactNode;title:string;note:string};
/** S26-AW (Marc): a request as the logo's two pieces, with the pictures inside. `quiet`: you cannot answer it, so the orange stays off. */
export function Duo({give,get,quiet=false}:{give:Side;get:Side;quiet?:boolean}){
 const side=(x:Side,k:'give'|'get')=><div className={'duo-side duo-'+k}><small>{x.label}</small>{x.pics}<div className="duo-text"><strong title={x.title}>{x.title}</strong>{x.note&&<small title={x.note}>{x.note}</small>}</div></div>;
 return <div className={'duo'+(quiet?' duo-quiet':'')}><div className="duo-in">{side(give,'give')}{side(get,'get')}</div></div>;
}
const [LOGO_TOP,LOGO_BOTTOM]=LOGO_PATH.split(' Z M ');
/** Nothing yet: the two pieces of the logo, still apart. */
export function EmptySwap({title,children}:{title:string;children:ReactNode}){return <div className="panel swap-empty"><svg className="swap-apart" viewBox="-14 2 160 132" aria-hidden="true" focusable="false"><path className="apart-give" d={LOGO_TOP+' Z'}/><path className="apart-get" d={'M '+LOGO_BOTTOM}/></svg><h2>{title}</h2>{children}</div>}
