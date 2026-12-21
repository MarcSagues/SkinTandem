'use client';
// S10-T (Marc, 2026-12-21, CSFloat as reference, not a copy): the sheet that opens from a market card.
// Left: facts and what the seller accepts. Centre: large image on the rarity colour, price, float bar, actions.
// Right: other listings of the same skin. "Inspect" opens a full-screen viewer with zoom.
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {type Listing,type MarketPage,PriceTag,Availability,AppliedStickers,SkinImage,steamImage,imageFor,wantsText,wearNames,rarityStyle,cardSubtitle,money} from './Market';
import {Artwork} from './ItemPreview';
import {askingPrice,minimumOffer} from '../listing-terms';
import {formatItemFloat,metadataTooltip,safeInspectLink,estimateTooltip,type Api} from '../api-types';
import {inspectURL} from '../preview';
import {fadeBadge} from '../fade';
import {largeImage,floatPercent,similarQuery} from '../listing-detail';
import './listing-detail.css';

function useEscape(handler:()=>void){useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();handler()}};window.addEventListener('keydown',k,true);return()=>window.removeEventListener('keydown',k,true)},[handler])}

function Viewer({listing,src,onClose}:{listing:Listing;src:string|null;onClose:()=>void}){
 const [zoom,setZoom]=useState(false),[origin,setOrigin]=useState('50% 50%');
 useEscape(onClose);
 const link=inspectURL(safeInspectLink(listing.inspect_link));
 return <div className="ld-viewer" role="dialog" aria-modal="true" aria-label={'Inspect '+listing.title} onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div className="ld-viewer-box" style={rarityStyle(listing)}>
   <header><strong>{listing.title}</strong><span>{cardSubtitle(listing)}</span>{link&&<a className="btn sm outline" href={link} title="Opens this exact item in CS2 (needs the game installed)">Inspect in game</a>}<button type="button" className="ld-close" aria-label="Close viewer" onClick={onClose}>×</button></header>
   <div className={'ld-viewer-stage'+(zoom?' zoomed':'')} onClick={()=>setZoom(z=>!z)} onMouseMove={e=>{const r=e.currentTarget.getBoundingClientRect();setOrigin(`${((e.clientX-r.left)/r.width*100).toFixed(1)}% ${((e.clientY-r.top)/r.height*100).toFixed(1)}%`)}}>
    {src?<img src={src} alt={listing.title} referrerPolicy="no-referrer" style={{transformOrigin:origin}}/>:<span className="ld-noimage">No image</span>}
   </div>
   <footer><span>{zoom?'Click to zoom out':'Click to zoom · move the mouse to look around'}</span><span>Steam's image. Exact sticker placement shows in game.</span></footer>
  </div>
 </div>;
}

export default function ListingDetail({listing,api,onClose,onOffer,onProfile,onSelect}:{listing:Listing;api:Api;onClose:()=>void;onOffer:(l:Listing)=>void;onProfile:(ownerId:string)=>void;onSelect:(l:Listing)=>void}){
 const [viewer,setViewer]=useState(false),[similar,setSimilar]=useState<Listing[]|null>(null),[similarTotal,setSimilarTotal]=useState(0);
 const box=useRef<HTMLDivElement>(null);
 useEscape(()=>{if(!viewer)onClose()});
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old}},[]);
 useEffect(()=>{box.current?.focus({preventScroll:true});box.current?.scrollTo?.({top:0})},[listing.listing_id]);
 useEffect(()=>{let live=true;setSimilar(null);api<MarketPage>(similarQuery(listing.title,listing.phase)).then(p=>{if(!live)return;const rest=p.items.filter(x=>x.listing_id!==listing.listing_id);setSimilar(rest.slice(0,12));setSimilarTotal(Math.max(0,p.total-1))}).catch(()=>{if(live)setSimilar([])});return()=>{live=false}},[api,listing.listing_id,listing.title,listing.phase]);
 const steam=steamImage(listing),demo=steam?null:imageFor(listing);
 const big=largeImage(steam)??(demo?'/assets/'+demo:null);
 const fpos=floatPercent(listing.float),fade=fadeBadge(listing.title,listing.paint_seed);
 const ask=askingPrice(listing),min=minimumOffer(listing),link=inspectURL(safeInspectLink(listing.inspect_link));
 const parts=listing.title.split(' | ');
 const facts:[string,string|null][]=[
  ['Wear',wearNames[listing.wear]??listing.wear],['Phase',listing.phase??null],['Float',formatItemFloat(listing.float)||null],['Pattern',listing.paint_seed!=null?String(listing.paint_seed):null],
  ['Fade',fade?fade.value:null],['Finish index',listing.paint_index!=null?String(listing.paint_index):null],['Rarity',listing.rarity??null],['Collection',listing.collection??null]];
 return createPortal(<div className="ld-back" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div ref={box} tabIndex={-1} className="ld-box" role="dialog" aria-modal="true" aria-label={listing.title} style={rarityStyle(listing)}>
   <button type="button" className="ld-close ld-close-main" aria-label="Close" onClick={onClose}>×</button>
   <aside className="ld-info">
    <section className="ld-card">
     <h3>Details</h3>
     <dl className="ld-facts" title={metadataTooltip(listing)}>{facts.filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd className={k==='Rarity'?'ld-rarity':undefined}>{v}</dd></div>)}</dl>
     <AppliedStickers item={listing} expanded/>
    </section>
    <section className="ld-card">
     <h3>Accepts in exchange</h3>
     <p>{wantsText(listing)}</p>
     {listing.accepts_items_i_own&&<p className="ld-good">✓ Accepts items you own</p>}
    </section>
    <section className="ld-card ld-owner">
     <span className="avatar">{listing.owner_name.slice(0,2).toUpperCase()}</span>
     <div><strong>{listing.owner_name}</strong><small>{listing.mine?'Your listing':'Trader'}</small></div>
     <button type="button" className="btn sm" onClick={()=>onProfile(listing.owner_id)}>View profile</button>
    </section>
   </aside>
   <section className="ld-main">
    <header className="ld-title"><h2>{parts.length>1?<><span>{parts[0]} |</span> {parts.slice(1).join(' | ')}</>:listing.title}</h2><p>{cardSubtitle(listing)}</p></header>
    <div className="ld-stage">
     <button type="button" className="ld-stage-image" onClick={()=>setViewer(true)} aria-label={'Inspect '+listing.title}>
      {big?<img src={big} alt="" referrerPolicy="no-referrer"/>:<SkinImage item={listing}/>}
     </button>
     <Artwork item={listing}/>
     <div className="ld-tools">
      <button type="button" className="ld-tool" onClick={()=>setViewer(true)} title="Inspect" aria-label="Inspect full screen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M11 8v6M8 11h6"/></svg></button>
      {link&&<a className="ld-tool" href={link} title="Inspect in game (CS2)" aria-label="Inspect in game"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.6"/></svg></a>}
     </div>
    </div>
    <div className="ld-buy">
     <div className="ld-price"><strong title={estimateTooltip(listing)}><PriceTag item={listing}/></strong>{ask!==null&&<span className="ld-ask">Asking {money(ask)}{min!==null&&<> · min {money(min)}</>}</span>}<Availability item={listing}/></div>
     {fpos!==null&&<div className="ld-float" title={'Float '+formatItemFloat(listing.float)}><div className="ld-floatbar"><i style={{left:fpos+'%'}}/></div><div className="ld-floatnums"><span>{formatItemFloat(listing.float)}</span>{listing.paint_seed!=null&&<span>Pattern {listing.paint_seed}</span>}</div></div>}
     <div className="ld-actions">{listing.mine?<span className="listing-state listed">Your listing</span>:<button type="button" className="btn primary" onClick={()=>onOffer(listing)}>Make offer</button>}<button type="button" className="btn outline" onClick={()=>setViewer(true)}>Inspect</button></div>
    </div>
   </section>
   <aside className="ld-similar" aria-label="Similar listings">
    <h3>Same skin <small>{similar?similarTotal+' other '+(similarTotal===1?'listing':'listings'):''}</small></h3>
    {!similar?<p className="ld-muted">Loading…</p>:!similar.length?<p className="ld-muted">No other listings of this skin right now.</p>:
     <ul>{similar.map(s=>{const p=floatPercent(s.float);return <li key={s.listing_id}><button type="button" style={rarityStyle(s)} onClick={()=>onSelect(s)}>
      <span className="ld-sim-img"><SkinImage item={s}/></span>
      <span className="ld-sim-body"><strong><PriceTag item={s}/></strong><small>{wearNames[s.wear]??s.wear}{s.float!=null?' · '+formatItemFloat(s.float):''}</small>{p!==null&&<span className="ld-sim-float"><i style={{left:p+'%'}}/></span>}<small className="ld-sim-owner">{s.mine?'You':s.owner_name}</small></span>
     </button></li>})}</ul>}
   </aside>
  </div>
  {viewer&&<Viewer listing={listing} src={big} onClose={()=>setViewer(false)}/>}
 </div>,document.body);
}
