'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {safeInspectLink,itemDetailText,type ItemDetails,type Decoration} from '../api-types';
import {inspectURL,renderURL} from '../preview';
import {decorationLines} from '../accessories';

type PreviewItem=ItemDetails & {title:string;wear:string};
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
export function PreviewButton({item,image}:Props){
 const [open,setOpen]=useState(false);
 const opener=useRef<HTMLButtonElement>(null),wasOpen=useRef(false);
 // The dialog is unmounted on close, so the browser cannot restore focus by itself: send it back to the opener.
 useEffect(()=>{if(wasOpen.current&&!open)opener.current?.focus({preventScroll:true});wasOpen.current=open},[open]);
 // S10-F: the panel is useful when there is an inspect link or something applied to list.
 if(!safeInspectLink(item.inspect_link)&&!(item.stickers?.length||item.attachments?.charms.length))return null;
 return <>
  <button ref={opener} type="button" className="st-preview" title="Stickers, charm and inspect" aria-label={'Details of '+item.title} onClick={()=>setOpen(true)}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/><circle cx="11" cy="11" r="4.3"/><path d="m14 14 4 4"/></svg>
  </button>
  {open&&createPortal(<Inspector item={item} image={image} close={()=>setOpen(false)}/>,document.body)}
 </>;
}
/** S10-D: copy the item certificate (never an account or asset ID) for any external viewer. */
function CopyInspectLink({link}:{link:string}){
 const [state,setState]=useState<'idle'|'copied'|'failed'>('idle');
 useEffect(()=>{if(state==='idle')return;const t=setTimeout(()=>setState('idle'),2000);return()=>clearTimeout(t)},[state]);
 return <button type="button" onClick={()=>{if(!navigator.clipboard){setState('failed');return}navigator.clipboard.writeText(link).then(()=>setState('copied'),()=>setState('failed'))}}>
  {state==='copied'?'Link copied':state==='failed'?'Copy failed':'Copy inspect link'}</button>;
}

/** S10-F: the certificate gives explicit coordinates for very few stickers (6 of 128 on Marc's inventory); default
 * slots depend on each weapon model, which we do not have. So there is no large image pretending to show placement:
 * the panel lists every applied sticker and charm with its data, and "Inspect in game" shows the real placement. */
export function Inspector({item,close}:Props&{close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const inspect=safeInspectLink(item.inspect_link),link=inspectURL(inspect);
 const charms=item.attachments?.charms??[],stickers=item.stickers??[];
 const parts:{part:Decoration;kind:'Sticker'|'Charm'}[]=[
  ...stickers.map((name,i)=>{const p=item.attachments?.stickers[i];return {part:p?.name===name?p:{name,icon:null},kind:'Sticker' as const}}),
  ...charms.map(part=>({part,kind:'Charm' as const}))];
 useEffect(()=>{
  const el=dialog.current!,old=document.body.style.overflow;
  el.showModal();document.body.style.overflow='hidden';
  return ()=>{el.close();document.body.style.overflow=old};
 },[]);
 return <dialog ref={dialog} className="st-inspector st-details" aria-label={'Details of '+item.title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}>
  <section>
   <header><h2>{item.title}</h2><button className="iconbtn" type="button" aria-label="Close details" onClick={close}>×</button></header>
   <div className="st-accessories">
    {parts.length?<ul aria-label="Applied stickers and charm">{parts.map(({part,kind},i)=>{const lines=decorationLines(part,kind,item.accessory_prices);return <li key={i}>
     <Decal part={part} kind={kind} prices={item.accessory_prices}/>
     <span><strong>{lines[0]}</strong>{lines.length>1&&<small>{lines.slice(1).join(' · ')}</small>}</span>
    </li>})}</ul>:<p className="st-none">No stickers or charm applied.</p>}
   </div>
   <footer><strong>{itemDetailText(item)}</strong>
    {(parts.length>0||link)&&<p>{parts.length?'Exact placement depends on the weapon model'+(link?'; Inspect in game shows it as Steam does.':'.'):'Inspect in game shows the item as Steam does.'}</p>}
    {link&&<div className="st-actions"><a className="btn primary sm" href={link} title="Opens this exact item in CS2. Requires the game installed.">Inspect in game</a><CopyInspectLink link={link}/></div>}
   </footer>
  </section>
 </dialog>;
}
