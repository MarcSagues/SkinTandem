'use client';
import {tr} from '../i18n';
import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {safeInspectLink,itemDetailText,type ItemDetails,type Decoration} from '../api-types';
import {inspectURL,viewerURL} from '../preview';
import Viewer3D,{ModeBar} from './Viewer3D';
import {readMode,subjectOf,type Mode} from '../viewer-options';
import {decorationLines} from '../accessories';
import {useFocusTrap} from '../focus-trap';

type PreviewItem=ItemDetails & {title:string;wear:string;rarity_color?:string|null};
/** S07-E: hover, focus or tap shows a CSFloat-style tooltip. Rendered in <body> so the card never clips it. */
function Decal({part,kind,prices}:{part:Decoration;kind:'Sticker'|'Charm';prices?:Record<string,number>|null}){
 const [failed,setFailed]=useState(false);
 const [tip,setTip]=useState<{x:number;y:number}|null>(null);
 const ref=useRef<HTMLSpanElement>(null);
 const lines=decorationLines(part,kind,prices);
 const show=()=>{const r=ref.current?.getBoundingClientRect();if(r)setTip({x:Math.min(Math.max(r.left+r.width/2,120),window.innerWidth-120),y:r.bottom+6})};
 const hide=()=>setTip(null);
 useEffect(()=>{if(!tip)return;const close=()=>setTip(null);window.addEventListener('scroll',close,true);return()=>window.removeEventListener('scroll',close,true)},[tip]);
 return <span ref={ref} className="st-decal" role="img" tabIndex={0} aria-label={[kind+' · '+part.name,...lines.slice(1)].join(', ')}
   onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onClick={e=>{e.stopPropagation();tip?hide():show()}}>
  {part.icon&&!failed?<img src={part.icon} loading="lazy" alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span aria-hidden>{part.name.slice(0,2).toUpperCase()}</span>}
  {tip&&createPortal(<span className="st-tip" role="tooltip" style={{left:tip.x,top:tip.y}}>{lines.map((l,i)=><span key={i} className={i===0?'st-tip-title':undefined}>{l}</span>)}</span>,document.body)}
 </span>;
}
export function Artwork({item}:{item:ItemDetails}){
 const charms=item.attachments?.charms??[],stickers=item.stickers??[];
 if(!charms.length&&!stickers.length)return null;
 return <div className="st-artwork">
  {charms.map(c=><Decal key={c.name+c.icon} part={c} kind="Charm" prices={item.accessory_prices}/>)}
  {/* --decals lets CSS shrink the row so up to five stickers never run under the inspect/zoom button. */}
  <div style={{'--decals':Math.max(stickers.length,1)} as CSSProperties}>{stickers.map((name,i)=>{
   const part=item.attachments?.stickers[i];
   const known=part?.name===name?part:{name,icon:null};
   return <Decal key={i+name+known.icon} part={known} kind="Sticker" prices={item.accessory_prices}/>;
  })}</div>
 </div>;
}
type Props={item:PreviewItem;image:string|null};
const MODE='skintandem.viewer3d.mode';
export function PreviewButton({item,image}:Props){
 const [open,setOpen]=useState(false);
 const opener=useRef<HTMLButtonElement>(null),wasOpen=useRef(false);
 const closeViewer=useCallback(()=>setOpen(false),[]);
 // The dialog is unmounted on close, so the browser cannot restore focus by itself: send it back to the opener.
 useEffect(()=>{if(wasOpen.current&&!open)opener.current?.focus({preventScroll:true});wasOpen.current=open},[open]);
 // S10-U: the magnifier opens the full-screen viewer whenever there is an image (or an inspect link / accessories).
 if(!image&&!safeInspectLink(item.inspect_link)&&!viewerURL(item)&&!(item.stickers?.length||item.attachments?.charms.length))return null;
 return <>
  <button ref={opener} type="button" className="st-preview" title={tr('Inspect')} aria-label={tr('Inspect ')+item.title} onClick={e=>{e.stopPropagation();setOpen(true)}}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/><circle cx="11" cy="11" r="4.3"/><path d="m14 14 4 4"/></svg>
  </button>
  {open&&createPortal(<InspectViewer item={item} image={image} close={closeViewer}/>,document.body)}
 </>;
}
/** S10-D: copy the item certificate (never an account or asset ID) for any external viewer. */
function CopyInspectLink({link}:{link:string}){
 const [state,setState]=useState<'idle'|'copied'|'failed'>('idle');
 useEffect(()=>{if(state==='idle')return;const t=setTimeout(()=>setState('idle'),2000);return()=>clearTimeout(t)},[state]);
 return <button type="button" onClick={()=>{if(!navigator.clipboard){setState('failed');return}navigator.clipboard.writeText(link).then(()=>setState('copied'),()=>setState('failed'))}}>
  {state==='copied'?tr('Link copied'):state==='failed'?tr('Copy failed'):tr('Copy inspect link')}</button>;
}

/**
 * S10-U (Marc, 2026-12-21): the magnifier opens a full-screen viewer, as on CSFloat: Steam's large image with zoom,
 * every applied sticker and charm with its data, and «Inspect in game» / «Copy inspect link». The certificate gives
 * sticker coordinates for very few items, so placement is not drawn on the image; the game shows it exactly.
 * S26-AL (Marc, 2026-12-26): weapons, knives and gloves open in 3D (SkinHub), and every control is inside the viewer
 * (S26-AM). The photo takes over if the viewer fails.
 */
export function InspectViewer({item,image,close}:Props&{close:()=>void}){
 // S26-AN (Marc): the photo first; afterwards, what this person had open last. Nothing goes to SkinHub until they ask for 3D.
 const can3D=!!viewerURL(item),[mode,setMode]=useState<Mode>(()=>{if(!can3D)return 'photo';try{return readMode(localStorage.getItem(MODE))}catch{return 'photo'}});
 const [opened,setOpened]=useState(mode!=='photo'),[failed,setFailed]=useState(false),live=mode!=='photo',src=opened?viewerURL(item,live?mode:'gun'):null;
 const pick=(m:Mode)=>{setZoom(false);setFailed(false);setMode(m);if(m!=='photo')setOpened(true);try{localStorage.setItem(MODE,m)}catch{/* private window */}};
 const [zoom,setZoom]=useState(false),[origin,setOrigin]=useState('50% 50%');
 const box=useRef<HTMLDivElement>(null);useFocusTrap(box);
 const inspect=safeInspectLink(item.inspect_link),link=inspectURL(inspect);
 const charms=item.attachments?.charms??[],stickers=item.stickers??[];
 const parts:{part:Decoration;kind:'Sticker'|'Charm'}[]=[
  ...stickers.map((name,i)=>{const p=item.attachments?.stickers[i];return {part:p?.name===name?p:{name,icon:null},kind:'Sticker' as const}}),
  ...charms.map(part=>({part,kind:'Charm' as const}))];
 const rarity=item.rarity_color&&/^[0-9a-f]{6}$/i.test(item.rarity_color)?{['--rarity' as string]:'#'+item.rarity_color} as CSSProperties:undefined;
 useEffect(()=>{
  const old=document.body.style.overflow;document.body.style.overflow='hidden';
  const k=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!box.current?.querySelector('.v3-panel')){e.stopPropagation();close()}};window.addEventListener('keydown',k,true);
  return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',k,true)};
 },[close]);
 return <div className="ld-viewer" role="dialog" aria-modal="true" aria-label={tr('Inspect ')+item.title}
  // S10-V (Marc): React events bubble out of a portal to the card that opened it; stop them here so a click outside
  // the viewer only closes it and never also opens the item sheet behind.
  onMouseDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close()}}>
  <div ref={box} tabIndex={-1} className="ld-viewer-box" style={rarity}>
   <header><strong>{item.title}</strong>{/* Stickers and charm have their own list below. */}<span className="ld-viewer-facts">{itemDetailText({...item,paint_index:null,stickers:null,attachments:null})}</span>
    {link&&<span className="ld-viewer-actions"><a className="btn sm primary" href={link} title={tr('Opens this exact item in CS2. Requires the game installed.')}>{tr('Inspect in game')}</a><CopyInspectLink link={link}/></span>}
    <button type="button" className="ld-close" aria-label={tr('Close viewer')} onClick={close}>×</button></header>
   {src&&<Viewer3D src={src} poster={image} title={item.title} mode={mode} onMode={pick} onFail={()=>{setFailed(true);setOpened(false);setMode('photo')}}/>}
   {!live&&
   <div className={'ld-viewer-stage'+(zoom?' zoomed':'')} onClick={()=>setZoom(z=>!z)} onMouseMove={e=>{const r=e.currentTarget.getBoundingClientRect();setOrigin(`${((e.clientX-r.left)/r.width*100).toFixed(1)}% ${((e.clientY-r.top)/r.height*100).toFixed(1)}%`)}}>
    {image?<img src={image} alt={item.title} referrerPolicy="no-referrer" style={{transformOrigin:origin}}/>:<span className="ld-noimage">{tr('No image')}</span>}
    {can3D&&<div className="v3-photo">{failed&&<span role="status">{tr('The 3D view is not available right now. This is the photo.')}</span>}<div className="v3-bar" onClick={e=>e.stopPropagation()}><ModeBar mode="photo" subject={subjectOf(item.title)} pick={pick}/></div></div>}
   </div>}
   {parts.length>0&&<ul className="ld-viewer-parts" aria-label={tr('Applied stickers and charm')}>{parts.map(({part,kind},i)=>{const lines=decorationLines(part,kind,item.accessory_prices);return <li key={i}>
    <Decal part={part} kind={kind} prices={item.accessory_prices}/><span><strong>{lines[0]}</strong>{lines.length>1&&<small>{lines.slice(1).join(' · ')}</small>}</span></li>})}</ul>}
   <footer className={live?(parts.length>0&&!inspect?'live lacks':'live'):undefined}>{live?<><span>{mode==='hands'?tr('First-person view, as in the game'):tr('Drag to turn it · scroll or pinch to zoom')}</span><span className="ld-viewer-credit">{parts.length>0&&!inspect?tr('3D view by SkinHub, without the stickers and charm'):tr('3D view by SkinHub')}</span></>:<><span><span className="touch-only">{tr('Tap to zoom')}</span><span className="mouse-only">{zoom?tr('Click to zoom out'):tr('Click to zoom · move the mouse to look around')}</span></span><span>{parts.length?tr('Exact sticker placement depends on the weapon model')+(link?tr('; Inspect in game shows it as Steam does.'):'.'):tr('Steam\'s image.')}</span></>}</footer>
  </div>
 </div>;
}
