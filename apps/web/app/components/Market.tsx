'use client';

import SavedSkins,{Heart,SaveButton,useSaved,type Saved} from './SavedSkins';
import {tr} from '../i18n';
import {money,moneyRound,currencySymbol,toEuroCents} from '../currency';
import Avatar from './Avatar';
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ITEM_CATEGORIES,anyCategory,railCategories,isSkinCategory,topBarCategories,categoryName,inGroup,tabWeapons} from '../categories';
import {askingPrice,minimumOffer} from '../listing-terms';
import {cardFacts} from '../card-facts';
import {stickerLabel,estimateTooltip,formatItemFloat,metadataTooltip,safeInspectLink,type ItemDetails,type Api} from '../api-types';
import {compareEstimate} from '../trade-view';
import {Artwork,PreviewButton} from './ItemPreview';
import EditListing from './EditListing';
import {Pic} from './Swap';
import ListingDetail from './ListingDetail';
import {fuzzyMatches} from '../item-search';
export {fuzzyMatches} from '../item-search';
import './market-inventory.css';
import './market-filters.css';
import './category-panel.css';
import {CardSkeleton} from './Skeleton';
import './market-card.css';
import './fade-badge.css';
import {fadeBadge} from '../fade';

/** Asset fields shared by the read-only market and the owner's inventory. Prices are integer euro cents. */
export type Item = ItemDetails & {
 id:string; owner_id:string; title:string; category:string; wear:string; phase:string|null;
 price_minor:number; tradable:boolean; listed:boolean; float?:string|number|null;
 catalog_key?:string; source?:string|null; sampled_at?:string|null; price_source?:string|null; price_observed_at?:string|null; reserved?:boolean;
 rarity?:string|null; rarity_color?:string|null; collection?:string|null;
 listing_id?:string|null; wanted_kind?:string|null; wanted_category?:string|null; ask_margin_pct?:number|null;ask_minor?:number|null; max_discount_pct?:number|null;
 /** A missing catalog quote remains unavailable, never a zero-value estimate. */
 price_known?:boolean; icon_path?:string|null; sync_required?:boolean;
 wanted_title?:string|null; wanted_min_minor?:number|null; wanted_max_minor?:number|null;
};
export type Listing=Item & {listing_id:string;owner_name:string;owner_avatar?:string|null;owner_rep_at?:string|null;accepts_items_i_own:boolean;mine?:boolean};
export type OfferPrefill={recipientId:string;recipientName:string;offeredAssetIds:string[];requestedAssetIds:string[]};

export {money};
/** Unavailable prices must never be shown as €0.00. */
export const hasPrice=(item:Pick<Item,'price_known'|'price_minor'>)=>item.price_known!==false&&item.price_minor>0;
export function PriceTag({item}:{item:Item}){return hasPrice(item)?<>{money(item.price_minor)} <span className="est">{tr('est.')}</span></>:<span className="no-price">{!item.phase&&/\| (Gamma )?Doppler$/i.test(item.title)?tr('Phase needed'):tr('No price yet')}</span>}
const STEAM_ICON=/^[A-Za-z0-9_-]{1,2048}$/;
export const steamImage=(item:Pick<Item,'icon_path'>)=>item.icon_path&&STEAM_ICON.test(item.icon_path)?`https://community.cloudflare.steamstatic.com/economy/image/${item.icon_path}/256fx256f`:null;
export const categories:ReadonlyArray<{id:string;name:string;image?:string;singular?:string}>=[{id:'all',name:tr('All items')},...ITEM_CATEGORIES];
export const wearNames:Record<string,string>={FN:tr('Factory New'),MW:tr('Minimal Wear'),FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
const assetImages:Record<string,string>={
 'karambit-tiger-tooth':'tigertooth.png','ak47-vulcan':'vulcan.png','sport-gloves-vice':'vice.png',
 'm9-bayonet-doppler':'m9.png','ak47-redline':'redline.png','butterfly-knife-doppler':'butterfly.png'
};
export function imageFor(item:Item):string|null{
 if(item.catalog_key && assetImages[item.catalog_key]) return assetImages[item.catalog_key]!;
 const title=item.title.toLowerCase();
 const byTitle:[string,string][]=[[tr('karambit | tiger tooth'),'tigertooth.png'],['ak-47 | vulcan','vulcan.png'],[tr('sport gloves | vice'),'vice.png'],[tr('m9 bayonet | doppler'),'m9.png'],['ak-47 | redline','redline.png'],[tr('butterfly knife | doppler'),'butterfly.png']];
 return byTitle.find(([name])=>title.replace(/^★ /,'')===name)?.[1]??null;
}
export function wantsText(item:Item):string {
 switch(item.wanted_kind){
  case 'category':return anyCategory(item.wanted_category);
  case 'item':return item.wanted_title??tr('Specific skin');
  case 'range':return item.wanted_min_minor!=null&&item.wanted_max_minor!=null?`${money(item.wanted_min_minor)}–${money(item.wanted_max_minor)}`:tr('Value range');
  default:return tr('Open to offers');
 }
}
export function estimateTitle(item:Item){return estimateTooltip(item)}
function icon(name:'search'|'grid'|'list'|'close'|'filter'|'check'|'more'|'arrow'|'lock'){
 const paths={search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,grid:<><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></>,list:<><path d="M4 5h16M4 12h16M4 19h16"/></>,close:<path d="m6 6 12 12M18 6 6 18"/>,filter:<><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></>,check:<path d="m5 12 4 4L19 6"/>,more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,arrow:<path d="m9 6 6 6-6 6"/>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>};
 return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">{paths[name]}</svg>;
}
/** `first`: on screen when the page opens, so the browser asks for it at once. */
export function SkinImage({item,first=false}:{item:Item;first?:boolean}){
 const load=first?{fetchPriority:'high' as const}:{loading:'lazy' as const};
 const steam=steamImage(item);
 if(steam)return <img src={steam} alt={item.title} {...load} referrerPolicy="no-referrer"/>;
 const image=imageFor(item);
 return image?<img src={`/assets/${image}`} alt={item.title} {...load}/>:<span className="skin-image-empty">{item.title}</span>;
}
export function Availability({item}:{item:Item}){
 return <span className={`available${!item.tradable||item.reserved?' lock':''}`}>{icon(!item.tradable||item.reserved?'lock':'check')}{item.reserved?tr('Reserved'):item.sync_required?tr('Sync required'):item.tradable?tr('Tradable'):tr('Trade locked')}</span>;
}
export function SkinVisual({item,first,onClick}:{first?:boolean;item:Item;onClick?:()=>void}){
 const url=steamImage(item)?.replace('/256fx256f','/1024fx768f');
 const demo=url?null:imageFor(item);
 const fade=fadeBadge(item.title,item.paint_seed);
 const content=<><span className="visual-meta">{fade&&<span className={"fade-badge "+fade.tone} title={fade.title} aria-label={fade.label}>{fade.value}</span>}<span className="wear">{item.wear}</span></span><SkinImage item={item} first={first}/></>;
 return <div className="itemvisual">
  {onClick?<button type="button" className="skin-visual-button" onClick={onClick}><span className="sr-only">{tr('View')}{' '}</span>{content}</button>:content}
  <Artwork item={item}/>
  <PreviewButton item={item} image={url??(demo?'/assets/'+demo:null)}/>
 </div>;
}
export function AppliedStickers({item,expanded=false}:{item:ItemDetails;expanded?:boolean}){
 const n=item.stickers?.length??0,charm=item.attachments?.charms[0]?.name;
 if(!n&&!charm)return null;
 const label=[stickerLabel(item.stickers),charm&&tr('Charm · ')+charm].filter(Boolean).join(' · ');
 const title=[n?tr(n===1?'1 applied sticker':'{0} applied stickers',n):null,charm&&tr('1 charm')].filter(Boolean).join(' + ');
 if(expanded)return <div className="applied-stickers"><strong>{title}</strong><p>{label}</p></div>;
 return <details className="applied-stickers"><summary title={label}>{title}</summary><p>{label}</p></details>;
}
/** S06-M: how far the asking value is from the estimate; what "Best deals" sorts by. */
export function Deal({item}:{item:Item}){
 const ask=askingPrice(item);if(ask===null||!hasPrice(item))return null;
 const pct=Math.round(100*(ask-item.price_minor)/item.price_minor);if(!pct)return null;
 return <span className={'deal'+(pct<0?' deal-good':'')} title={pct<0?tr('Asks {0} % less than the estimate',-pct):tr('Asks {0} % more than the estimate',pct)}>{pct<0?'−':'+'}{Math.abs(pct)}&nbsp;%</span>;
}
export function SkinInfo({item,onClick,children,askInFoot=false}:{item:Item;onClick?:()=>void;children?:ReactNode;askInFoot?:boolean}){
 const parts=item.title.split(' | '),display=parts.length>1?parts.slice(1).join(' | '):item.title;
 const float=item.float==null?null:Number(item.float),valid=float!=null&&Number.isFinite(float);
 return <div className="itembody">
  {parts.length>1&&<div className="itemtype">{parts[0]}</div>}
  {onClick?<button type="button" className="itemname skin-title-button" title={item.title} onClick={onClick}>{display}</button>:<div className="itemname" title={item.title}>{display}</div>}
  <div className="pricebar"><span className="price" title={estimateTitle(item)}><PriceTag item={item}/></span>{(!item.tradable||item.reserved||item.sync_required)&&<Availability item={item}/>}</div>
  {!askInFoot&&askingPrice(item)!==null&&<div className="asking-line" title={item.ask_minor?tr('Price set by the owner. A minimum only warns; offers are never blocked.'):tr('Asking price = estimate + the seller\'s margin. A minimum only warns; offers are never blocked.')}>{tr('Asking')}{' '}{money(askingPrice(item)!)}<Deal item={item}/>{minimumOffer(item)!==null&&<> {' '}{tr('· min')}{' '}{money(minimumOffer(item)!)}</>}</div>}
  {/* S10-G: one line of facts (float · phase · Fade % · pattern); stickers are on the image, the rest in the pop-up. */}
  {(()=>{const f=cardFacts(item);return <div className="itemdata" title={metadataTooltip(item)}><span>{f.left}</span>{f.right&&<span>{f.right}</span>}</div>})()}
  {valid&&<div className="floatline" title={tr('Float {0}',formatItemFloat(item.float))}><i style={{left:`${Math.min(100,Math.max(0,float!*100))}%`}}/></div>}
  {children}
 </div>;
}
export function LocalModal({title,onClose,children,footer,className}:{title:string;onClose:()=>void;children:ReactNode;footer?:ReactNode;className?:string}){
 const dialog=useRef<HTMLDivElement>(null),closeRef=useRef(onClose);
 closeRef.current=onClose;
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.current?.focus();
  function handler(event:KeyboardEvent){
   if(document.querySelector('dialog.st-inspector[open]'))return;
   if(event.key==='Escape'&&document.querySelector('.info-pop[data-placed]'))return;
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
  <section className={'modal'+(className?' '+className:'')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialog}>
   <header className="modalhead"><h2>{title}</h2><button className="iconbtn" aria-label={tr('Close dialog')} onClick={onClose}>{icon('close')}</button></header>
   <div className="modalbody">{children}</div>
   {footer&&<footer className="modalfoot">{footer}</footer>}
  </section>
 </div>;
}
/** S10-R: the rarity colour of an item as a CSS variable (only a validated 6-digit hex). */
/** S10-T (Marc): the Inventories view shows each trader's best listings only, at most two rows. */
const TRADER_PREVIEW=16;
export const rarityStyle=(item:{rarity_color?:string|null})=>item.rarity_color&&/^[0-9a-f]{6}$/i.test(item.rarity_color)?{['--rarity' as string]:'#'+item.rarity_color}:undefined;
/** S10-R: "Factory New (Phase 2)", or the rarity for items without wear. */
export const cardSubtitle=(item:{wear:string;phase?:string|null;rarity?:string|null})=>{const wear=wearNames[item.wear];return wear?wear+(item.phase?` (${item.phase})`:''):(item.rarity??'')};
/** S06-F: the same heading on every skin card (Market, profiles and Inventory). */
export function CardHead({item}:{item:Item}){return <header className="mc-head"><strong title={item.title}>{item.title}</strong><small>{cardSubtitle(item)||'\u00a0'}</small></header>}
export function MarketCard({first,listing,listMode,onDetail,onOffer,onEdit,saved}:{first?:boolean;saved?:Saved;listing:Listing;listMode:boolean;onDetail:()=>void;onProfile?:()=>void;onOffer:()=>void;onEdit?:()=>void}){
 // S10-G: the whole card opens the pop-up (wants, owner, details); the only action on the card is Offer.
 return <article className={`item market-card${listMode?' listitem':''}`} style={rarityStyle(listing)} onClick={e=>{if(!(e.target as HTMLElement).closest('button,a'))onDetail()}}>
  <CardHead item={listing}/>{saved&&!listing.mine&&<SaveButton title={listing.title} on={saved.has(listing.listing_id)} onToggle={()=>saved.toggle(listing.listing_id)}/>}
  <SkinVisual item={listing} first={first} onClick={onDetail}/>
  <SkinInfo item={listing} onClick={onDetail} askInFoot/>
  {/* S26-AD: what they ask on one side of the cut, your answer on the other. */}
  <div className="itemfoot cutfoot">
   <span className="cut-ask" title={listing.ask_minor?tr('Price set by the owner. A minimum only warns; offers are never blocked.'):tr('Asking price = estimate + the seller\'s margin. A minimum only warns; offers are never blocked.')}>{askingPrice(listing)!==null&&<><small>{tr('Asking')}<Deal item={listing}/></small><b>{money(askingPrice(listing)!)}</b>{minimumOffer(listing)!==null&&<small>{tr('min')} {money(minimumOffer(listing)!)}</small>}</>}</span>
   {listing.mine?onEdit?<button className="offer offer-cta mine-edit" title={tr('Your listing')} aria-label={tr('Edit listing for {0}',listing.title)} onClick={onEdit}>{tr('Edit')}</button>:<span className="listing-state listed">{tr('Your listing')}</span>:<button className="offer offer-cta" onClick={onOffer}>{tr('Offer')}</button>}
  </div>
 </article>
}
/** S20-E: `onSignIn` is set for a visitor: everything is visible except who has each skin, and acting asks to sign in. */
type MarketProps={/** Changes each time a notice asks for the saved skins. */openSaved?:number;onSignIn?:()=>void;api:Api;reloadKey?:number;onMakeOffer:(prefill:OfferPrefill)=>void;onProfile:(id:string)=>void;onNewRequest:()=>void;onInventory:()=>void;memory:{current:MarketMemory|null}};
/** S06-M: what the Market looked like when it was left. */
export type MarketMemory={at:number;category:string;query:string;ownOnly:boolean;hideMine:boolean;accepted:string;conditions:string[];sort:Sort;view:'skins'|'inventories';layout:'grid'|'list';weapon:string|null;skin:string|null;special:string[];advanced:AdvancedFilters;page:MarketPage|null};
type Sort='value-low'|'value-high'|'float'|'name'|'newest'|'best-deal';
/** S10-Q: one card of the category strip: a skin, its lowest price overall and per wear. */
export type SkinGroup={name:string;weapon:string;count:number;minPrice:number|null;icon:string|null;color:string|null;wears:Record<string,number>};
export type MarketPage={items:Listing[];total:number;counts:Record<string,number>;icons:Record<string,string>;weapons?:Record<string,Record<string,number>>;skins?:SkinGroup[];nextCursor:string|null;truncated?:boolean};
/** S10-J: the API filters, searches and sorts every listing; the browser loads 48 at a time while scrolling. */
/** S10-N: advanced filters as typed in the panel (euros and floats as text). */
export type AdvancedFilters={minPrice:string;maxPrice:string;minFloat:string;maxFloat:string;sticker:string;charm:string};
/** Up to five applied stickers, one per line, as the API takes them. */
export const STICKER_SLOTS=[0,1,2,3,4] as const;
export const stickerNames=(text:string)=>text.split('\n').map(x=>x.trim().slice(0,60)).filter(Boolean);
export const NO_ADVANCED:AdvancedFilters={minPrice:'',maxPrice:'',minFloat:'',maxFloat:'',sticker:'',charm:''};
const euroCents=(t:string)=>{const v=toEuroCents(t);return v==null||v>999_999_999?null:String(v)};
const floatText=(t:string)=>{const v=t.trim().replace(',','.');return /^(0(\.\d{1,8})?|1(\.0{1,8})?|\.\d{1,8})$/.test(v)?(v.startsWith('.')?'0'+v:v):null};
export function marketQuery(f:{category:string;query:string;ownOnly:boolean;hideMine?:boolean;accepted:string;conditions:string[];sort:Sort;weapon?:string|null;skin?:string|null;special?:string[];advanced?:AdvancedFilters;limit?:number},cursor?:string|null){
 const p=new URLSearchParams();
 if(f.category!=='all')p.set('category',f.category);
 if(f.query.trim())p.set('q',f.query.trim().slice(0,100));
 if(f.conditions.length)p.set('wear',f.conditions.join(','));
 if(f.ownOnly)p.set('acceptsOwn','true');
 if(f.hideMine)p.set('hideMine','true');
 if(f.accepted!=='all')p.set('acceptsCategory',f.accepted);
 if(f.weapon)p.set('weapon',f.weapon);
 if(f.skin)p.set('skin',f.skin);
 if(f.special?.length)p.set('special',f.special.join(','));
 const a=f.advanced;
 if(a){const minP=euroCents(a.minPrice),maxP=euroCents(a.maxPrice),minF=floatText(a.minFloat),maxF=floatText(a.maxFloat);
  if(minP)p.set('minPrice',minP);if(maxP)p.set('maxPrice',maxP);if(minF&&minF!=='0')p.set('minFloat',minF);if(maxF&&Number(maxF)<1)p.set('maxFloat',maxF);
  const stickers=stickerNames(a.sticker);if(stickers.length)p.set('sticker',stickers.join('\n'));if(a.charm.trim())p.set('charm',a.charm.trim().slice(0,60))}
 if(f.sort!=='value-low')p.set('sort',f.sort);
 if(cursor)p.set('cursor',cursor);
 if(f.limit)p.set('limit',String(f.limit));
 const q=p.toString();return '/market'+(q?'?'+q:'');
}
/** S26-AW (Marc): the search of Looking for, over what is listed: type, and pick the skin by its picture. */
function MarketSearch({query,onQuery,skins,onPick}:{query:string;onQuery:(q:string)=>void;/** Undefined while the answer is on its way. */skins?:SkinGroup[];onPick:(name:string)=>void}){
 const [open,setOpen]=useState(false),box=useRef<HTMLDivElement>(null),shown=open&&query.trim().length>1;
 return <div className="search market-find" ref={box} onBlur={e=>{if(!box.current?.contains(e.relatedTarget as Node))setOpen(false)}}>{icon('search')}<input type="search" autoComplete="off" aria-label={tr('Search skins')} placeholder={tr('Search skins')} value={query} onFocus={()=>setOpen(true)} onChange={e=>{onQuery(e.target.value);setOpen(true)}} onKeyDown={e=>{if(e.key==='Escape'&&shown){e.preventDefault();e.stopPropagation();setOpen(false)}if(e.key==='Enter')setOpen(false)}}/>
  {shown&&<div className="market-found" aria-label={tr('Skin suggestions')}>{!skins?<p role="status">{tr('Searching…')}</p>:skins.length?skins.map(s=><button type="button" key={s.name} style={rarityStyle({rarity_color:s.color})} onMouseDown={e=>e.preventDefault()} onClick={()=>{setOpen(false);onPick(s.name)}}><Pic size="sm" item={{title:s.name,icon_path:s.icon,rarity_color:s.color}}/><span><strong>{s.name}</strong><small>{s.count===1?tr('1 listing'):tr('{0} listings',s.count)}{s.minPrice!==null?' · '+tr('from {0}',money(s.minPrice)):''}</small></span></button>):<p>{tr('Nobody has it listed right now')}</p>}</div>}
 </div>;
}
/** S10-Q: one row of categories (text and chevron); the open one shows its panel underneath. */
function CategoryBar({categories,active,openId,onPick}:{categories:{id:string;name:string}[];active:string;openId:string|null;onPick:(id:string)=>void}){
 // S06-M: the bar fades at the edge while there are more categories to scroll to.
 const bar=useRef<HTMLElement|null>(null),[more,setMore]=useState(false);
 useEffect(()=>{const el=bar.current;if(!el)return;const update=()=>setMore(el.scrollLeft+el.clientWidth<el.scrollWidth-4);update();el.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);return()=>{el.removeEventListener('scroll',update);window.removeEventListener('resize',update)}},[categories.length]);
 return <nav ref={bar} className={'cat-bar'+(more?' has-more':'')} aria-label={tr('Categories')}>{categories.map(c=><button type="button" key={c.id} aria-pressed={active===c.id} aria-expanded={openId===c.id}
  className={'cat-tab'+(active===c.id?' active':'')+(openId===c.id?' open':'')} onClick={()=>onPick(c.id)}>{c.name}<svg className={'cat-caret'+(openId===c.id?' up':'')} aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>)}</nav>;
}
const STEAM_THUMB=(path:string)=>STEAM_ICON.test(path)?`https://community.cloudflare.steamstatic.com/economy/image/${path}/256fx192f`:null;
/** S10-Q: weapon tabs and a strip of skin cards ("from €X", lowest price per wear on hover); a card filters to that skin. */
function CategoryPanel({name,weapons,weapon,onWeapon,skins,skin,onSkin,loading}:{name:string;weapons?:Record<string,number>;weapon:string|null;onWeapon:(w:string|null)=>void;skins:SkinGroup[];skin:string|null;onSkin:(s:string|null)=>void;loading?:boolean}){
 const strip=useRef<HTMLDivElement|null>(null),[edges,setEdges]=useState({start:true,end:true});
 const scroll=(dir:number)=>strip.current?.scrollBy({left:dir*strip.current.clientWidth*0.8,behavior:'smooth'});
 // Marc (2026-12-21): the mouse wheel also moves the strip sideways; the arrows show only when there is more to see.
 useEffect(()=>{const el=strip.current;if(!el)return;
  const update=()=>setEdges({start:el.scrollLeft<=2,end:el.scrollLeft+el.clientWidth>=el.scrollWidth-2});
  // S10-W: vertical wheel → horizontal scroll (line/page wheel modes converted to pixels). While the strip can
  // still move, the page does not scroll; at either end the wheel goes back to scrolling the page.
  const wheel=(e:WheelEvent)=>{if(el.scrollWidth<=el.clientWidth||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
   const dy=e.deltaY*(e.deltaMode===1?40:e.deltaMode===2?el.clientWidth:1);
   const atStart=el.scrollLeft<=1&&dy<0,atEnd=el.scrollLeft+el.clientWidth>=el.scrollWidth-1&&dy>0;
   if(atStart||atEnd)return;e.preventDefault();el.scrollLeft+=dy*1.5};
  update();el.addEventListener('scroll',update,{passive:true});el.addEventListener('wheel',wheel,{passive:false});window.addEventListener('resize',update);
  return()=>{el.removeEventListener('scroll',update);el.removeEventListener('wheel',wheel);window.removeEventListener('resize',update)}},[skins.length]);
 const wearOrder=['FN','MW','FT','WW','BS'];
 return <section className="cat-panel" aria-label={name}>
  {weapons&&Object.keys(weapons).length>1&&<div className="weapon-tabs" role="tablist" aria-label={tr('Weapon')}>
   <button role="tab" aria-selected={!weapon} className={!weapon?'active':''} onClick={()=>onWeapon(null)}>{tr('All')}</button>
   {Object.entries(weapons).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([w,n])=><button role="tab" key={w} aria-selected={weapon===w} className={weapon===w?'active':''} onClick={()=>onWeapon(w)}>{w}<span className="count">{n}</span></button>)}
  </div>}
  <div className="skin-strip-wrap">
   <div className="skin-strip" ref={strip}>
    <button type="button" className={'skin-card view-all'+(!skin?' active':'')} onClick={()=>onSkin(null)}><strong>{weapon??name}</strong><small>{loading?tr('Loading…'):tr('View all')}</small></button>
    {skins.map(g=>{const local=imageFor({title:g.name} as Item),thumb=g.icon?STEAM_THUMB(g.icon):local?'/assets/'+local:null,label=g.name.includes(' | ')?g.name.split(' | ').slice(1).join(' | '):g.name;
     const tip=[g.name,...wearOrder.filter(w=>g.wears[w]!==undefined).map(w=>`${wearNames[w]} – ${money(g.wears[w]!)}`),tr('{0} listed',g.count)].join('\n');
     return <button type="button" key={g.name} title={tip} aria-pressed={skin===g.name} className={'skin-card'+(skin===g.name?' active':'')}
      style={g.color?{['--rarity' as string]:'#'+g.color}:undefined} onClick={()=>onSkin(skin===g.name?null:g.name)}>
      {!weapon&&g.name.includes(' | ')&&<span className="skin-weapon">{g.weapon}</span>}<strong>{label}</strong><small>{g.minPrice===null?tr('No price yet'):tr('from ')+money(g.minPrice)}</small>
      {thumb?<img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span className="skin-card-empty"/>}
      <span className="skin-card-count">{g.count}</span>
     </button>})}
   </div>
   <button type="button" className="strip-arrow left" aria-label={tr('Scroll left')} disabled={edges.start} onClick={()=>scroll(-1)}>‹</button><button type="button" className="strip-arrow right" aria-label={tr('Scroll right')} disabled={edges.end} onClick={()=>scroll(1)}>›</button>
  </div>
 </section>;
}
export default function Market({openSaved=0,onSignIn,api,reloadKey=0,onMakeOffer,onProfile,onNewRequest,onInventory,memory}:MarketProps){
 const guest=!!onSignIn,kept=useSaved(api,guest),hearts=guest?undefined:kept;
 const [showSaved,setShowSaved]=useState(false);
 useEffect(()=>{if(openSaved)setShowSaved(true)},[openSaved]);
 // S06-M: coming back to the Market finds it as it was left: search, filters, order and the listings already loaded.
 const [was]=useState(()=>memory.current);
 const [category,setCategory]=useState(was?.category??'all'),[query,setQuery]=useState(was?.query??''),[ownOnly,setOwnOnly]=useState(was?.ownOnly??false),[hideMine,setHideMine]=useState(was?.hideMine??false),[accepted,setAccepted]=useState(was?.accepted??'all'),[conditions,setConditions]=useState<string[]>(was?.conditions??[]),[sort,setSort]=useState<Sort>(was?.sort??'best-deal'),[view,setView]=useState<'skins'|'inventories'>(was?.view??'skins'),[layout,setLayout]=useState<'grid'|'list'>(was?.layout??'grid'),[mobileFilters,setMobileFilters]=useState(false),[detail,showDetail]=useState<Listing|null>(null),[edit,setEdit]=useState<Listing|null>(null),[menu,setMenu]=useState(false),[guide,setGuide]=useState(false);
 const [page,setPage]=useState<MarketPage|null>(was?.page??null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(''),[search,setSearch]=useState(was?.query??'');
 useEffect(()=>{const t=setTimeout(()=>setSearch(query),250);return()=>clearTimeout(t)},[query]);
 // S10-N: weapon tab, special and the typed filters (debounced like the search).
 const [weapon,setWeapon]=useState<string|null>(was?.weapon??null),[special,setSpecial]=useState<string[]>((was?.special??[]).slice(0,1)),[advanced,setAdvanced]=useState<AdvancedFilters>(was?.advanced??NO_ADVANCED),[advancedSent,setAdvancedSent]=useState<AdvancedFilters>(was?.advanced??NO_ADVANCED);
 useEffect(()=>{const t=setTimeout(()=>setAdvancedSent(advanced),400);return()=>clearTimeout(t)},[advanced]);
 // S10-Q: picking a skin card filters to that skin; the panel under the category bar can be folded.
 const [skin,setSkin]=useState<string|null>(was?.skin??null),[panelOpen,setPanelOpen]=useState(false);
 // S10-R (Marc): the bar only opens a category's panel; the filter applies when a weapon tab, a card or View all is picked.
 const [openCat,setOpenCat]=useState<string|null>(null),[panelWeapon,setPanelWeapon]=useState<string|null>(null),[panelPage,setPanelPage]=useState<MarketPage|null>(null);
 const applyCat=(c:string,w:string|null=null,sk:string|null=null)=>{setCategory(c);setWeapon(w);setSkin(sk)};
 // Marc (2026-12-21): the panel floats over the page instead of pushing the grid down; it closes on a pick, outside click or Escape.
 const catWrap=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{if(!panelOpen)return;const out=(e:MouseEvent)=>{if(catWrap.current&&!catWrap.current.contains(e.target as Node))setPanelOpen(false)};const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setPanelOpen(false)};document.addEventListener('mousedown',out);document.addEventListener('keydown',esc);return()=>{document.removeEventListener('mousedown',out);document.removeEventListener('keydown',esc)}},[panelOpen]);
 const setAdv=(k:keyof AdvancedFilters,v:string)=>setAdvanced(a=>({...a,[k]:v}));
 const filters=useMemo(()=>({category,query:search,ownOnly,hideMine,accepted,conditions,sort,weapon,skin,special,advanced:advancedSent}),[category,search,ownOnly,hideMine,accepted,conditions,sort,weapon,skin,special,advancedSent]);
 // The open panel reads its own counts and cards, without touching the grid until something is picked.
 useEffect(()=>{if(!panelOpen||!openCat)return;let live=true;
  api<MarketPage>(marketQuery({category:openCat,weapon:panelWeapon,skin:null,query:'',ownOnly:false,accepted:'all',conditions:[],sort:'value-low',limit:1})).then(p=>{if(live)setPanelPage(p)},()=>{if(live)setPanelPage({items:[],total:0,counts:{},icons:{},nextCursor:null})});
  return()=>{live=false}},[api,panelOpen,openCat,panelWeapon,reloadKey]);
 useEffect(()=>{memory.current={at:was&&page===was.page?was.at:Date.now(),category,query,ownOnly,hideMine,accepted,conditions,sort,view,layout,weapon,skin,special,advanced,page}});
 // S06-M: an open listing has its own address: it can be shared, and Back closes it instead of leaving the Market.
 const [gone,setGone]=useState(''),pageItems=useRef<Listing[]>([]);pageItems.current=page?.items??[];
 const setDetail=useCallback((l:Listing|null)=>{
  const h=window.history,state=h.state as {depth?:number;listing?:boolean}|null;
  if(l){const url='/market?listing='+encodeURIComponent(l.listing_id);setGone('');showDetail(l);if(state?.listing)h.replaceState(state,'',url);else h.pushState({app:true,depth:(state?.depth??0)+1,listing:true},'',url)}
  else if(state?.listing)h.back();
  else{showDetail(null);h.replaceState(state,'','/market')}
 },[]);
 useEffect(()=>{let live=true;
  const follow=()=>{const id=window.location.pathname==='/market'?new URLSearchParams(window.location.search).get('listing'):null;
   if(!id){showDetail(null);return}
   const known=pageItems.current.find(x=>x.listing_id===id);if(known){showDetail(known);return}
   // S26-AC: a late answer never reopens a listing that was closed meanwhile.
   const still=()=>live&&window.location.pathname==='/market'&&new URLSearchParams(window.location.search).get('listing')===id;
   api<Listing>('/listings/'+encodeURIComponent(id)).then(x=>{if(still())showDetail(x)},()=>{if(!still())return;setGone(tr('This listing is no longer available. The skin was traded or taken off the Market.'));window.history.replaceState({...window.history.state,listing:false},'','/market')})};
  follow();window.addEventListener('popstate',follow);return()=>{live=false;window.removeEventListener('popstate',follow)}},[api]);
 const generation=useRef(0),keep=useRef(!!was?.page&&Date.now()-was.at<180_000);
 useEffect(()=>{
  if(keep.current){keep.current=false;return}
  const g=++generation.current;setLoading(true);setLoadError('');
  api<MarketPage>(marketQuery(filters)).then(p=>{if(g===generation.current)setPage(p)},e=>{if(g===generation.current)setLoadError(e instanceof Error?e.message:tr('Could not load the Market'))}).finally(()=>{if(g===generation.current)setLoading(false)});
 },[api,filters,reloadKey]);
 const loadMore=useCallback(()=>{
  if(!page?.nextCursor||loading)return;
  const g=generation.current;setLoading(true);
  api<MarketPage>(marketQuery(filters,page.nextCursor)).then(p=>{if(g!==generation.current)return;setPage(old=>{if(!old)return p;const seen=new Set(old.items.map(x=>x.listing_id));return {...p,items:[...old.items,...p.items.filter(x=>!seen.has(x.listing_id))]}})},e=>{if(g===generation.current)setLoadError(e instanceof Error?e.message:tr('Could not load more listings'))}).finally(()=>{if(g===generation.current)setLoading(false)});
 },[api,filters,page,loading]);
 const sentinel=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{const el=sentinel.current;if(!el||typeof IntersectionObserver==='undefined')return;const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))loadMore()},{rootMargin:tr('600px 0px')});o.observe(el);return()=>o.disconnect()},[loadMore,view]);
 const filtered=page?.items??[],total=page?.total??0,counts=page?.counts??{},icons=page?.icons??{};
 const allCount=Object.values(counts).reduce((a,n)=>a+n,0);
 const groups=useMemo(()=>{const map=new Map<string,Listing[]>();for(const item of filtered){if(item.mine)continue;const existing=map.get(item.owner_id);if(existing)existing.push(item);else map.set(item.owner_id,[item])}return [...map.values()]},[filtered]);
 function reset(){setCategory('all');setQuery('');setOwnOnly(false);setHideMine(false);setAccepted('all');setConditions([]);setWeapon(null);setSkin(null);setSpecial([]);setAdvanced(NO_ADVANCED)}
 function makeOffer(l:Listing){if(onSignIn){if(window.location.search!=='?listing='+encodeURIComponent(l.listing_id))setDetail(l);onSignIn();return}showDetail(null);onMakeOffer({recipientId:l.owner_id,recipientName:l.owner_name,offeredAssetIds:[],requestedAssetIds:[l.id]})}
 // S26-F: your own listing is edited here; only its card is read again, so the page stays where it was.
 async function saved(){const id=edit!.listing_id,fresh=await api<Listing>('/listings/'+encodeURIComponent(id)).catch(()=>null);if(fresh)setPage(p=>p&&{...p,items:p.items.map(x=>x.listing_id===id?{...x,...fresh}:x)});setEdit(null)}
 const advancedOn=Object.values(advanced).some(v=>v.trim());
 const active=category!=='all'||query.trim()||ownOnly||hideMine||accepted!=='all'||conditions.length>0||!!weapon||!!skin||special.length>0||advancedOn;
 return <section className="market-page">
  {gone&&<div className="market-gone" role="status"><span>{gone}</span><button className="btn sm" onClick={()=>setGone('')}>{tr('OK')}</button></div>}
  {/* S26-BB: the menu already says where you are. Every page starts with its tabs on the left and what you can do on the right. */}
  <div className="pagebar market-pagebar"><h1 className={guest?undefined:'sr-only'}>{tr('Market')}</h1>{guest?<button className="how-link" onClick={()=>setGuide(true)}>{tr('How trading works')}{' '}{icon('arrow')}</button>:<div className="segment" aria-label={tr('Browse market by')}><button aria-pressed={view==='skins'} className={view==='skins'?'active':''} onClick={()=>setView('skins')}>{tr('Skins')}</button><button aria-pressed={view==='inventories'} className={view==='inventories'?'active':''} onClick={()=>setView('inventories')}>{tr('Inventories')}</button></div>}<div className="actions market-actions">{!guest&&<button className="btn outline saved-open" onClick={()=>setShowSaved(true)}><Heart/>{tr('Saved skins')}</button>}<button className="btn outline" onClick={onInventory}>{tr('List my skins')}</button><button className="btn primary" onClick={onNewRequest}>{tr('New request')}</button></div><button className="iconbtn mobile-market-menu" aria-label={tr('Market actions')} onClick={()=>setMenu(true)}>{icon('more')}</button></div>
  <div className="cat-wrap" ref={catWrap}>
  <CategoryBar categories={topBarCategories()} active={category} openId={panelOpen?openCat:null} onPick={id=>{
   if(panelOpen&&openCat===id){setPanelOpen(false);return}
   setOpenCat(id);setPanelWeapon(category===id?weapon:null);setPanelPage(null);setPanelOpen(true)}}/>
  {panelOpen&&openCat&&<CategoryPanel name={topBarCategories().find(c=>c.id===openCat)?.name??''} weapons={inGroup(openCat).some(isSkinCategory)?tabWeapons(openCat,panelPage?.weapons):undefined} weapon={panelWeapon}
   onWeapon={w=>{setPanelWeapon(w);applyCat(openCat,w)}} skins={panelPage?.skins??[]} skin={category===openCat?skin:null} loading={!panelPage}
   onSkin={v=>{applyCat(openCat,panelWeapon,v);setPanelOpen(false)}}/>}
  </div>
  <div className="market-shell">
   <aside className={`filters${mobileFilters?' mobileopen':''}`} aria-label={tr('Market filters')}>
    <div className="filterhead"><h2>{tr('Filters')}</h2><button className="textbtn" onClick={reset}>{tr('Reset')}</button></div>
    {!guest&&<label className="filteropt hide-mine"><input type="checkbox" checked={hideMine} onChange={e=>setHideMine(e.target.checked)}/>{tr('Hide my skins')}</label>}<details className="filtergroup" open><summary>{tr('Price')}</summary><div className="filter-range"><label>{tr('Min {0}',currencySymbol)}<input className="input" inputMode="decimal" placeholder="0" aria-invalid={toEuroCents(advanced.minPrice)===undefined||undefined} value={advanced.minPrice} onChange={e=>setAdv('minPrice',e.target.value)}/></label><label>{tr('Max {0}',currencySymbol)}<input className="input" inputMode="decimal" placeholder={tr('Any')} aria-invalid={toEuroCents(advanced.maxPrice)===undefined||undefined} value={advanced.maxPrice} onChange={e=>setAdv('maxPrice',e.target.value)}/></label></div></details>
    <details className="filtergroup" open><summary>{tr('Wear')}</summary><div className="wear-bar" aria-hidden="true"/><div className="filter-range"><label>{tr('Min float')}<input className="input" inputMode="decimal" placeholder="0" aria-invalid={(!!advanced.minFloat.trim()&&floatText(advanced.minFloat)===null)||undefined} value={advanced.minFloat} onChange={e=>setAdv('minFloat',e.target.value)}/></label><label>{tr('Max float')}<input className="input" inputMode="decimal" placeholder="1" aria-invalid={(!!advanced.maxFloat.trim()&&floatText(advanced.maxFloat)===null)||undefined} value={advanced.maxFloat} onChange={e=>setAdv('maxFloat',e.target.value)}/></label></div>
     <div className="wear-chips">{Object.entries(wearNames).map(([code,name])=><button type="button" key={code} title={name} aria-pressed={conditions.includes(code)} className={conditions.includes(code)?'active':''} onClick={()=>setConditions(old=>old.includes(code)?old.filter(x=>x!==code):[...old,code])}>{code}</button>)}</div></details>
    <details className="filtergroup" open><summary>{tr('Special')}</summary><div className="special-grid">{([['',tr('All')],['normal','Normal'],['stattrak','StatTrak™'],['souvenir','Souvenir']] as const).map(([id,label])=><label className={'filteropt special-'+(id||'all')} key={id}><input type="radio" name="market-special" checked={(special[0]??'')===id} onChange={()=>setSpecial(id?[id]:[])}/>{label}</label>)}</div></details>
    <details className="filtergroup"><summary>{tr('Stickers')}</summary><div className="sticker-slots">{STICKER_SLOTS.map(n=>{const slots=advanced.sticker.split('\n');return <label key={n}><span>{tr('Slot {0}',n+1)}</span><input className="input" maxLength={60} placeholder={tr('Name')} value={slots[n]??''} onChange={e=>setAdv('sticker',STICKER_SLOTS.map(i=>i===n?e.target.value:slots[i]??'').join('\n'))}/></label>})}<small>{tr('In any order.')}</small></div></details>
    <details className="filtergroup"><summary>{tr('Charms')}</summary><input className="input" placeholder={tr('Charm name')} aria-label={tr('Has a charm named')} value={advanced.charm} onChange={e=>setAdv('charm',e.target.value)}/></details>
    <details className="filtergroup"><summary>{tr('Trade matches')}</summary>{!guest&&<label className="filteropt"><input type="checkbox" checked={ownOnly} onChange={e=>setOwnOnly(e.target.checked)}/>{tr('Accepts items I own')}</label>}<label className="field mt-field">{tr('Accepts category')}<select className="select full" value={accepted} onChange={e=>setAccepted(e.target.value)}><option value="all">{tr('Any category')}</option>{categories.filter(c=>c.id!=='all').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></details>
    <div className="mobile-filter-footer"><button className="btn primary full" onClick={()=>setMobileFilters(false)}>{tr('Show')}{' '}{total} {total===1?tr('listing'):tr('listings')}</button></div>
   </aside>
   <div className="market-content">
    <div className="toolbar market-toolbar"><MarketSearch query={query} onQuery={setQuery} skins={query.trim()===search.trim()&&!loading?page?.skins:undefined} onPick={name=>{setQuery('');setSkin(name)}}/>
     <button className="btn mobile-filter" onClick={()=>setMobileFilters(true)}>{icon('filter')} {' '}{tr('Filters')}</button>
     <select className="select sort" aria-label={tr('Sort market')} value={sort} onChange={e=>setSort(e.target.value as Sort)}><option value="value-low">{tr('Lowest value')}</option><option value="value-high">{tr('Highest value')}</option><option value="newest">{tr('Newest')}</option><option value="best-deal">{tr('Best deals')}</option><option value="float">{tr('Lowest float')}</option><option value="name">{tr('Name')}</option></select>
    </div>
    <div className="resultbar"><span>{page||loadError?<><span className="count">{view==='skins'?total:groups.length}</span> {view==='skins'?(total===1?tr('listing'):tr('listings')):(groups.length===1?tr('trader'):tr('traders'))+(page?.nextCursor?tr(' so far'):'')}</>:<i className="sk sk-count" aria-hidden="true"/>}</span><div className="right">{!guest&&<label className="quick-available"><input type="checkbox" checked={hideMine} onChange={e=>setHideMine(e.target.checked)}/> {' '}{tr('Hide my skins')}</label>}{!guest&&<label className="quick-available"><input type="checkbox" checked={ownOnly} onChange={e=>setOwnOnly(e.target.checked)}/> {' '}{tr('Accepts items I own')}</label>}{view==='skins'&&<div className="viewgroup"><button type="button" className={layout==='grid'?'active':''} aria-label={tr('Grid view')} aria-pressed={layout==='grid'} onClick={()=>setLayout('grid')}>{icon('grid')}</button><button type="button" className={layout==='list'?'active':''} aria-label={tr('List view')} aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>{icon('list')}</button></div>}</div></div>
    {active&&<div className="filtertags">{query.trim()&&<button className="filtertag" onClick={()=>setQuery('')}>{query} {icon('close')}</button>}{category!=='all'&&<button className="filtertag" onClick={()=>applyCat('all')}>{categoryName(category)} {icon('close')}</button>}{ownOnly&&<button className="filtertag" onClick={()=>setOwnOnly(false)}>{tr('Accepts my items')}{' '}{icon('close')}</button>}{hideMine&&<button className="filtertag" onClick={()=>setHideMine(false)}>{tr('Without my skins')}{' '}{icon('close')}</button>}{accepted!=='all'&&<button className="filtertag" onClick={()=>setAccepted('all')}>{tr('Accepts')}{' '}{categories.find(c=>c.id===accepted)?.name.toLowerCase()} {icon('close')}</button>}{conditions.map(code=><button className="filtertag" key={code} onClick={()=>setConditions(old=>old.filter(c=>c!==code))}>{wearNames[code]} {icon('close')}</button>)}{weapon&&<button className="filtertag" onClick={()=>setWeapon(null)}>{weapon} {icon('close')}</button>}{skin&&<button className="filtertag" onClick={()=>setSkin(null)}>{skin} {icon('close')}</button>}{special.map(x=><button className="filtertag" key={x} onClick={()=>setSpecial(o=>o.filter(y=>y!==x))}>{x==='stattrak'?tr('StatTrak™'):x==='souvenir'?tr('Souvenir'):tr('Normal')} {icon('close')}</button>)}{(advanced.minPrice||advanced.maxPrice)&&<button className="filtertag" onClick={()=>setAdvanced(a=>({...a,minPrice:'',maxPrice:''}))}>{currencySymbol} {advanced.minPrice||'0'}–{advanced.maxPrice||'∞'} {icon('close')}</button>}{(advanced.minFloat||advanced.maxFloat)&&<button className="filtertag" onClick={()=>setAdvanced(a=>({...a,minFloat:'',maxFloat:''}))}>{tr('Float')}{' '}{advanced.minFloat||'0'}–{advanced.maxFloat||'1'} {icon('close')}</button>}{stickerNames(advanced.sticker).length>0&&<button className="filtertag" onClick={()=>setAdv('sticker','')}>{tr('Sticker:')}{' '}{stickerNames(advanced.sticker).join(' + ')} {icon('close')}</button>}{advanced.charm&&<button className="filtertag" onClick={()=>setAdv('charm','')}>{tr('Charm:')}{' '}{advanced.charm} {icon('close')}</button>}</div>}
    {loadError&&<div className="mi-feedback red" role="alert">{loadError}</div>}
    {!filtered.length&&(loading||!page)?<CardSkeleton label={tr('Loading listings…')}/>:!filtered.length&&!active?<div className="empty"><h3>{tr('No skins listed yet')}</h3><p>{tr('Be the first: list yours, or say what you are looking for and traders who have it can write to you.')}</p><div className="empty-actions"><button className="btn primary" onClick={onInventory}>{tr('List my skins')}</button><button className="btn outline" onClick={onNewRequest}>{tr('New request')}</button></div></div>:!filtered.length?<div className="empty"><h3>{tr('No matching listings')}</h3><p>{tr('Try changing your filters or create a request for the skin you want.')}</p><button className="btn" onClick={reset}>{tr('Clear filters')}</button></div>:view==='skins'?<div className={`marketgrid${layout==='list'?' listmode':''}`}>{filtered.map((l,i)=><MarketCard key={l.listing_id} first={i<4} saved={hearts} listing={l} listMode={layout==='list'} onEdit={()=>setEdit(l)} onOffer={()=>makeOffer(l)} onProfile={()=>onProfile(l.owner_id)} onDetail={()=>setDetail(l)}/>)}</div>:<div className="market-inventories">{groups.map(group=>{const first=group[0]!;return <article className="panel" key={first.owner_id}><div className="panelhead"><button className="owner" onClick={()=>onProfile(first.owner_id)}><Avatar name={first.owner_name} hash={first.owner_avatar}/><div className="ownerinfo"><span className="ownername">{first.owner_name}</span><small>{group.length} {active?(group.length===1?tr('matching listing'):tr('matching listings')):(group.length===1?tr('listing'):tr('listings'))}</small></div></button><button className="btn sm" onClick={()=>onProfile(first.owner_id)}>{tr('View inventory')}</button></div><div className="panelbody">{(()=>{const best=[...group].sort((x,y)=>y.price_minor-x.price_minor).slice(0,TRADER_PREVIEW);return <><div className="trader-thumbs">{best.map(l=><button className="trader-tile" style={rarityStyle(l)} title={l.title} key={l.id} onClick={()=>setDetail(l)}><span className="trader-tile-img"><SkinImage item={l}/></span><span className="trader-tile-price" title={estimateTitle(l)}>{hasPrice(l)?moneyRound(l.price_minor):'—'}</span></button>)}</div>{group.length>best.length&&<button type="button" className="trader-more" onClick={()=>onProfile(first.owner_id)}>+{group.length-best.length} {' '}{tr('more · view all')}</button>}</>})()}<div className="mi-trader-total"><small>{active?tr('Matching listed estimate'):tr('Estimated total')}</small><strong>{money(group.reduce((sum,l)=>sum+l.price_minor,0))}</strong></div></div></article>})}</div>}
    <div ref={sentinel} className="market-more" aria-live="polite">{filtered.length>0&&(loading?tr('Loading more…'):page?.nextCursor?<button type="button" className="btn" onClick={loadMore}>{tr('Load more')}</button>:total>filtered.length?null:null)}</div>
   </div>
  </div>
  {edit&&<EditListing key={edit.listing_id} item={{...edit,listed:true}} api={api} onClose={()=>setEdit(null)} onSaved={saved}/>}
  {showSaved&&<SavedSkins saved={kept} onClose={()=>setShowSaved(false)} onOpen={id=>{setShowSaved(false);const known=filtered.find(x=>x.listing_id===id);if(known)setDetail(known);else api<Listing>('/listings/'+encodeURIComponent(id)).then(setDetail,()=>setGone(tr('This listing is no longer available. The skin was traded or taken off the Market.')))}}/>}
  {kept.error&&!showSaved&&<div className="market-gone" role="alert"><span>{kept.error}</span><button className="btn sm" onClick={kept.clear}>{tr('OK')}</button></div>}
  {detail&&<ListingDetail saved={hearts} onEdit={l=>{setDetail(null);setEdit(l)}} onSignIn={onSignIn} listing={detail} api={api} onClose={()=>setDetail(null)} onOffer={makeOffer} onProfile={owner=>{showDetail(null);onProfile(owner)}} onSelect={setDetail}/>}
  {menu&&<LocalModal title={tr('Market actions')} onClose={()=>setMenu(false)}><div className="menu-actions">{!guest&&<button className="btn" onClick={()=>{setMenu(false);setShowSaved(true)}}>{tr('Saved skins')}</button>}<button className="btn primary" onClick={()=>{setMenu(false);onInventory()}}>{tr('List my skins')}</button><button className="btn" onClick={()=>{setMenu(false);onNewRequest()}}>{tr('New request')}</button><button className="btn" onClick={()=>{setMenu(false);setGuide(true)}}>{tr('How trading works')}</button></div></LocalModal>}
  {guide&&<LocalModal title={tr('How trading works')} onClose={()=>setGuide(false)}><div className="guide-steps"><div className="guide-step"><div><h3>{tr('Find a match')}</h3><p>{tr('Browse listed skins or post a request for an item you want.')}</p></div></div><div className="guide-step"><div><h3>{tr('Agree on a revision')}</h3><p>{tr('Propose items from both inventories. Both traders must accept the same revision. Competing offers close once an agreement is made.')}</p></div></div><div className="guide-step"><div><h3>{tr('Complete on Steam')}</h3><p>{tr('SkinTandem never holds items or money. Check the recipient and every item on Steam before you confirm.')}</p></div></div></div></LocalModal>}
 </section>
}
