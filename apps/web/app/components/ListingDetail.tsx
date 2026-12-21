'use client';
// S10-T (Marc, 2026-12-21, CSFloat as reference, not a copy): the sheet that opens from a market card.
// Left: facts and what the seller accepts. Centre: large image on the rarity colour, price, float bar, actions.
// Right: other listings of the same skin. "Inspect" opens a full-screen viewer with zoom.
import Avatar from './Avatar';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {type Listing,type MarketPage,PriceTag,Availability,AppliedStickers,SkinImage,steamImage,imageFor,wantsText,wearNames,rarityStyle,cardSubtitle,money} from './Market';
import {Artwork,InspectViewer} from './ItemPreview';
import {askingPrice,minimumOffer} from '../listing-terms';
import {formatItemFloat,metadataTooltip,safeInspectLink,estimateTooltip,type Api} from '../api-types';
import {inspectURL} from '../preview';
import {fadeBadge} from '../fade';
import {largeImage,floatPercent,similarQuery} from '../listing-detail';
import {useFocusTrap} from '../focus-trap';
import './listing-detail.css';

function useEscape(handler:()=>void){useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();handler()}};window.addEventListener('keydown',k,true);return()=>window.removeEventListener('keydown',k,true)},[handler])}

export default function ListingDetail({listing,api,onClose,onOffer,onProfile,onSelect}:{listing:Listing;api:Api;onClose:()=>void;onOffer:(l:Listing)=>void;onProfile:(ownerId:string)=>void;onSelect:(l:Listing)=>void}){
 const [viewer,setViewer]=useState(false),[similar,setSimilar]=useState<Listing[]|null>(null),[similarTotal,setSimilarTotal]=useState(0),[fromTrader,setFromTrader]=useState(false);
 const box=useRef<HTMLDivElement>(null);
 const closeViewer=useCallback(()=>setViewer(false),[]);
 useFocusTrap(box,!viewer);
 useEscape(()=>{if(!viewer)onClose()});
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old}},[]);
 useEffect(()=>{box.current?.focus({preventScroll:true});box.current?.scrollTo?.({top:0})},[listing.listing_id]);
 // S06-F: with no other listing of the same skin, the column shows what else this trader has; with neither, it goes away.
 useEffect(()=>{let live=true;setSimilar(null);setFromTrader(false);void (async()=>{
  const others=async(path:string)=>{const p=await api<MarketPage>(path),rest=p.items.filter(x=>x.listing_id!==listing.listing_id);return {rest:rest.slice(0,12),total:p.total-(p.items.length-rest.length)}};
  try{let r=await others(similarQuery(listing.title,listing.phase)),trader=false;
   if(!r.rest.length&&!listing.mine){r=await others('/market?owner='+encodeURIComponent(listing.owner_id)+'&limit=13');trader=true}
   if(live){setFromTrader(trader);setSimilarTotal(r.total);setSimilar(r.rest)}}
  catch{if(live)setSimilar([])}})();return()=>{live=false}},[api,listing.listing_id,listing.title,listing.phase,listing.owner_id,listing.mine]);
 const steam=steamImage(listing),demo=steam?null:imageFor(listing);
 const big=largeImage(steam)??(demo?'/assets/'+demo:null);
 const fpos=floatPercent(listing.float),fade=fadeBadge(listing.title,listing.paint_seed);
 const ask=askingPrice(listing),min=minimumOffer(listing),link=inspectURL(safeInspectLink(listing.inspect_link));
 const parts=listing.title.split(' | ');
 const facts:[string,string|null][]=[
  ['Wear',wearNames[listing.wear]??listing.wear],['Phase',listing.phase??null],['Float',formatItemFloat(listing.float)||null],['Pattern',listing.paint_seed!=null?String(listing.paint_seed):null],
  ['Fade',fade?fade.value:null],['Finish index',listing.paint_index!=null?String(listing.paint_index):null],['Rarity',listing.rarity??null],['Collection',listing.collection??null]];
 return createPortal(<div className="ld-back" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div ref={box} tabIndex={-1} className={'ld-box'+(similar&&!similar.length?' ld-solo':'')} role="dialog" aria-modal="true" aria-label={listing.title} style={rarityStyle(listing)}>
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
     <Avatar name={listing.owner_name} hash={listing.owner_avatar}/>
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
   {!(similar&&!similar.length)&&<aside className="ld-similar" aria-label={fromTrader?'More from this trader':'Similar listings'}>
    <h3>{fromTrader?'More from '+listing.owner_name:'Same skin'} <small>{similar?similarTotal+' '+(fromTrader?'':'other ')+(similarTotal===1?'listing':'listings'):''}</small></h3>
    {!similar?<div role="status" className="ld-sk"><span className="sr-only">Loading other listings…</span><i className="sk"/><i className="sk"/><i className="sk"/></div>:
     <ul>{similar.map(s=>{const p=floatPercent(s.float);return <li key={s.listing_id}><button type="button" style={rarityStyle(s)} onClick={()=>onSelect(s)}>
      <span className="ld-sim-img"><SkinImage item={s}/></span>
      <span className="ld-sim-body">{fromTrader&&<small className="ld-sim-name" title={s.title}>{s.title}</small>}<strong><PriceTag item={s}/></strong><small>{wearNames[s.wear]??s.wear}{s.float!=null?' · '+formatItemFloat(s.float):''}</small>{p!==null&&<span className="ld-sim-float"><i style={{left:p+'%'}}/></span>}{!fromTrader&&<small className="ld-sim-owner">{s.mine?'You':s.owner_name}</small>}</span>
     </button></li>})}</ul>}
   </aside>}
  </div>
  {viewer&&<InspectViewer item={listing} image={big} close={closeViewer}/>}
 </div>,document.body);
}
