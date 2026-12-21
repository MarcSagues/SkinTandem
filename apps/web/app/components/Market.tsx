'use client';

import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ITEM_CATEGORIES,categorySingular,railCategories,isSkinCategory,topBarCategories} from '../categories';
import {askingPrice,minimumOffer} from '../listing-terms';
import {cardFacts} from '../card-facts';
import {stickerLabel,estimateTooltip,formatItemFloat,metadataTooltip,safeInspectLink,type ItemDetails,type Api} from '../api-types';
import {compareEstimate} from '../trade-view';
import {Artwork,PreviewButton} from './ItemPreview';
import {fuzzyMatches} from '../item-search';
export {fuzzyMatches} from '../item-search';
import './market-inventory.css';
import './market-filters.css';
import './category-panel.css';
import './market-card.css';
import './fade-badge.css';
import {fadeBadge} from '../fade';

/** Asset fields shared by the read-only market and the owner's inventory. Prices are integer euro cents. */
export type Item = ItemDetails & {
 id:string; owner_id:string; title:string; category:string; wear:string; phase:string|null;
 price_minor:number; tradable:boolean; listed:boolean; float?:string|number|null;
 catalog_key?:string; source?:string|null; sampled_at?:string|null; price_source?:string|null; price_observed_at?:string|null; reserved?:boolean;
 rarity?:string|null; rarity_color?:string|null; collection?:string|null;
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
 const fade=fadeBadge(item.title,item.paint_seed);
 const content=<><span className="visual-meta">{fade&&<span className={"fade-badge "+fade.tone} title={fade.title} aria-label={fade.label}>{fade.value}</span>}<span className="wear">{item.wear}</span></span><SkinImage item={item}/></>;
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
  {/* S10-G: one line of facts (float · phase · Fade % · pattern); stickers are on the image, the rest in the pop-up. */}
  {(()=>{const f=cardFacts(item);return <div className="itemdata" title={metadataTooltip(item)}><span>{f.left}</span>{f.right&&<span>{f.right}</span>}</div>})()}
  {valid&&<div className="floatline" title={`Float ${formatItemFloat(item.float)}`}><i style={{left:`${Math.min(100,Math.max(0,float!*100))}%`}}/></div>}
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
/** S10-R: the rarity colour of an item as a CSS variable (only a validated 6-digit hex). */
export const rarityStyle=(item:{rarity_color?:string|null})=>item.rarity_color&&/^[0-9a-f]{6}$/i.test(item.rarity_color)?{['--rarity' as string]:'#'+item.rarity_color}:undefined;
/** S10-R: "Factory New (Phase 2)", or the rarity for items without wear. */
export const cardSubtitle=(item:{wear:string;phase?:string|null;rarity?:string|null})=>{const wear=wearNames[item.wear];return wear?wear+(item.phase?` (${item.phase})`:''):(item.rarity??'')};
export function MarketCard({listing,listMode,onDetail,onOffer}:{listing:Listing;listMode:boolean;onDetail:()=>void;onProfile?:()=>void;onOffer:()=>void}){
 // S10-G: the whole card opens the pop-up (wants, owner, details); the only action on the card is Offer.
 return <article className={`item market-card${listMode?' listitem':''}`} style={rarityStyle(listing)} onClick={e=>{if(!(e.target as HTMLElement).closest('button,a'))onDetail()}}>
  <header className="mc-head"><strong title={listing.title}>{listing.title}</strong><small>{cardSubtitle(listing)}</small></header>
  <SkinVisual item={listing} onClick={onDetail}/>
  <SkinInfo item={listing} onClick={onDetail}/>
  <div className="itemfoot">
   {listing.mine?<span className="listing-state listed">Your listing</span>:<button className="offer offer-cta" onClick={onOffer}>Offer</button>}
  </div>
 </article>
}
type MarketProps={api:Api;reloadKey?:number;onMakeOffer:(prefill:OfferPrefill)=>void;onProfile:(id:string)=>void;onNewRequest:()=>void};
type Sort='value-low'|'value-high'|'float'|'name'|'newest'|'best-deal';
/** S10-Q: one card of the category strip: a skin, its lowest price overall and per wear. */
export type SkinGroup={name:string;weapon:string;count:number;minPrice:number|null;icon:string|null;color:string|null;wears:Record<string,number>};
export type MarketPage={items:Listing[];total:number;counts:Record<string,number>;icons:Record<string,string>;weapons?:Record<string,Record<string,number>>;skins?:SkinGroup[];nextCursor:string|null;truncated?:boolean};
/** S10-J: the API filters, searches and sorts every listing; the browser loads 48 at a time while scrolling. */
/** S10-N: advanced filters as typed in the panel (euros and floats as text). */
export type AdvancedFilters={minPrice:string;maxPrice:string;minFloat:string;maxFloat:string;sticker:string;charm:string};
export const NO_ADVANCED:AdvancedFilters={minPrice:'',maxPrice:'',minFloat:'',maxFloat:'',sticker:'',charm:''};
const euroCents=(t:string)=>{const v=t.trim().replace(',','.');return /^\d{1,7}(\.\d{1,2})?$/.test(v)?String(Math.round(Number(v)*100)):null};
const floatText=(t:string)=>{const v=t.trim().replace(',','.');return /^(0(\.\d{1,8})?|1(\.0{1,8})?|\.\d{1,8})$/.test(v)?(v.startsWith('.')?'0'+v:v):null};
export function marketQuery(f:{category:string;query:string;ownOnly:boolean;accepted:string;conditions:string[];sort:Sort;weapon?:string|null;skin?:string|null;special?:string[];advanced?:AdvancedFilters;limit?:number},cursor?:string|null){
 const p=new URLSearchParams();
 if(f.category!=='all')p.set('category',f.category);
 if(f.query.trim())p.set('q',f.query.trim().slice(0,100));
 if(f.conditions.length)p.set('wear',f.conditions.join(','));
 if(f.ownOnly)p.set('acceptsOwn','true');
 if(f.accepted!=='all')p.set('acceptsCategory',f.accepted);
 if(f.weapon)p.set('weapon',f.weapon);
 if(f.skin)p.set('skin',f.skin);
 if(f.special?.length)p.set('special',f.special.join(','));
 const a=f.advanced;
 if(a){const minP=euroCents(a.minPrice),maxP=euroCents(a.maxPrice),minF=floatText(a.minFloat),maxF=floatText(a.maxFloat);
  if(minP)p.set('minPrice',minP);if(maxP)p.set('maxPrice',maxP);if(minF&&minF!=='0')p.set('minFloat',minF);if(maxF&&Number(maxF)<1)p.set('maxFloat',maxF);
  if(a.sticker.trim())p.set('sticker',a.sticker.trim().slice(0,60));if(a.charm.trim())p.set('charm',a.charm.trim().slice(0,60))}
 if(f.sort!=='value-low')p.set('sort',f.sort);
 if(cursor)p.set('cursor',cursor);
 if(f.limit)p.set('limit',String(f.limit));
 const q=p.toString();return '/market'+(q?'?'+q:'');
}
/** S10-Q: one row of categories (text and chevron); the open one shows its panel underneath. */
function CategoryBar({categories,active,openId,onPick}:{categories:{id:string;name:string}[];active:string;openId:string|null;onPick:(id:string)=>void}){
 return <nav className="cat-bar" aria-label="Categories">{categories.map(c=><button type="button" key={c.id} aria-pressed={active===c.id} aria-expanded={c.id!=='all'?openId===c.id:undefined}
  className={'cat-tab'+(active===c.id?' active':'')+(openId===c.id?' open':'')} onClick={()=>onPick(c.id)}>{c.name}{c.id!=='all'&&<svg className={'cat-caret'+(openId===c.id?' up':'')} aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>}</button>)}</nav>;
}
const STEAM_THUMB=(path:string)=>STEAM_ICON.test(path)?`https://community.cloudflare.steamstatic.com/economy/image/${path}/256fx192f`:null;
/** S10-Q: weapon tabs and a strip of skin cards ("from €X", lowest price per wear on hover); a card filters to that skin. */
function CategoryPanel({name,weapons,weapon,onWeapon,skins,skin,onSkin,loading}:{name:string;weapons?:Record<string,number>;weapon:string|null;onWeapon:(w:string|null)=>void;skins:SkinGroup[];skin:string|null;onSkin:(s:string|null)=>void;loading?:boolean}){
 const strip=useRef<HTMLDivElement|null>(null),[edges,setEdges]=useState({start:true,end:true});
 const scroll=(dir:number)=>strip.current?.scrollBy({left:dir*strip.current.clientWidth*0.8,behavior:'smooth'});
 // Marc (2026-12-21): the mouse wheel also moves the strip sideways; the arrows show only when there is more to see.
 useEffect(()=>{const el=strip.current;if(!el)return;
  const update=()=>setEdges({start:el.scrollLeft<=2,end:el.scrollLeft+el.clientWidth>=el.scrollWidth-2});
  const wheel=(e:WheelEvent)=>{if(el.scrollWidth<=el.clientWidth||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
   const atStart=el.scrollLeft<=0&&e.deltaY<0,atEnd=el.scrollLeft+el.clientWidth>=el.scrollWidth&&e.deltaY>0;
   if(atStart||atEnd)return;e.preventDefault();el.scrollLeft+=e.deltaY};
  update();el.addEventListener('scroll',update,{passive:true});el.addEventListener('wheel',wheel,{passive:false});window.addEventListener('resize',update);
  return()=>{el.removeEventListener('scroll',update);el.removeEventListener('wheel',wheel);window.removeEventListener('resize',update)}},[skins.length]);
 const wearOrder=['FN','MW','FT','WW','BS'];
 return <section className="cat-panel" aria-label={name+' panel'}>
  {weapons&&Object.keys(weapons).length>1&&<div className="weapon-tabs" role="tablist" aria-label="Weapon">
   <button role="tab" aria-selected={!weapon} className={!weapon?'active':''} onClick={()=>onWeapon(null)}>All</button>
   {Object.entries(weapons).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([w,n])=><button role="tab" key={w} aria-selected={weapon===w} className={weapon===w?'active':''} onClick={()=>onWeapon(w)}>{w}<span className="count">{n}</span></button>)}
  </div>}
  <div className="skin-strip-wrap">
   <div className="skin-strip" ref={strip}>
    <button type="button" className={'skin-card view-all'+(!skin?' active':'')} onClick={()=>onSkin(null)}><strong>{weapon??name}</strong><small>{loading?'Loading…':'View all'}</small></button>
    {skins.map(g=>{const local=imageFor({title:g.name} as Item),thumb=g.icon?STEAM_THUMB(g.icon):local?'/assets/'+local:null,label=g.name.includes(' | ')?g.name.split(' | ').slice(1).join(' | '):g.name;
     const tip=[g.name,...wearOrder.filter(w=>g.wears[w]!==undefined).map(w=>`${wearNames[w]} – ${money(g.wears[w]!)}`),`${g.count} listed`].join('\n');
     return <button type="button" key={g.name} title={tip} aria-pressed={skin===g.name} className={'skin-card'+(skin===g.name?' active':'')}
      style={g.color?{['--rarity' as string]:'#'+g.color}:undefined} onClick={()=>onSkin(skin===g.name?null:g.name)}>
      {!weapon&&g.name.includes(' | ')&&<span className="skin-weapon">{g.weapon}</span>}<strong>{label}</strong><small>{g.minPrice===null?'No price yet':'from '+money(g.minPrice)}</small>
      {thumb?<img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span className="skin-card-empty"/>}
      <span className="skin-card-count">{g.count}</span>
     </button>})}
   </div>
   <button type="button" className="strip-arrow left" aria-label="Scroll left" disabled={edges.start} onClick={()=>scroll(-1)}>‹</button><button type="button" className="strip-arrow right" aria-label="Scroll right" disabled={edges.end} onClick={()=>scroll(1)}>›</button>
  </div>
 </section>;
}
export default function Market({api,reloadKey=0,onMakeOffer,onProfile,onNewRequest}:MarketProps){
 const [category,setCategory]=useState('all'),[query,setQuery]=useState(''),[ownOnly,setOwnOnly]=useState(false),[accepted,setAccepted]=useState('all'),[conditions,setConditions]=useState<string[]>([]),[sort,setSort]=useState<Sort>('best-deal'),[view,setView]=useState<'skins'|'inventories'>('skins'),[layout,setLayout]=useState<'grid'|'list'>('grid'),[mobileFilters,setMobileFilters]=useState(false),[detail,setDetail]=useState<Listing|null>(null),[menu,setMenu]=useState(false),[guide,setGuide]=useState(false);
 const [page,setPage]=useState<MarketPage|null>(null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(''),[search,setSearch]=useState('');
 useEffect(()=>{const t=setTimeout(()=>setSearch(query),250);return()=>clearTimeout(t)},[query]);
 // S10-N: weapon tab, special and the typed filters (debounced like the search).
 const [weapon,setWeapon]=useState<string|null>(null),[special,setSpecial]=useState<string[]>([]),[advanced,setAdvanced]=useState<AdvancedFilters>(NO_ADVANCED),[advancedSent,setAdvancedSent]=useState<AdvancedFilters>(NO_ADVANCED);
 useEffect(()=>{const t=setTimeout(()=>setAdvancedSent(advanced),400);return()=>clearTimeout(t)},[advanced]);
 // S10-Q: picking a skin card filters to that skin; the panel under the category bar can be folded.
 const [skin,setSkin]=useState<string|null>(null),[panelOpen,setPanelOpen]=useState(false);
 // S10-R (Marc): the bar only opens a category's panel; the filter applies when a weapon tab, a card or View all is picked.
 const [openCat,setOpenCat]=useState<string|null>(null),[panelWeapon,setPanelWeapon]=useState<string|null>(null),[panelPage,setPanelPage]=useState<MarketPage|null>(null);
 const applyCat=(c:string,w:string|null=null,sk:string|null=null)=>{setCategory(c);setWeapon(w);setSkin(sk)};
 // Marc (2026-12-21): the panel floats over the page instead of pushing the grid down; it closes on a pick, outside click or Escape.
 const catWrap=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{if(!panelOpen)return;const out=(e:MouseEvent)=>{if(catWrap.current&&!catWrap.current.contains(e.target as Node))setPanelOpen(false)};const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setPanelOpen(false)};document.addEventListener('mousedown',out);document.addEventListener('keydown',esc);return()=>{document.removeEventListener('mousedown',out);document.removeEventListener('keydown',esc)}},[panelOpen]);
 const setAdv=(k:keyof AdvancedFilters,v:string)=>setAdvanced(a=>({...a,[k]:v}));
 const filters=useMemo(()=>({category,query:search,ownOnly,accepted,conditions,sort,weapon,skin,special,advanced:advancedSent}),[category,search,ownOnly,accepted,conditions,sort,weapon,skin,special,advancedSent]);
 // The open panel reads its own counts and cards, without touching the grid until something is picked.
 useEffect(()=>{if(!panelOpen||!openCat)return;let live=true;
  api<MarketPage>(marketQuery({category:openCat,weapon:panelWeapon,skin:null,query:'',ownOnly:false,accepted:'all',conditions:[],sort:'value-low',limit:1})).then(p=>{if(live)setPanelPage(p)},()=>{if(live)setPanelPage({items:[],total:0,counts:{},icons:{},nextCursor:null})});
  return()=>{live=false}},[api,panelOpen,openCat,panelWeapon,reloadKey]);
 const generation=useRef(0);
 useEffect(()=>{
  const g=++generation.current;setLoading(true);setLoadError('');
  api<MarketPage>(marketQuery(filters)).then(p=>{if(g===generation.current)setPage(p)},e=>{if(g===generation.current)setLoadError(e instanceof Error?e.message:'Could not load the Market')}).finally(()=>{if(g===generation.current)setLoading(false)});
 },[api,filters,reloadKey]);
 const loadMore=useCallback(()=>{
  if(!page?.nextCursor||loading)return;
  const g=generation.current;setLoading(true);
  api<MarketPage>(marketQuery(filters,page.nextCursor)).then(p=>{if(g!==generation.current)return;setPage(old=>{if(!old)return p;const seen=new Set(old.items.map(x=>x.listing_id));return {...p,items:[...old.items,...p.items.filter(x=>!seen.has(x.listing_id))]}})},e=>{if(g===generation.current)setLoadError(e instanceof Error?e.message:'Could not load more listings')}).finally(()=>{if(g===generation.current)setLoading(false)});
 },[api,filters,page,loading]);
 const sentinel=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{const el=sentinel.current;if(!el||typeof IntersectionObserver==='undefined')return;const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))loadMore()},{rootMargin:'600px 0px'});o.observe(el);return()=>o.disconnect()},[loadMore,view]);
 const filtered=page?.items??[],total=page?.total??0,counts=page?.counts??{},icons=page?.icons??{};
 const allCount=Object.values(counts).reduce((a,n)=>a+n,0);
 const groups=useMemo(()=>{const map=new Map<string,Listing[]>();for(const item of filtered){const existing=map.get(item.owner_id);if(existing)existing.push(item);else map.set(item.owner_id,[item])}return [...map.values()]},[filtered]);
 function reset(){setCategory('all');setQuery('');setOwnOnly(false);setAccepted('all');setConditions([]);setWeapon(null);setSkin(null);setSpecial([]);setAdvanced(NO_ADVANCED)}
 function makeOffer(l:Listing){setDetail(null);onMakeOffer({recipientId:l.owner_id,recipientName:l.owner_name,offeredAssetIds:[],requestedAssetIds:[l.id]})}
 const advancedOn=Object.values(advanced).some(v=>v.trim());
 const active=category!=='all'||query.trim()||ownOnly||accepted!=='all'||conditions.length>0||!!weapon||!!skin||special.length>0||advancedOn;
 return <section className="market-page">
  <div className="pagehead market-pagehead"><div><h1>Market</h1><button className="how-link" onClick={()=>setGuide(true)}>How trading works {icon('arrow')}</button></div><div className="actions market-actions"><button className="btn primary" onClick={onNewRequest}>Create request</button></div><button className="iconbtn mobile-market-menu" aria-label="Market actions" onClick={()=>setMenu(true)}>{icon('more')}</button></div>
  <div className="cat-wrap" ref={catWrap}>
  <CategoryBar categories={[categories[0]!,...topBarCategories()]} active={category} openId={panelOpen?openCat:null} onPick={id=>{if(id==='all'){applyCat('all');setPanelOpen(false);return}
   if(panelOpen&&openCat===id){setPanelOpen(false);return}
   setOpenCat(id);setPanelWeapon(category===id?weapon:null);setPanelPage(null);setPanelOpen(true)}}/>
  {panelOpen&&openCat&&<CategoryPanel name={categories.find(c=>c.id===openCat)?.name??''} weapons={isSkinCategory(openCat)?panelPage?.weapons?.[openCat]:undefined} weapon={panelWeapon}
   onWeapon={w=>{setPanelWeapon(w);applyCat(openCat,w)}} skins={panelPage?.skins??[]} skin={category===openCat?skin:null} loading={!panelPage}
   onSkin={v=>{applyCat(openCat,panelWeapon,v);setPanelOpen(false)}}/>}
  </div>
  <div className="market-shell">
   <aside className={`filters${mobileFilters?' mobileopen':''}`} aria-label="Market filters">
    <div className="filterhead"><h2>Filters</h2><button className="textbtn" onClick={reset}>Reset</button></div>
    <details className="filtergroup" open><summary>Price</summary><div className="filter-range"><label>Min €<input className="input" inputMode="decimal" placeholder="0" value={advanced.minPrice} onChange={e=>setAdv('minPrice',e.target.value)}/></label><label>Max €<input className="input" inputMode="decimal" placeholder="Any" value={advanced.maxPrice} onChange={e=>setAdv('maxPrice',e.target.value)}/></label></div></details>
    <details className="filtergroup" open><summary>Wear</summary><div className="wear-bar" aria-hidden="true"/><div className="filter-range"><label>Min float<input className="input" inputMode="decimal" placeholder="0" value={advanced.minFloat} onChange={e=>setAdv('minFloat',e.target.value)}/></label><label>Max float<input className="input" inputMode="decimal" placeholder="1" value={advanced.maxFloat} onChange={e=>setAdv('maxFloat',e.target.value)}/></label></div>
     <div className="wear-chips">{Object.entries(wearNames).map(([code,name])=><button type="button" key={code} title={name} aria-pressed={conditions.includes(code)} className={conditions.includes(code)?'active':''} onClick={()=>setConditions(old=>old.includes(code)?old.filter(x=>x!==code):[...old,code])}>{code}</button>)}</div></details>
    <details className="filtergroup" open><summary>Special</summary><div className="special-grid">{([['stattrak','StatTrak™'],['souvenir','Souvenir'],['normal','Normal']] as const).map(([id,label])=><label className={'filteropt special-'+id} key={id}><input type="checkbox" checked={special.includes(id)} onChange={()=>setSpecial(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id])}/>{label}</label>)}</div></details>
    <details className="filtergroup"><summary>Stickers</summary><input className="input" placeholder="Sticker name" aria-label="Has a sticker named" value={advanced.sticker} onChange={e=>setAdv('sticker',e.target.value)}/></details>
    <details className="filtergroup"><summary>Charms</summary><input className="input" placeholder="Charm name" aria-label="Has a charm named" value={advanced.charm} onChange={e=>setAdv('charm',e.target.value)}/></details>
    <details className="filtergroup"><summary>Trade matches</summary><label className="filteropt"><input type="checkbox" checked={ownOnly} onChange={e=>setOwnOnly(e.target.checked)}/>Accepts items I own</label><label className="field mt-field">Accepts category<select className="select full" value={accepted} onChange={e=>setAccepted(e.target.value)}><option value="all">Any category</option>{categories.filter(c=>c.id!=='all').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></details>
    <div className="mobile-filter-footer"><button className="btn primary full" onClick={()=>setMobileFilters(false)}>Show {total} {total===1?'listing':'listings'}</button></div>
   </aside>
   <div className="market-content">
    <div className="toolbar market-toolbar"><label className="search">{icon('search')}<input type="search" aria-label="Search skins or traders" placeholder="Search skins or traders" value={query} onChange={e=>setQuery(e.target.value)}/></label>
     <button className="btn mobile-filter" onClick={()=>setMobileFilters(true)}>{icon('filter')} Filters</button>
     <div className="segment" aria-label="Browse market by"><button aria-pressed={view==='skins'} className={view==='skins'?'active':''} onClick={()=>setView('skins')}>Skins</button><button aria-pressed={view==='inventories'} className={view==='inventories'?'active':''} onClick={()=>setView('inventories')}>Inventories</button></div>
     <select className="select sort" aria-label="Sort market" value={sort} onChange={e=>setSort(e.target.value as Sort)}><option value="value-low">Lowest value</option><option value="value-high">Highest value</option><option value="newest">Newest</option><option value="best-deal">Best deals</option><option value="float">Lowest float</option><option value="name">Name</option></select>
    </div>
    <div className="resultbar"><span><span className="count">{view==='skins'?total:groups.length}</span> {view==='skins'?(total===1?'listing':'listings'):(groups.length===1?'trader':'traders')+(page?.nextCursor?' so far':'')}</span><div className="right"><label className="quick-available"><input type="checkbox" checked={ownOnly} onChange={e=>setOwnOnly(e.target.checked)}/> Accepts items I own</label>{view==='skins'&&<div className="viewgroup"><button type="button" className={layout==='grid'?'active':''} aria-label="Grid view" aria-pressed={layout==='grid'} onClick={()=>setLayout('grid')}>{icon('grid')}</button><button type="button" className={layout==='list'?'active':''} aria-label="List view" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>{icon('list')}</button></div>}</div></div>
    {active&&<div className="filtertags">{query.trim()&&<button className="filtertag" onClick={()=>setQuery('')}>{query} {icon('close')}</button>}{category!=='all'&&<button className="filtertag" onClick={()=>applyCat('all')}>{categories.find(c=>c.id===category)?.name} {icon('close')}</button>}{ownOnly&&<button className="filtertag" onClick={()=>setOwnOnly(false)}>Accepts my items {icon('close')}</button>}{accepted!=='all'&&<button className="filtertag" onClick={()=>setAccepted('all')}>Accepts {categories.find(c=>c.id===accepted)?.name.toLowerCase()} {icon('close')}</button>}{conditions.map(code=><button className="filtertag" key={code} onClick={()=>setConditions(old=>old.filter(c=>c!==code))}>{wearNames[code]} {icon('close')}</button>)}{weapon&&<button className="filtertag" onClick={()=>setWeapon(null)}>{weapon} {icon('close')}</button>}{skin&&<button className="filtertag" onClick={()=>setSkin(null)}>{skin} {icon('close')}</button>}{special.map(x=><button className="filtertag" key={x} onClick={()=>setSpecial(o=>o.filter(y=>y!==x))}>{x==='stattrak'?'StatTrak™':x==='souvenir'?'Souvenir':'Normal'} {icon('close')}</button>)}{(advanced.minPrice||advanced.maxPrice)&&<button className="filtertag" onClick={()=>setAdvanced(a=>({...a,minPrice:'',maxPrice:''}))}>€{advanced.minPrice||'0'}–{advanced.maxPrice||'∞'} {icon('close')}</button>}{(advanced.minFloat||advanced.maxFloat)&&<button className="filtertag" onClick={()=>setAdvanced(a=>({...a,minFloat:'',maxFloat:''}))}>Float {advanced.minFloat||'0'}–{advanced.maxFloat||'1'} {icon('close')}</button>}{advanced.sticker&&<button className="filtertag" onClick={()=>setAdv('sticker','')}>Sticker: {advanced.sticker} {icon('close')}</button>}{advanced.charm&&<button className="filtertag" onClick={()=>setAdv('charm','')}>Charm: {advanced.charm} {icon('close')}</button>}</div>}
    {loadError&&<div className="mi-feedback red" role="alert">{loadError}</div>}
    {!filtered.length&&(loading||!page)?<div className="empty" aria-busy="true"><p>Loading listings…</p></div>:!filtered.length?<div className="empty"><h3>No matching listings</h3><p>Try changing your filters or create a request for the skin you want.</p><button className="btn" onClick={reset}>Clear filters</button></div>:view==='skins'?<div className={`marketgrid${layout==='list'?' listmode':''}`}>{filtered.map(l=><MarketCard key={l.listing_id} listing={l} listMode={layout==='list'} onOffer={()=>makeOffer(l)} onProfile={()=>onProfile(l.owner_id)} onDetail={()=>setDetail(l)}/>)}</div>:<div className="market-inventories">{groups.map(group=>{const first=group[0]!;return <article className="panel" key={first.owner_id}><div className="panelhead"><button className="owner" onClick={()=>onProfile(first.owner_id)}><span className="avatar">{first.owner_name.slice(0,2).toUpperCase()}</span><div className="ownerinfo"><span className="ownername">{first.owner_name}</span><small>{group.length} {group.length===1?'matching listing':'matching listings'}</small></div></button><button className="btn sm" onClick={()=>onProfile(first.owner_id)}>View inventory</button></div><div className="panelbody"><div className="trader-thumbs">{group.map(l=><button className="thumb" title={l.title} key={l.id} onClick={()=>setDetail(l)}><SkinImage item={l}/></button>)}</div><div className="mi-trader-total"><small>Matching listed estimate</small><strong>{money(group.reduce((sum,l)=>sum+l.price_minor,0))}</strong></div></div></article>})}</div>}
    <div ref={sentinel} className="market-more" aria-live="polite">{filtered.length>0&&(loading?'Loading more…':page?.nextCursor?<button type="button" className="btn" onClick={loadMore}>Load more</button>:total>filtered.length?null:null)}</div>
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
