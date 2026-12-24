'use client';
import {tr,trServer,intl} from '../i18n';
import {useMode} from '../mode';
import {compareEstimate} from '../trade-view';

import {memo,useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {askingPrice,minimumOffer,DEFAULT_MARGIN_PCT} from '../listing-terms';
import {BulkList} from './BulkList';
import {currencySymbol,fromEuroCents,toEuroCents} from '../currency';
import type {ListingDefaults} from './Settings';
import {lookupMessage,type LookupResult} from '../inventory-lookup';
import {bulkEligible} from '../bulk-list';
import {EmptySwap,Pics} from './Swap';
import {useMore} from '../use-more';
import {type Item,categories,fuzzyMatches,money,SkinVisual,SkinInfo,CardHead,AppliedStickers,LocalModal,Availability,PriceTag,rarityStyle} from './Market';

type Api=<T>(path:string,method?:string,body?:unknown)=>Promise<T>;
type InventoryProps={inventory:Item[];api:Api;refresh:()=>Promise<void>;onOpenSetup?:()=>void;toList?:{current:boolean}};
import {priceCoverage} from '../pricing-status';
import './inventory.css';
type SyncStatus={available:boolean;detailsProviderAvailable?:boolean;reason:string|null;message:string|null;inventoryVisibility:string;lastAttemptAt:string|null;lastResult:string|null;lastSuccessAt:string|null;itemCount:number|null;nextSyncAt:string|null;inProgress:boolean;fresh:boolean};
type SyncResult={inspectionResult?:'OK'|'UNAVAILABLE'|'RATE_LIMITED'|'COOLDOWN';result:'OK'|'PRIVATE'|'RATE_LIMITED'|'UNAVAILABLE';itemCount:number|null;removedCount:number;notTradableCount:number;notVisibleCount?:number};
const SYNC_TEXT:Record<Exclude<SyncResult['result'],'OK'>,string>={
 PRIVATE:tr('Your Steam inventory is private. In Steam, set Edit Profile › Privacy Settings › Inventory to Public, then sync again.'),
 RATE_LIMITED:tr('Steam is limiting requests right now. Your last synced inventory is kept; try again in a few minutes.'),
 UNAVAILABLE:tr('Steam did not provide a usable inventory. Your last synced inventory is kept; try again later.'),
};
const when=(iso:string|null)=>iso?new Date(iso).toLocaleString(intl,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):tr('never');

/**
 * S10-C: a single inventory action. «Sync with Steam» already reloads the inventory afterwards, so «Refresh inventory»
 * only appears when Steam sync is not usable (demo mode, no Trade URL, status unavailable). Nothing while the status loads.
 */
export function inventoryAction(mode:string,syncAvailable:boolean|null):'sync'|'refresh'|'none'{
 if(mode!=='steam')return 'refresh';
 return syncAvailable===null?'none':syncAvailable?'sync':'refresh';
}

/** Steam inventory sync (0.10): on demand, after the Trade URL, from the Public Steam inventory. */
function SteamSync({api,refresh,onOpenSetup,onAvailability}:{api:Api;refresh:()=>Promise<void>;onOpenSetup?:()=>void;onAvailability?:(available:boolean)=>void}){
 const [s,setS]=useState<SyncStatus|null>(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{tone:'green'|'red';text:string}|null>(null);
 const load=async()=>{try{setS(await api<SyncStatus>('/me/inventory/sync'))}catch{setS(null)}};
 useEffect(()=>{if(s)onAvailability?.(s.available)},[s,onAvailability]);
 useEffect(()=>{
  let active=true;
  let first=true;
  const check=async()=>{try{const next=await api<SyncStatus>('/me/inventory/sync');if(active)setS(next)}catch{/* Keep the last status during a temporary outage. */if(active&&first)onAvailability?.(false)}finally{first=false}};
  void check();const timer=setInterval(()=>{if(!document.hidden)void check()},30000);
  return()=>{active=false;clearInterval(timer)};
 },[api]);
 async function sync(){setBusy(true);setMsg(null);
  try{const r=await api<SyncResult>('/me/inventory/sync','POST');await refresh();if(r.result!=='OK')setMsg({tone:'red',text:SYNC_TEXT[r.result]})}
  catch(e){setMsg({tone:'red',text:e instanceof Error?e.message:tr('Could not sync your inventory.')})}
  finally{setBusy(false);void load()}
 }
 // S06-K: the first visit after adding the Trade URL brings the skins by itself; later it is always the person's choice.
 const first=useRef(false);
 useEffect(()=>{if(s?.available&&!s.lastAttemptAt&&!s.inProgress&&!first.current){first.current=true;void sync()}});
 if(!s)return null;
 if(!s.available)return <div className="safety-notice sync-panel" role="status"><span>{trServer(s.message??'')}</span>{s.reason==='TRADE_URL_REQUIRED'&&onOpenSetup&&<button className="btn sm primary" onClick={onOpenSetup}>{tr('Add Trade URL')}</button>}</div>;
 // S25-A (Marc): no explanations here. The date is in the button's tooltip; text only when the person has to do something.
 return <><button className="btn outline sm sync-btn" disabled={busy} title={tr('Last synced:')+' '+when(s.lastSuccessAt)} onClick={()=>void sync()}><svg className={'icon'+(busy?' spin':'')} aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/></svg>{busy?tr('Syncing…'):tr('Sync with Steam')}</button>
  {(s.inventoryVisibility==='NOT_PUBLIC'||msg?.tone==='red')&&<p className="sync-warn" role="alert">{msg?.tone==='red'?msg.text:SYNC_TEXT.PRIVATE}</p>}</>;
}
type WantKind='open'|'category'|'item'|'range';
type ListingForm={kind:WantKind;category:string;title:string;min:string;max:string;margin:string;discount:string};
const formFor=(item:Item,defaults:ListingDefaults={defaultMarginPct:DEFAULT_MARGIN_PCT,defaultMaxDiscountPct:null}):ListingForm=>({
 kind:(['open','category','item','range'].includes(item.wanted_kind??'')?item.wanted_kind:'open') as WantKind,
 category:item.wanted_category??'knife',title:item.wanted_title??'',
 min:item.wanted_min_minor!=null?fromEuroCents(item.wanted_min_minor):Math.round(Number(fromEuroCents(item.price_minor*.9))).toString(),
 max:item.wanted_max_minor!=null?fromEuroCents(item.wanted_max_minor):Math.round(Number(fromEuroCents(item.price_minor*1.1))).toString(),
 // S09-A: +8 % and no minimum unless this listing already set its own terms.
 // S06-A: a new listing starts from the account defaults (Settings); an existing one keeps its own terms.
 margin:String(item.listing_id?item.ask_margin_pct??DEFAULT_MARGIN_PCT:defaults.defaultMarginPct),discount:item.listing_id?(item.max_discount_pct!=null?String(item.max_discount_pct):''):(defaults.defaultMaxDiscountPct!=null?String(defaults.defaultMaxDiscountPct):''),
});
function MissingItemCheck({title,api,refresh}:{title:string;api:Api;refresh:()=>Promise<void>}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function check(){
  setBusy(true);
  try{
   const result=await api<LookupResult>('/me/inventory/lookup','POST',{title});
   setMessage(lookupMessage(result));
   if(result.match==='CURRENT')await refresh();
  }catch{setMessage(tr('Could not check the saved inventory. Try again later.'))}
  finally{setBusy(false)}
 }
 return <div>
  <p>{tr('Check past imports by item title. This does not contact Steam.')}</p>
  <button type="button" className="btn sm" disabled={busy} onClick={()=>void check()}>{busy?tr('Checking…'):tr('Check saved inventory')}</button>
  <p role="status">{message}</p>
 </div>;
}
const fieldCents=(input:string)=>toEuroCents(input)??NaN;

/** S25-C: drawn again only when this skin or its tick changes, not when any of the other 999 does. */
const InventoryCard=memo(function InventoryCard({item,on,can,busy,toggle,open,hide}:{item:Item;on:boolean;can:boolean;busy:boolean;toggle:(id:string,on:boolean)=>void;open:(item:Item)=>void;hide:(item:Item)=>void}){
 return <article style={rarityStyle(item)} className={'item invitem'+(on?' bulk-selected':'')}>
   {can&&<label className="bulk-check"><input type="checkbox" checked={on} onChange={e=>toggle(item.id,e.target.checked)} aria-label={tr('Select ')+item.title}/></label>}
   <CardHead item={item}/>
   <SkinVisual item={item}/>
   <SkinInfo item={item}/>{/* S10-H: what a listing asks for is in Edit. */}
   <div className="itemfoot mi-inv-card-actions">
    {item.reserved?<span className="listing-state reserved">{tr('Reserved in agreement')}</span>:item.listed?<div className="mi-listing-actions"><button className="btn sm" disabled={busy||!item.tradable} onClick={()=>open(item)} aria-label={tr('Edit listing for {0}',item.title)}>{tr('Edit')}</button><button className="btn sm" disabled={busy||!item.listing_id} onClick={()=>hide(item)} aria-label={tr('Hide {0}',item.title)}>{tr('Remove')}</button></div>:<button className="offer" disabled={busy||!item.tradable} onClick={()=>open(item)}>{item.sync_required?tr('Sync required'):item.tradable?tr('List skin'):tr('Trade locked')}</button>}
   </div>
  </article>;
});
const savedView=()=>{try{return sessionStorage.getItem('skintandem.inventory')}catch{return null}};
export default function Inventory({inventory,api,refresh,onOpenSetup,toList}:InventoryProps){
 // S06-N: "List my skins" lands on the ones that are not listed yet.
 useEffect(()=>{if(toList)toList.current=false},[toList]);
 const [syncAvailable,setSyncAvailable]=useState<boolean|null>(null);
 // S10-E/S25-A: tick cards, then list them (items) or take them off the Market (stall).
 const [selected,setSelected]=useState<string[]>([]),[bulk,setBulk]=useState(false),[unlisting,setUnlisting]=useState(false);
 const [defaults,setDefaults]=useState<ListingDefaults>({defaultMarginPct:DEFAULT_MARGIN_PCT,defaultMaxDiscountPct:null});
 useEffect(()=>{let live=true;api<ListingDefaults>('/me/settings').then(d=>{if(live)setDefaults(d)}).catch(()=>{});return()=>{live=false}},[api]);
 const mode=useMode();
 const [query,setQuery]=useState(''),[view,setViewState]=useState<'items'|'stall'>(()=>!toList?.current&&typeof sessionStorage!=='undefined'&&savedView()==='stall'?'stall':'items'),[order,setOrder]=useState<'value-high'|'value-low'|'name'>('value-high');
 const [editing,setEditing]=useState<Item|null>(null),[form,setForm]=useState<ListingForm|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState(''),[catalog,setCatalog]=useState<string[]>([]);
 // S25-A (Marc, like CSFloat): what is on the Market is only in the stall, never in both places.
 const stall=useMemo(()=>inventory.filter(x=>x.listed),[inventory]),items=useMemo(()=>inventory.filter(x=>!x.listed),[inventory]),shown=view==='stall'?stall:items;
 const filtered=useMemo(()=>shown.filter(i=>fuzzyMatches(`${i.title} ${i.category} ${i.wear} ${i.phase??''} ${(i.stickers??[]).concat(i.attachments?.charms.map(c=>c.name)??[]).join(' ')}`,query)).sort((a,b)=>order==='name'?a.title.localeCompare(b.title):order==='value-low'?compareEstimate(a,b):compareEstimate(a,b,true)),[shown,query,order]);
 const setView=(v:'items'|'stall')=>{setViewState(v);setSelected([]);setFeedback('');try{sessionStorage.setItem('skintandem.inventory',v)}catch{/* private mode */}};
 const selectable=useMemo(()=>view==='stall'?filtered.filter(x=>!x.reserved):bulkEligible(filtered),[filtered,view]),chosen=useMemo(()=>{const ids=new Set(selected);return shown.filter(x=>ids.has(x.id))},[shown,selected]),value=(list:Item[])=>money(priceCoverage(list).subtotal);
 async function unlist(){setBusy(true);setError('');
  try{const r=await api<{closed:string[]}>('/listings/bulk-close','POST',{assetIds:chosen.slice(0,1000).map(x=>x.id)});await refresh();setSelected([]);setUnlisting(false);setFeedback(r.closed.length===1?tr('1 skin is off the Market.'):tr('{0} skins are off the Market.',r.closed.length))}
  catch(e){setUnlisting(false);setError(e instanceof Error?e.message:tr('Could not hide your listing.'))}finally{setBusy(false)}}

 // Catalog is public demo data, not a third-party lookup. Only suggestions; titles remain explicit.
 useEffect(()=>{
  if(!editing||form?.kind!=='item')return;
  let active=true;const timer=setTimeout(()=>{void api<Array<{title:string}>>('/catalog?q='+encodeURIComponent(form.title)).then(rows=>{if(active)setCatalog([...new Set(rows.map(r=>r.title))])}).catch(()=>{if(active)setCatalog([])})},150);
  return ()=>{active=false;clearTimeout(timer)};
 },[editing,form?.kind,form?.title,api]);
 function open(item:Item){setError('');setFeedback('');setEditing(item);setForm(formFor(item,defaults));setCatalog([])}
 function close(){if(busy)return;setEditing(null);setForm(null);setError('')}
 function patch(value:Partial<ListingForm>){setForm(current=>current?{...current,...value}:null)}
 function listingTerms(){
  if(!form)return null;
  const marginPct=Number(form.margin),maxDiscountPct=form.discount.trim()===''?null:Number(form.discount);
  if(form.margin.trim()===''||!Number.isFinite(marginPct)||marginPct<-90||marginPct>500)throw new Error(tr('Enter an asking margin between −90 % and 500 %.'));
  if(maxDiscountPct!==null&&(!Number.isFinite(maxDiscountPct)||maxDiscountPct<0||maxDiscountPct>95))throw new Error(tr('Enter a maximum discount between 0 % and 95 %, or leave it empty for no minimum.'));
  return {marginPct,maxDiscountPct};
 }
 function wants(){
  if(!editing||!form)return null;
  switch(form.kind){
   case 'open':return {kind:'open'};
   case 'category':return {kind:'category',category:form.category};
   case 'item':{const title=form.title.trim();if(title.length<2||title.length>160)throw new Error(tr('Enter the exact skin name you want (2–160 characters).'));return {kind:'item',title}}
   case 'range':{const minMinor=fieldCents(form.min),maxMinor=fieldCents(form.max);if(!Number.isSafeInteger(minMinor)||!Number.isSafeInteger(maxMinor)||minMinor<0||maxMinor<=0||minMinor>maxMinor)throw new Error(tr('Enter a valid minimum and maximum estimated value.'));return {kind:'range',minMinor,maxMinor}}
  }
 }
 function listingBody(){
  if(!editing||!form)return null;
  return {assetId:editing.id,...listingTerms(),wants:wants()};
 }
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!editing||!form||busy)return;
  setBusy(true);setError('');
  try{const body=listingBody();await api('/listings','POST',body);await refresh();setFeedback(editing.listed?tr('Listing updated.'):tr('Skin listed.'));setEditing(null);setForm(null)}catch(err){setError(err instanceof Error?err.message:tr('Could not save your listing.'))}finally{setBusy(false)}
 }
 async function hide(item:Item){
  if(!item.listing_id||busy)return;setError('');setFeedback('');setBusy(true);
  try{await api('/listings/'+encodeURIComponent(item.listing_id),'DELETE');await refresh();setFeedback(tr('Skin hidden from the Market.'))}catch(err){setError(err instanceof Error?err.message:tr('Could not hide your listing.'))}finally{setBusy(false)}
 }
 const act=useRef({open,hide});act.current={open,hide};
 const onOpen=useCallback((item:Item)=>act.current.open(item),[]),onHide=useCallback((item:Item)=>void act.current.hide(item),[]),toggle=useCallback((id:string,on:boolean)=>setSelected(ids=>on?[...ids,id]:ids.filter(x=>x!==id)),[]);
 const ticked=useMemo(()=>new Set(selected),[selected]),pickable=useMemo(()=>new Set(selectable.map(x=>x.id)),[selectable]);
 const more=useMore(filtered.length,40,view+'|'+order+'|'+query);
 return <section className="inventory-page">
  <div className="pagehead inv-head"><h1>{tr('Inventory')}</h1><div className="actions">{mode==='steam'&&<SteamSync api={api} refresh={refresh} onOpenSetup={onOpenSetup} onAvailability={setSyncAvailable}/>}{inventoryAction(mode,syncAvailable)==='refresh'&&<button className="btn" onClick={()=>{setBusy(true);setFeedback('');setError('');void refresh().then(()=>setFeedback(tr('Inventory refreshed.'))).catch(err=>setError(err instanceof Error?err.message:tr('Unable to refresh.'))).finally(()=>setBusy(false))}} disabled={busy}>{tr('Refresh inventory')}</button>}</div></div>
  {!inventory.length?<EmptySwap title={tr('Your skins will be here')}><p>{mode==='steam'&&syncAvailable===false?tr('Add your Steam Trade URL first. Then your tradable skins come from Steam by themselves.'):tr('Only tradable CS2 items from your public Steam inventory are shown. Items in trade hold appear when Steam releases them.')}</p></EmptySwap>:<>
  <div className="inv-views" role="tablist" aria-label={tr('Inventory visibility')}>{([['items',tr('My skins'),items],['stall',tr('My stall'),stall]] as const).map(([id,label,list])=><button key={id} type="button" role="tab" aria-selected={view===id} className={view===id?'active':''} onClick={()=>setView(id)}><strong>{label} <span>{list.length}</span></strong><small>{value(list)}</small></button>)}</div>
  {feedback&&<div className="mi-feedback green" role="status">{feedback}</div>}{error&&!editing&&<div className="mi-feedback red" role="alert">{error}</div>}
  <div className="toolbar inventory-toolbar">
   <label className="search"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input aria-label={tr('Search my inventory')} type="search" placeholder={tr('Search skins or stickers')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <select className="select sort" aria-label={tr('Sort inventory')} value={order} onChange={e=>setOrder(e.target.value as typeof order)}><option value="value-high">{tr('Highest value')}</option><option value="value-low">{tr('Lowest value')}</option><option value="name">{tr('Name')}</option></select>
   <button type="button" className="btn outline inv-all" disabled={!selectable.length} onClick={()=>setSelected(chosen.length>=selectable.length?[]:selectable.map(x=>x.id))}>{chosen.length&&chosen.length>=selectable.length?tr('Clear selection'):tr('Select all ({0})',selectable.length)}</button>
  </div>
  {bulk&&<BulkList defaults={defaults} items={chosen.slice(0,1000)} api={api} onClose={()=>setBulk(false)} onDone={async message=>{setBulk(false);setSelected([]);await refresh();setFeedback(message)}}/>}
  {unlisting&&<LocalModal title={chosen.length===1?tr('Take 1 skin off the Market?'):tr('Take {0} skins off the Market?',chosen.length)} onClose={()=>{if(!busy)setUnlisting(false)}} footer={<><button className="btn" onClick={()=>setUnlisting(false)} disabled={busy}>{tr('Cancel')}</button><button className="btn primary" onClick={()=>void unlist()} disabled={busy}>{busy?tr('Saving…'):tr('Take off the Market')}</button></>}><div className="inv-confirm"><Pics items={chosen.slice(0,5)} size="md"/><p>{tr('They go back to My skins. Offers you already received stay open.')}</p></div></LocalModal>}
  {filtered.length?<div className="invgrid">{filtered.slice(0,more.shown).map(item=><InventoryCard key={item.id} item={item} on={ticked.has(item.id)} can={pickable.has(item.id)} busy={busy} toggle={toggle} open={onOpen} hide={onHide}/>)}{more.shown<filtered.length&&<div ref={more.ref} className="more-mark" aria-hidden="true"/>}</div>:query.trim()?<div className="empty"><h3>{tr('No skins found')}</h3>
   {mode==='steam'&&view==='items'&&query.trim().length>=3&&query.trim().length<=100&&
    <MissingItemCheck key={query.trim()} title={query.trim()} api={api} refresh={refresh}/>}
   <button className="btn" onClick={()=>setQuery('')}>{tr('Clear filters')}</button></div>
  :view==='stall'?<EmptySwap title={tr('Your stall is empty')}><p>{tr('List skins and other traders will send you offers.')}</p><button className="btn primary" onClick={()=>setView('items')}>{tr('Choose skins to list')}</button></EmptySwap>:<EmptySwap title={tr('Everything is on the Market')}><button className="btn" onClick={()=>setView('stall')}>{tr('See my stall')}</button></EmptySwap>}
  {chosen.length>0&&<div className="inv-dock" role="region" aria-label={view==='stall'?tr('Selected in your stall'):tr('Bulk listing')}>
   <div><strong>{chosen.length===1?tr('1 selected'):tr('{0} selected',chosen.length)}</strong><small>{value(chosen)}{chosen.length>1000?' · '+tr('1000 at a time'):''}</small></div>
   <button type="button" className="iconbtn" aria-label={tr('Clear selection')} title={tr('Clear selection')} onClick={()=>setSelected([])}>×</button>
   {view==='stall'?<button type="button" className="btn primary" onClick={()=>setUnlisting(true)}>{tr('Remove {0}',Math.min(chosen.length,1000))}</button>:<button type="button" className="btn primary" onClick={()=>setBulk(true)}>{tr('List {0}',Math.min(chosen.length,1000))}</button>}
  </div>}</>}
  {editing&&form&&<LocalModal title={editing.listed?tr('Edit listing'):tr('List a skin')} onClose={close} footer={<><button className="btn" onClick={close} disabled={busy}>{tr('Cancel')}</button><button type="submit" form="mi-listing-form" className="btn primary" disabled={busy}>{busy?tr('Saving…'):editing.listed?tr('Save listing'):tr('List skin')}</button></>}>
   <div className="mi-listing-preview"><div className="mi-preview-visual"><SkinVisual item={editing}/></div><div><h3>{editing.title}</h3><p className="price"><PriceTag item={editing}/></p><AppliedStickers item={editing} expanded/><Availability item={editing}/></div></div>
   <form id="mi-listing-form" onSubmit={e=>void save(e)} className="mi-listing-form">
    <h3>{tr('What would you accept in exchange?')}</h3>
    <div className="mi-wants-options">{[
      ['open',tr('Open to offers'),tr('Any suitable offer')],['category',tr('Any category'),tr('A knife, glove or other category')],
      ['item',tr('Specific skin'),tr('Name the skin you want')],['range',tr('Value range'),tr('Offer estimate within a range')]
     ].map(([kind,label,description])=><label key={kind} className={`mi-wants-choice${form.kind===kind?' selected':''}`}><input type="radio" name="wants-kind" checked={form.kind===kind} onChange={()=>patch({kind:kind as WantKind})}/><span><strong>{label}</strong><small>{description}</small></span></label>)}</div>
    {form.kind==='category'&&<label className="field">{tr('Accepted category')}<select className="select" value={form.category} onChange={e=>patch({category:e.target.value})}>{categories.filter(c=>c.id!=='all').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    {form.kind==='item'&&<label className="field">{tr('Exact skin name')}<input list="mi-catalog-list" className="input full" placeholder={tr('e.g. AK-47 | Vulcan')} value={form.title} maxLength={160} minLength={2} onChange={e=>patch({title:e.target.value})} required/><datalist id="mi-catalog-list">{[...new Set([...catalog,...inventory.map(i=>i.title)])].map(title=><option key={title} value={title}/>)}</datalist></label>}
    {form.kind==='range'&&<><div className="rangefields"><label className="field">{tr('Minimum ({0})',currencySymbol)}<input type="number" min="0" step=".01" className="input" value={form.min} onChange={e=>patch({min:e.target.value})} required/></label><label className="field">{tr('Maximum ({0})',currencySymbol)}<input type="number" min=".01" step=".01" className="input" value={form.max} onChange={e=>patch({max:e.target.value})} required/></label></div><small>{tr('These are estimated item values, not cash payments.')}</small></>}
    <ListingTermsFields form={form} item={editing} patch={patch}/>
    {error&&<div className="mi-feedback red" role="alert">{error}</div>}
   </form>
  </LocalModal>}
 </section>
}

/** S09-A: asking margin and optional minimum, with a live preview. The minimum only warns; it never blocks. */
function ListingTermsFields({form,item,patch}:{form:ListingForm;item:Item;patch:(v:Partial<ListingForm>)=>void}){
 const margin=Number(form.margin),discount=form.discount.trim()===''?null:Number(form.discount);
 const preview={...item,listing_id:'preview',ask_margin_pct:Number.isFinite(margin)?margin:DEFAULT_MARGIN_PCT,max_discount_pct:discount!==null&&Number.isFinite(discount)?discount:null};
 const ask=askingPrice(preview),min=minimumOffer(preview);
 return <fieldset className="listing-terms"><legend>{tr('Price')}</legend>
  <div className="rangefields">
   <label className="field">{tr('Asking margin (%)')}<input type="number" step=".5" min="-90" max="500" className="input" value={form.margin} onChange={e=>patch({margin:e.target.value})} required/></label>
   <label className="field">{tr('Maximum discount (%)')}<input type="number" step=".5" min="0" max="95" className="input" placeholder={tr('No minimum')} value={form.discount} onChange={e=>patch({discount:e.target.value})}/></label>
  </div>
  <small>{ask===null?tr('Asking price appears once this skin has an estimate.'):tr('Asking {0} (estimate {1}{2} %).',money(ask),form.margin.trim()&&margin>=0?'+':'',form.margin||0)} {min!==null?tr('Offers below {0} show a warning to both sides; they are never blocked.',money(min)):tr('No minimum: any offer can be sent.')}</small>
 </fieldset>;
}
