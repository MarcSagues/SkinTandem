'use client';
// S10-T (Marc, 2026-12-21, CSFloat as reference, not a copy): the sheet that opens from a market card.
// Left: facts and what the seller accepts. Centre: large image on the rarity colour, price, float bar, actions.
// Right: other listings of the same skin. "Inspect" opens a full-screen viewer with zoom.
import {tr} from '../i18n';
import {SaveButton,type Saved} from './SavedSkins';
import Avatar from './Avatar';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {type Listing,type MarketPage,PriceTag,Availability,AppliedStickers,SkinImage,steamImage,imageFor,wantsText,wearNames,rarityStyle,cardSubtitle,money,Deal} from './Market';
import {Artwork,InspectIcon,InspectViewer} from './ItemPreview';
import {askingPrice,minimumOffer} from '../listing-terms';
import {formatItemFloat,metadataTooltip,safeInspectLink,estimateTooltip,type Api} from '../api-types';
import {inspectURL} from '../preview';
import {fadeBadge} from '../fade';
import {largeImage,floatPercent,similarQuery} from '../listing-detail';
import {useFocusTrap} from '../focus-trap';
import {RepBadge} from './RepBadge';
import './listing-detail.css';
import './viewer-3d.css';

function useEscape(handler:()=>void){useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();handler()}};window.addEventListener('keydown',k,true);return()=>window.removeEventListener('keydown',k,true)},[handler])}

/** S06-M: a listing can be sent to a friend. Phones open their own share sheet. */
function CopyLink({id,title}:{id:string;title:string}){
 const [done,setDone]=useState(false);
 async function share(){const url=window.location.origin+'/market?listing='+encodeURIComponent(id);
  try{if(navigator.share&&matchMedia('(pointer:coarse)').matches)await navigator.share({title,url});else{await navigator.clipboard.writeText(url);setDone(true);setTimeout(()=>setDone(false),2000)}}catch{/* Closing the share sheet is not an error. */}}
 return <button type="button" className="btn outline" onClick={()=>void share()} aria-live="polite">{done?tr('Link copied'):tr('Share')}</button>;
}
export default function ListingDetail({saved,onSignIn,listing,api,onClose,onOffer,onEdit,onProfile,onSelect}:{saved?:Saved;onSignIn?:()=>void;listing:Listing;api:Api;onClose:()=>void;onOffer:(l:Listing)=>void;onEdit?:(l:Listing)=>void;onProfile:(ownerId:string)=>void;onSelect:(l:Listing)=>void}){
 const [viewer,setViewer]=useState(false),[similar,setSimilar]=useState<Listing[]|null>(null),[similarTotal,setSimilarTotal]=useState(0),[fromTrader,setFromTrader]=useState(false);
 const box=useRef<HTMLDivElement>(null);
 const closeViewer=useCallback(()=>setViewer(false),[]);
 // S20-E: over the sign-in dialog this sheet gives up the keyboard.
 const under=()=>!!document.querySelector('[data-top-dialog]');
 useFocusTrap(box,!viewer);
 useEscape(()=>{if(!viewer&&!under())onClose()});
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old}},[]);
 useEffect(()=>{box.current?.focus({preventScroll:true});box.current?.scrollTo?.({top:0})},[listing.listing_id]);
 // S06-F: with no other listing of the same skin, the column shows what else this trader has; with neither, it goes away.
 // S26-AW (Marc): it has its own scroll and brings the next ones when you reach the end.
 const [more,setMore]=useState<{path:string;cursor:string}|null>(null),[moreState,setMoreState]=useState<''|'loading'|'failed'>(''),end=useRef<HTMLLIElement>(null),list=useRef<HTMLUListElement>(null);
 useEffect(()=>{let live=true;setSimilar(null);setFromTrader(false);setMore(null);setMoreState('');void (async()=>{
  const others=async(path:string)=>{const p=await api<MarketPage>(path),rest=p.items.filter(x=>x.listing_id!==listing.listing_id);return {rest,path,cursor:p.nextCursor,total:p.total-(p.items.length-rest.length)}};
  try{let r=await others(similarQuery(listing.title,listing.phase)),trader=false;
   if(!r.rest.length&&!listing.mine&&listing.owner_id){r=await others('/market?owner='+encodeURIComponent(listing.owner_id)+'&limit=24');trader=true}
   if(live){setFromTrader(trader);setSimilarTotal(r.total);setSimilar(r.rest);setMore(r.cursor?{path:r.path,cursor:r.cursor}:null);list.current?.scrollTo?.({top:0})}}
  catch{if(live)setSimilar([])}})();return()=>{live=false}},[api,listing.listing_id,listing.title,listing.phase,listing.owner_id,listing.mine]);
 const current=useRef(listing.listing_id);current.current=listing.listing_id;
 const next=useCallback(async()=>{if(!more)return;const of=current.current;setMoreState('loading');
  try{const p=await api<MarketPage>(more.path+'&cursor='+encodeURIComponent(more.cursor));if(current.current!==of)return;
   setSimilar(old=>{const have=new Set((old??[]).map(x=>x.listing_id));return [...(old??[]),...p.items.filter(x=>x.listing_id!==of&&!have.has(x.listing_id))]});setMore(p.nextCursor?{path:more.path,cursor:p.nextCursor}:null);setMoreState('')}
  catch{if(current.current===of)setMoreState('failed')}},[api,more]);
 useEffect(()=>{const el=end.current;if(!el||!more||moreState)return;const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))void next()});o.observe(el);return()=>o.disconnect()},[more,moreState,next]);
 const steam=steamImage(listing),demo=steam?null:imageFor(listing);
 const big=largeImage(steam)??(demo?'/assets/'+demo:null);
 const fpos=floatPercent(listing.float),fade=fadeBadge(listing.title,listing.paint_seed);
 const ask=askingPrice(listing),min=minimumOffer(listing),link=inspectURL(safeInspectLink(listing.inspect_link));
 const parts=listing.title.split(' | ');
 const facts:[string,string|null][]=[
  [tr('Wear'),wearNames[listing.wear]??listing.wear],[tr('Phase'),listing.phase??null],[tr('Float'),formatItemFloat(listing.float)||null],[tr('Pattern'),listing.paint_seed!=null?String(listing.paint_seed):null],
  [tr('Fade'),fade?fade.value:null],[tr('Finish index'),listing.paint_index!=null?String(listing.paint_index):null],[tr('Rarity'),listing.rarity??null],[tr('Collection'),listing.collection??null]];
 return createPortal(<div className="ld-back" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div ref={box} tabIndex={-1} className={'ld-box'+(similar&&!similar.length?' ld-solo':'')} role="dialog" aria-modal="true" aria-label={listing.title} style={rarityStyle(listing)}>
   <button type="button" className="ld-close ld-close-main" aria-label={tr('Close')} onClick={onClose}>×</button>
   <aside className="ld-info">
    <section className="ld-card">
     <h3>{tr('Details')}</h3>
     <dl className="ld-facts" title={metadataTooltip(listing)}>{facts.filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd className={k===tr('Rarity')?'ld-rarity':undefined}>{v}</dd></div>)}</dl>
     <AppliedStickers item={listing} expanded/>
    </section>
    <section className="ld-card">
     <h3>{tr('Accepts in exchange')}</h3>
     <p>{wantsText(listing)}</p>
     {listing.accepts_items_i_own&&<p className="ld-good">{tr('✓ Accepts items you own')}</p>}
    </section>
    {onSignIn?<section className="ld-card ld-guest"><h3>{tr('Trader')}</h3><p>{tr('Sign in to see who has it and make an offer.')}</p><button type="button" className="btn sm" onClick={onSignIn}>{tr('Sign in')}</button></section>:<section className="ld-card ld-owner">
     <Avatar name={listing.owner_name} hash={listing.owner_avatar}/>
     <div><strong>{listing.owner_name}</strong><small>{listing.mine?tr('Your listing'):tr('Trader')}</small><RepBadge at={listing.owner_rep_at}/></div>
     <button type="button" className="btn sm" onClick={()=>onProfile(listing.owner_id)}>{tr('View profile')}</button>
    </section>}
   </aside>
   <section className="ld-main">
    <header className="ld-title"><h2>{parts.length>1?<><span>{parts[0]} |</span> {parts.slice(1).join(' | ')}</>:listing.title}</h2><p>{cardSubtitle(listing)}</p></header>
    <div className="ld-stage">
     <button type="button" className="ld-stage-image" onClick={()=>setViewer(true)} aria-label={tr('Inspect ')+listing.title}>
      {big?<img src={big} alt="" referrerPolicy="no-referrer"/>:<SkinImage item={listing}/>}
     </button>
     <Artwork item={listing}/>
     <div className="ld-tools">
      <button type="button" className="ld-tool" onClick={()=>setViewer(true)} title={tr('Inspect')} aria-label={tr('Inspect full screen')}><InspectIcon/></button>
      {link&&<a className="ld-tool" href={link} title={tr('Inspect in game (CS2)')} aria-label={tr('Inspect in game')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.6"/></svg></a>}
     </div>
    </div>
    <div className="ld-buy">
     <div className="ld-price"><strong title={estimateTooltip(listing)}><PriceTag item={listing}/></strong>{ask!==null&&<span className="ld-ask">{tr('Asking')}{' '}{money(ask)}<Deal item={listing}/>{min!==null&&<> {' '}{tr('· min')}{' '}{money(min)}</>}</span>}<Availability item={listing}/></div>
     {fpos!==null&&<div className="ld-float" title={tr('Float ')+formatItemFloat(listing.float)}><div className="ld-floatbar"><i style={{left:fpos+'%'}}/></div><div className="ld-floatnums"><span>{formatItemFloat(listing.float)}</span>{listing.paint_seed!=null&&<span>{tr('Pattern')}{' '}{listing.paint_seed}</span>}</div></div>}
     <div className="ld-actions">{listing.mine&&onEdit?<button type="button" className="btn primary" onClick={()=>onEdit(listing)}>{tr('Edit listing')}</button>:listing.mine?<span className="listing-state listed">{tr('Your listing')}</span>:<button type="button" className="btn primary" onClick={()=>onOffer(listing)}>{tr('Make offer')}</button>}<button type="button" className="btn outline" onClick={()=>setViewer(true)}>{tr('Inspect')}</button><CopyLink id={listing.listing_id} title={listing.title}/>{saved&&!listing.mine&&<SaveButton title={listing.title} on={saved.has(listing.listing_id)} onToggle={()=>saved.toggle(listing.listing_id)}/>}</div>
    </div>
   </section>
   {!(similar&&!similar.length)&&<aside className="ld-similar" aria-label={fromTrader?tr('More from this trader'):tr('Similar listings')}>
    <h3>{fromTrader?tr('More from ')+listing.owner_name:tr('Same skin')} <small>{similar?(similarTotal===1?tr('1 more'):tr('{0} more',similarTotal)):''}</small></h3>
    {!similar?<div role="status" className="ld-sk"><span className="sr-only">{tr('Loading other listings…')}</span><i className="sk"/><i className="sk"/><i className="sk"/></div>:
     <ul ref={list}>{similar.map(s=>{const p=floatPercent(s.float);return <li key={s.listing_id}><button type="button" style={rarityStyle(s)} onClick={()=>onSelect(s)}>
      <span className="ld-sim-img"><SkinImage item={s}/></span>
      <span className="ld-sim-body">{fromTrader&&<small className="ld-sim-name" title={s.title}>{s.title}</small>}<strong><PriceTag item={s}/></strong><small>{wearNames[s.wear]??s.wear}{s.float!=null?' · '+formatItemFloat(s.float):''}</small>{p!==null&&<span className="ld-sim-float"><i style={{left:p+'%'}}/></span>}{!fromTrader&&!onSignIn&&<small className="ld-sim-owner">{s.mine?tr('You'):s.owner_name}</small>}</span>
     </button></li>})}
      {more&&<li ref={end} className="ld-more">{moreState==='failed'?<button type="button" className="btn outline" onClick={()=>void next()}>{tr('Load more')}</button>:<div role="status" className="ld-sk"><span className="sr-only">{tr('Loading other listings…')}</span><i className="sk"/><i className="sk"/></div>}</li>}</ul>}
   </aside>}
  </div>
  {viewer&&<InspectViewer item={listing} image={big} close={closeViewer}/>}
 </div>,document.body);
}
