'use client';

import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ITEM_CATEGORIES,categorySingular,railCategories,isSkinCategory} from '../categories';
import {askingPrice,minimumOffer} from '../listing-terms';
import {stickerLabel,estimateTooltip,formatItemFloat,metadataTooltip,safeInspectLink,type ItemDetails} from '../api-types';
import {compareEstimate} from '../trade-view';
import {Artwork,PreviewButton} from './ItemPreview';
import './market-inventory.css';

/** Asset fields shared by the read-only market and the owner's inventory. Prices are integer euro cents. */
export type Item = ItemDetails & {
 id:string; owner_id:string; title:string; category:string; wear:string; phase:string|null;
 price_minor:number; tradable:boolean; listed:boolean; float?:string|number|null;
 catalog_key?:string; source?:string|null; sampled_at?:string|null; price_source?:string|null; price_observed_at?:string|null; reserved?:boolean;
 listing_id?:string|null; wanted_kind?:string|null; wanted_category?:string|null; ask_margin_pct?:number|null; max_discount_pct?:number|null;
 /** A missing catalog quote remains unavailable, never a zero-value estimate. */
 price_known?:boolean; icon_path?:string|null; sync_required?:boolean;
 wanted_title?:string|null; wanted_min_minor?:number|null; wanted_max_minor?:number|null;
};
export type Listing=Item & {listing_id:string;owner_name:string;accepts_items_i_own:boolean;mine?:boolean};
export type OfferPrefill={recipientId:string;recipientName:string;offeredAssetIds:string[];requestedAssetIds:string[]};

const currency=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',minimumFractionDigits:2});
export const money=(cents:number)=>currency.format(cents/100);
/** Unavailable prices must never be shown as €0.00. */
export const hasPrice=(item:Pick<Item,'price_known'|'price_minor'>)=>item.price_known!==false&&item.price_minor>0;
export function PriceTag({item}:{item:Item}){return hasPrice(item)?<>{money(item.price_minor)}<span className="est">est.</span></>:<span className="no-price">{!item.phase&&/\| (Gamma )?Doppler$/i.test(item.title)?'Phase needed':'No price yet'}</span>}
const STEAM_ICON=/^[A-Za-z0-9_-]{1,2048}$/;
export const steamImage=(item:Pick<Item,'icon_path'>)=>item.icon_path&&STEAM_ICON.test(item.icon_path)?`https://community.cloudflare.steamstatic.com/economy/image/${item.icon_path}/256fx256f`:null;
export const categories:ReadonlyArray<{id:string;name:string;image?:string;singular?:string}>=[{id:'all',name:'All items'},...ITEM_CATEGORIES];
export const wearNames:Record<string,string>={FN:'Factory New',MW:'Minimal Wear',FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
const assetImages:Record<string,string>={
 'karambit-tiger-tooth':'tigertooth.png','ak47-vulcan':'vulcan.png','sport-gloves-vice':'vice.png',
 'm9-bayonet-doppler':'m9.png','ak47-redline':'redline.png','butterfly-knife-doppler':'butterfly.png'
};
export function imageFor(item:Item):string|null{
 if(item.catalog_key && assetImages[item.catalog_key]) return assetImages[item.catalog_key]!;
 const title=item.title.toLowerCase();
 const byTitle:[string,string][]=[['karambit | tiger tooth','tigertooth.png'],['ak-47 | vulcan','vulcan.png'],['sport gloves | vice','vice.png'],['m9 bayonet | doppler','m9.png'],['ak-47 | redline','redline.png'],['butterfly knife | doppler','butterfly.png']];
 return byTitle.find(([name])=>title.replace(/^★ /,'')===name)?.[1]??null;
}
export function wantsText(item:Item):string {
 switch(item.wanted_kind){
  case 'category':return `Any ${categorySingular(item.wanted_category)}`;
  case 'item':return item.wanted_title??'Specific skin';
  case 'range':return item.wanted_min_minor!=null&&item.wanted_max_minor!=null?`${money(item.wanted_min_minor)}–${money(item.wanted_max_minor)}`:'Value range';
  default:return 'Open to offers';
 }
}
export function estimateTitle(item:Item){return estimateTooltip(item)}
function normalized(s:string){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
function editDistance(a:string,b:string):number{
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min((next[j]??0)+1,(prev[j+1]??0)+1,(prev[j]??0)+(a[i]===b[j]?0:1)));prev=next;}
 return prev[b.length]??0;
}
/** Short queries stay exact; longer words tolerate common one-/two-character typos. */
export function fuzzyMatches(value:string,query:string){
 const source=normalized(value), q=normalized(query);
 if(!q||source.includes(q))return true;
 const words=source.split(' ');
 return q.split(' ').every(term=>words.some(word=>word.includes(term)||
  (term.length>=4&&Math.abs(term.length-word.length)<=2&&editDistance(term,word)<=(term.length>=8?2:1))));
}
function icon(name:'search'|'grid'|'list'|'close'|'filter'|'check'|'more'|'arrow'|'lock'){
 const paths={search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,grid:<><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></>,list:<><path d="M4 5h16M4 12h16M4 19h16"/></>,close:<path d="m6 6 12 12M18 6 6 18"/>,filter:<><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></>,check:<path d="m5 12 4 4L19 6"/>,more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,arrow:<path d="m9 6 6 6-6 6"/>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>};
 return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">{paths[name]}</svg>;
}
export function SkinImage({item}:{item:Item}){
 const steam=steamImage(item);
 if(steam)return <img src={steam} alt={item.title} loading="lazy" referrerPolicy="no-referrer"/>;
 const image=imageFor(item);
 return image?<img src={`/assets/${image}`} alt={item.title} loading="lazy"/>:<span className="skin-image-empty">{item.title}</span>;
}
export function Availability({item}:{item:Item}){
 return <span className={`available${!item.tradable||item.reserved?' lock':''}`}>{icon(!item.tradable||item.reserved?'lock':'check')}{item.reserved?'Reserved':item.sync_required?'Sync required':item.tradable?'Tradable':'Trade locked'}</span>;
}
export function SkinVisual({item,onClick}:{item:Item;onClick?:()=>void}){
 const url=steamImage(item)?.replace('/256fx256f','/1024fx768f');
 const demo=url?null:imageFor(item);
 const content=<><span className="visual-meta"><span className="wear">{item.wear}</span></span><SkinImage item={item}/></>;
 return <div className="itemvisual">
  {onClick?<button type="button" className="skin-visual-button" onClick={onClick}><span className="sr-only">View </span>{content}</button>:content}
  <Artwork item={item}/>
  <PreviewButton item={item} image={url??(demo?'/assets/'+demo:null)}/>
 </div>;
}
export function AppliedStickers({item,expanded=false}:{item:ItemDetails;expanded?:boolean}){
 const n=item.stickers?.length??0,charm=item.attachments?.charms[0]?.name;
 if(!n&&!charm)return null;
 const label=[stickerLabel(item.stickers),charm&&'Charm · '+charm].filter(Boolean).join(' · ');
 const title=[n?n+' applied '+(n===1?'sticker':'stickers'):null,charm&&'1 charm'].filter(Boolean).join(' + ');
 if(expanded)return <div className="applied-stickers"><strong>{title}</strong><p>{label}</p></div>;
 return <details className="applied-stickers"><summary title={label}>{title}</summary><p>{label}</p></details>;
}
export function SkinInfo({item,onClick,children}:{item:Item;onClick?:()=>void;children?:ReactNode}){
 const parts=item.title.split(' | '),display=parts.length>1?parts.slice(1).join(' | '):item.title;
 const float=item.float==null?null:Number(item.float),valid=float!=null&&Number.isFinite(float);
 return <div className="itembody">
  {parts.length>1&&<div className="itemtype">{parts[0]}</div>}
  {onClick?<button type="button" className="itemname skin-title-button" title={item.title} onClick={onClick}>{display}</button>:<div className="itemname" title={item.title}>{display}</div>}
  <div className="pricebar"><span className="price" title={estimateTitle(item)}><PriceTag item={item}/></span><Availability item={item}/></div>
  {askingPrice(item)!==null&&<div className="asking-line" title="Asking price = estimate + the seller's margin. A minimum only warns; offers are never blocked.">Asking {money(askingPrice(item)!)}{minimumOffer(item)!==null&&<> · min {money(minimumOffer(item)!)}</>}</div>}
  {/* S07-F/S07-E: stickers, cases, graffiti… have no float or exterior. */}
  {isSkinCategory(item.category)||valid?<div className="itemdata"><span title={metadataTooltip(item)}>{valid?formatItemFloat(item.float):'Float unavailable'}</span><span>{item.phase??(/\| (Gamma )?Doppler$/i.test(item.title)?'Phase unknown':wearNames[item.wear]??item.wear)}</span></div>:<div className="itemdata"><span>{categorySingular(item.category).replace(/^./,c=>c.toUpperCase())}</span></div>}
  {valid&&<div className="floatline" title={`Float ${formatItemFloat(item.float)}`}><i style={{left:`${Math.min(100,Math.max(0,float!*100))}%`}}/></div>}
  {(item.paint_seed!=null||item.paint_index!=null)&&<div className="itemdata" title={metadataTooltip(item)}><span>{item.paint_seed!=null?'Pattern #'+item.paint_seed:''}</span>{item.paint_index!=null&&<span>Finish #{item.paint_index}</span>}</div>}
  <AppliedStickers item={item}/>
  {children}
 </div>;
}
export function LocalModal({title,onClose,children,footer}:{title:string;onClose:()=>void;children:ReactNode;footer?:ReactNode}){
 const dialog=useRef<HTMLDivElement>(null),closeRef=useRef(onClose);
 closeRef.current=onClose;
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.current?.focus();
  function handler(event:KeyboardEvent){
   if(document.querySelector('dialog.st-inspector[open]'))return;
   if(event.key==='Escape'){event.preventDefault();closeRef.current();return;}
   if(event.key!=='Tab')return;
   const elements=dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]');
   if(!elements?.length)return;
   const first=elements[0],last=elements[elements.length-1];
   if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){event.preventDefault();last?.focus()}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
  }
  const oldOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';document.addEventListener('keydown',handler);
  return ()=>{document.body.style.overflow=oldOverflow;document.removeEventListener('keydown',handler);previous?.focus()};
 },[]);
 return <div className="modalback" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <section className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialog}>
   <header className="modalhead"><h2>{title}</h2><button className="iconbtn" aria-label="Close dialog" onClick={onClose}>{icon('close')}</button></header>
   <div className="modalbody">{children}</div>
   {footer&&<footer className="modalfoot">{footer}</footer>}
  </section>
 </div>;
}
function MarketCard({listing,listMode,onDetail,onProfile,onOffer}:{listing:Listing;listMode:boolean;onDetail:()=>void;onProfile:()=>void;onOffer:()=>void}){
 return <article className={`item${listMode?' listitem':''}`}>
  <SkinVisual item={listing} onClick={onDetail}/>
  <SkinInfo item={listing} onClick={onDetail}><div className="wants-line"><strong>Wants:</strong><span>{wantsText(listing)}</span>{listing.accepts_items_i_own&&<span className="want-match" title="Accepts items I own">{icon('check')}</span>}</div></SkinInfo>
  <div className="itemfoot">
   <button className="owner" onClick={onProfile}><span className="sr-only">View profile: </span><span className="avatar sm" aria-hidden="true">{listing.owner_name.slice(0,2).toUpperCase()}</span><div className="ownerinfo"><span className="ownername">{listing.owner_name}</span></div></button>
   {listing.mine?<span className="listing-state listed">Your listing</span>:<button className="offer" onClick={onOffer}>Make offer</button>}
  </div>
 </article>
}
type MarketProps={market:Listing[];onMakeOffer:(prefill:OfferPrefill)=>void;onProfile:(id:string)=>void;onNewRequest:()=>void};
type Sort='value-low'|'value-high'|'float'|'name';
export default function Market({market,onMakeOffer,onProfile,onNewRequest}:MarketProps){
 const [category,setCategory]=useState('all'),[query,setQuery]=useState(''),[ownOnly,setOwnOnly]=useState(false),[accepted,setAccepted]=useState('all'),[conditions,setConditions]=useState<string[]>([]),[sort,setSort]=useState<Sort>('value-low'),[view,setView]=useState<'skins'|'inventories'>('skins'),[layout,setLayout]=useState<'grid'|'list'>('grid'),[mobileFilters,setMobileFilters]=useState(false),[detail,setDetail]=useState<Listing|null>(null),[menu,setMenu]=useState(false),[guide,setGuide]=useState(false);
 const filtered=useMemo(()=>{
  const list=market.filter(l=>(category==='all'||category===l.category)&&(!ownOnly||l.accepts_items_i_own)&&
   (accepted==='all'||l.wanted_kind==='category'&&l.wanted_category===accepted)&&(!conditions.length||conditions.includes(l.wear))&&
   fuzzyMatches([l.title,l.phase,l.category,l.wear,wearNames[l.wear],l.owner_name,...(l.stickers??[]),l.attachments?.charms[0]?.name].filter(Boolean).join(' '),query));
  return list.sort((a,b)=>sort==='value-high'?compareEstimate(a,b,true):sort==='float'?(a.float==null?Infinity:Number(a.float))-(b.float==null?Infinity:Number(b.float)):sort==='name'?a.title.localeCompare(b.title):compareEstimate(a,b));
 },[market,category,ownOnly,accepted,conditions,query,sort]);
 const groups=useMemo(()=>{const map=new Map<string,Listing[]>();for(const item of filtered){const existing=map.get(item.owner_id);if(existing)existing.push(item);else map.set(item.owner_id,[item])}return [...map.values()]},[filtered]);
 function reset(){setCategory('all');setQuery('');setOwnOnly(false);setAccepted('all');setConditions([])}
 function makeOffer(l:Listing){setDetail(null);onMakeOffer({recipientId:l.owner_id,recipientName:l.owner_name,offeredAssetIds:[],requestedAssetIds:[l.id]})}
 const active=category!=='all'||query.trim()||ownOnly||accepted!=='all'||conditions.length>0;
 return <section className="market-page">
  <div className="pagehead market-pagehead"><div><h1>Market</h1><div className="market-intro"><p>Find a skin you want. Make it a fair exchange.</p><button className="how-link" onClick={()=>setGuide(true)}>How trading works {icon('arrow')}</button></div></div><div className="actions market-actions"><button className="btn primary" onClick={onNewRequest}>Create request</button></div><button className="iconbtn mobile-market-menu" aria-label="Market actions" onClick={()=>setMenu(true)}>{icon('more')}</button></div>
  <div className="market-shell">
   <aside className={`filters${mobileFilters?' mobileopen':''}`} aria-label="Market filters">
    <div className="filterhead"><h2>Filters</h2><button className="textbtn" onClick={reset}>Reset</button></div>
    <div className="filtergroup"><h3>Trade matches</h3><label className="filteropt"><input type="checkbox" checked={ownOnly} onChange={e=>setOwnOnly(e.target.checked)}/>Accepts items I own</label><label className="field mt-field">Accepts category<select className="select full" value={accepted} onChange={e=>setAccepted(e.target.value)}><option value="all">Any category</option>{categories.filter(c=>c.id!=='all').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
    <div className="filtergroup"><h3>Condition</h3>{Object.entries(wearNames).map(([code,name])=><label className="filteropt" key={code}><input type="checkbox" checked={conditions.includes(code)} onChange={()=>setConditions(old=>old.includes(code)?old.filter(x=>x!==code):[...old,code])}/>{name}<span className="count">{code}</span></label>)}</div>
    <div className="filtergroup"><h3>Category</h3>{categories.map(c=><label className="filteropt" key={c.id}><input type="radio" name="market-category" value={c.id} checked={category===c.id} onChange={()=>setCategory(c.id)}/>{c.name}<span className="count">{market.filter(l=>c.id==='all'||l.category===c.id).length}</span></label>)}</div>
    <div className="mobile-filter-footer"><button className="btn primary full" onClick={()=>setMobileFilters(false)}>Show {filtered.length} {filtered.length===1?'listing':'listings'}</button></div>
   </aside>
   <div className="market-content">
    <div className="category-rail" aria-label="Categories">{[categories[0]!,...railCategories(Object.fromEntries(ITEM_CATEGORIES.map(c=>[c.id,market.filter(l=>l.category===c.id).length])),category)].map(c=><button type="button" aria-pressed={category===c.id} className={`category${category===c.id?' active':''}`} key={c.id} onClick={()=>setCategory(c.id)}>{c.image?<img src={`/assets/${c.image}`} alt=""/>:c.id==='all'?<span className="category-all">{icon('grid')}</span>:null}<span>{c.name}</span></button>)}</div>
    <div className="toolbar market-toolbar"><label className="search">{icon('search')}<input type="search" aria-label="Search skins or traders" placeholder="Search skins or traders" value={query} onChange={e=>setQuery(e.target.value)}/></label>
     <button className="btn mobile-filter" onClick={()=>setMobileFilters(true)}>{icon('filter')} Filters</button>
     <div className="segment" aria-label="Browse market by"><button aria-pressed={view==='skins'} className={view==='skins'?'active':''} onClick={()=>setView('skins')}>Skins</button><button aria-pressed={view==='inventories'} className={view==='inventories'?'active':''} onClick={()=>setView('inventories')}>Inventories</button></div>
     <select className="select sort" aria-label="Sort market" value={sort} onChange={e=>setSort(e.target.value as Sort)}><option value="value-low">Lowest value</option><option value="value-high">Highest value</option><option value="float">Lowest float</option><option value="name">Name</option></select>
    </div>
    <div className="resultbar"><span><span className="count">{view==='skins'?filtered.length:groups.length}</span> {view==='skins'?(filtered.length===1?'listing':'listings'):(groups.length===1?'trader':'traders')}</span><div className="right"><label className="quick-available"><input type="checkbox" checked={ownOnly} onChange={e=>setOwnOnly(e.target.checked)}/> Accepts items I own</label>{view==='skins'&&<div className="viewgroup"><button type="button" className={layout==='grid'?'active':''} aria-label="Grid view" aria-pressed={layout==='grid'} onClick={()=>setLayout('grid')}>{icon('grid')}</button><button type="button" className={layout==='list'?'active':''} aria-label="List view" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>{icon('list')}</button></div>}</div></div>
    {active&&<div className="filtertags">{query.trim()&&<button className="filtertag" onClick={()=>setQuery('')}>{query} {icon('close')}</button>}{category!=='all'&&<button className="filtertag" onClick={()=>setCategory('all')}>{categories.find(c=>c.id===category)?.name} {icon('close')}</button>}{ownOnly&&<button className="filtertag" onClick={()=>setOwnOnly(false)}>Accepts my items {icon('close')}</button>}{accepted!=='all'&&<button className="filtertag" onClick={()=>setAccepted('all')}>Accepts {categories.find(c=>c.id===accepted)?.name.toLowerCase()} {icon('close')}</button>}{conditions.map(code=><button className="filtertag" key={code} onClick={()=>setConditions(old=>old.filter(c=>c!==code))}>{wearNames[code]} {icon('close')}</button>)}</div>}
    {!filtered.length?<div className="empty"><h3>No matching listings</h3><p>Try changing your filters or create a request for the skin you want.</p><button className="btn" onClick={reset}>Clear filters</button></div>:view==='skins'?<div className={`marketgrid${layout==='list'?' listmode':''}`}>{filtered.map(l=><MarketCard key={l.listing_id} listing={l} listMode={layout==='list'} onOffer={()=>makeOffer(l)} onProfile={()=>onProfile(l.owner_id)} onDetail={()=>setDetail(l)}/>)}</div>:<div className="market-inventories">{groups.map(group=>{const first=group[0]!;return <article className="panel" key={first.owner_id}><div className="panelhead"><button className="owner" onClick={()=>onProfile(first.owner_id)}><span className="avatar">{first.owner_name.slice(0,2).toUpperCase()}</span><div className="ownerinfo"><span className="ownername">{first.owner_name}</span><small>{group.length} {group.length===1?'matching listing':'matching listings'}</small></div></button><button className="btn sm" onClick={()=>onProfile(first.owner_id)}>View inventory</button></div><div className="panelbody"><div className="trader-thumbs">{group.map(l=><button className="thumb" title={l.title} key={l.id} onClick={()=>setDetail(l)}><SkinImage item={l}/></button>)}</div><div className="mi-trader-total"><small>Matching listed estimate</small><strong>{money(group.reduce((sum,l)=>sum+l.price_minor,0))}</strong></div></div></article>})}</div>}
   </div>
  </div>
  {detail&&<LocalModal title={detail.title} onClose={()=>setDetail(null)} footer={detail.mine?<span className="listing-state listed">Your listing</span>:<button className="btn primary" onClick={()=>makeOffer(detail)}>Make offer</button>}>
   <div className="item-detail"><div className="detail-visual"><SkinVisual item={detail}/></div><div className="detail-price"><h3>{detail.title}</h3><span className="price" title={estimateTitle(detail)}><PriceTag item={detail}/></span><p>{wearNames[detail.wear]??detail.wear}{detail.phase?` · ${detail.phase}`:''}</p><p title={metadataTooltip(detail)}>Float: {formatItemFloat(detail.float)||'Unavailable'} · Pattern: {detail.paint_seed??'Unavailable'}</p>{detail.paint_index!=null&&<p title={metadataTooltip(detail)}>Finish index: {detail.paint_index}</p>}{safeInspectLink(detail.inspect_link)&&<p><a className="btn outline" href={safeInspectLink(detail.inspect_link)!}>Inspect in CS2</a></p>}<AppliedStickers item={detail} expanded/><Availability item={detail}/><p>{estimateTitle(detail)}</p></div></div>
   <div className="detail-wants"><h3>Accepts in exchange</h3><p>{wantsText(detail)}</p>{detail.accepts_items_i_own&&<p className="green">{icon('check')} Accepts items you own</p>}</div>
   <div className="detail-owner"><div className="trade-party"><span className="avatar">{detail.owner_name.slice(0,2).toUpperCase()}</span><strong>{detail.owner_name}</strong></div><button className="btn sm" onClick={()=>{const owner=detail.owner_id;setDetail(null);onProfile(owner)}}>View profile</button></div>
  </LocalModal>}
  {menu&&<LocalModal title="Market actions" onClose={()=>setMenu(false)}><div className="menu-actions"><button className="btn primary" onClick={()=>{setMenu(false);onNewRequest()}}>Create request</button><button className="btn" onClick={()=>{setMenu(false);setGuide(true)}}>How trading works</button></div></LocalModal>}
  {guide&&<LocalModal title="How trading works" onClose={()=>setGuide(false)}><div className="guide-steps"><div className="guide-step"><div><h3>Find a match</h3><p>Browse listed skins or post a request for an item you want.</p></div></div><div className="guide-step"><div><h3>Agree on a revision</h3><p>Propose items from both inventories. Both traders must accept the same revision. Competing offers close once an agreement is made.</p></div></div><div className="guide-step"><div><h3>Complete on Steam</h3><p>SkinTandem never holds items or money. The demo has no live Steam connection; real exchange and trade protection will be handled through Steam.</p></div></div></div></LocalModal>}
 </section>
}
