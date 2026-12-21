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
 if(!image&&!safeInspectLink(item.inspect_link))return null;
 return <>
  <button ref={opener} type="button" className="st-preview" title="Inspect item" aria-label={'Inspect '+item.title} onClick={()=>setOpen(true)}>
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

export function Inspector({item,image,close}:Props&{close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [view,setView]=useState<'catalog'|'front'|'back'>('catalog');
 const [zoom,setZoom]=useState(false);
 const [state,setState]=useState<'loading'|'failed'|'ready'>('loading');
 const stage=useRef<HTMLDivElement>(null);
 // 2× starts on the centre of the item, not its top-left corner.
 useEffect(()=>{const el=stage.current;if(zoom&&el){el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;el.scrollTop=(el.scrollHeight-el.clientHeight)/2}},[zoom]);
 const inspect=safeInspectLink(item.inspect_link),link=inspectURL(inspect);
 const key=process.env.NEXT_PUBLIC_INSPEKT_KEY;
 const renders=renderURL(inspect,'front',key);
 const src=view==='catalog'?image:renderURL(inspect,view,key);
 useEffect(()=>{
  const el=dialog.current!,old=document.body.style.overflow;
  el.showModal();document.body.style.overflow='hidden';
  return ()=>{el.close();document.body.style.overflow=old};
 },[]);
 return <dialog ref={dialog} className="st-inspector" aria-label={'Inspect '+item.title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}>
  <section>
   <header><h2>{item.title}</h2><button className="iconbtn" type="button" aria-label="Close preview" onClick={close}>×</button></header>
   <nav aria-label="Item views">
    {(['catalog','front','back'] as const).map(v=>(v==='catalog'?image:renders)&&<button type="button" key={v} aria-pressed={view===v} onClick={()=>{
     if(view!==v||state==='failed'){setView(v);setState('loading');setZoom(false)}
    }}>{v==='catalog'?'Catalog':v==='front'?'Front side':'Back side'}</button>)}
    {/* S10-D: the inspekt.gg landing route stalled on "Opening … in the studio" and its studio needs an internal id we
        do not have. Open the exact item in CS2 instead (the same masked steam:// link Steam itself uses). */}
    {link&&<a href={link} title="Opens this exact item in CS2. Requires the game installed.">Inspect in game</a>}
    {link&&<CopyInspectLink link={link}/>}
   </nav>
   <div ref={stage} className={'st-stage'+(zoom?' is-zoomed':'')}>
    {src&&state!=='failed'&&<img key={src} src={src} alt={item.title+' · '+view} onLoad={()=>setState('ready')} onError={()=>setState('failed')} referrerPolicy={view==='catalog'?'no-referrer':'strict-origin'}/>}
    {src&&state==='loading'&&<span role="status">{view==='catalog'?'Loading image…':'Rendering item…'}</span>}
    {(!src||state==='failed')&&<span role="status">Image unavailable. {inspect?'Use Inspect in CS2 for the in-game view.':''}</span>}
    <Artwork item={item}/>
    {state==='ready'&&src&&<button type="button" aria-label={zoom?'Zoom out':'Zoom in'} onClick={()=>setZoom(!zoom)}>{zoom?'1×':'2×'}</button>}
   </div>
   <footer><strong>{itemDetailText(item)}</strong>
    <p>{view==='catalog'?'Catalog image · Applied items are shown separately.':'Inspekt render · Placement and wear may differ in CS2.'}</p>
    {inspect&&<a className="btn outline sm" href={inspect}>Inspect in CS2</a>}
    {link&&<small>Choosing {renders?'a side or ':''}3D shares the item’s inspect link with Inspekt.</small>}
   </footer>
  </section>
 </dialog>;
}
