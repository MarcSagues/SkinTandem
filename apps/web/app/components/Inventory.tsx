'use client';
import {tr,trServer,intl} from '../i18n';
import Info from './Info';
import {useMode} from '../mode';
import {compareEstimate} from '../trade-view';

import {Fragment,memo,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {DEFAULT_MARGIN_PCT} from '../listing-terms';
import {BulkList} from './BulkList';
import EditListing from './EditListing';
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
import {syncWait} from '../sync-wait';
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
const clock=(s:number)=>s<100?s+' s':Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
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
 // S26-AP (Marc): the wait is counted inside the button, not in an error after pressing it.
 const [now,setNow]=useState(()=>Date.now()),[told,setTold]=useState(0),wait=Math.max(syncWait(s,now),Math.ceil((told-now)/1000),0),waiting=wait>0;
 useEffect(()=>{setNow(Date.now())},[s]);
 useEffect(()=>{if(!waiting)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[waiting]);
 async function sync(){setBusy(true);setMsg(null);
  try{const r=await api<SyncResult>('/me/inventory/sync','POST');await refresh();if(r.result!=='OK')setMsg({tone:'red',text:SYNC_TEXT[r.result]})}
  catch(e){
   const text=e instanceof Error?e.message:tr('Could not sync your inventory.'),seconds=Number(/\d+/.exec(text)?.[0]);
   if(seconds&&text===tr('You can sync your inventory again in {0} seconds.',seconds)){setNow(Date.now());setTold(Date.now()+seconds*1000)}else setMsg({tone:'red',text});
  }
  finally{await load();setBusy(false)}
 }
 // S06-K: the first visit after adding the Trade URL brings the skins by itself; later it is always the person's choice.
 const first=useRef(false);
 useEffect(()=>{if(s?.available&&!s.lastAttemptAt&&!s.inProgress&&!first.current){first.current=true;void sync()}});
 if(!s)return null;
 if(!s.available)return <div className="safety-notice sync-panel" role="status"><span>{trServer(s.message??'')}</span>{s.reason==='TRADE_URL_REQUIRED'&&onOpenSetup&&<button className="btn sm primary" onClick={onOpenSetup}>{tr('Add Trade URL')}</button>}</div>;
 // S25-A (Marc): no explanations here. The date is in the button's tooltip; text only when the person has to do something.
 return <><button className="btn outline sm sync-btn" disabled={busy||waiting} title={tr('Last synced:')+' '+when(s.lastSuccessAt)} onClick={()=>void sync()}><svg className={'icon'+(busy?' spin':'')} aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/></svg><span>{busy?tr('Syncing…'):waiting?tr('Sync in {0}',clock(wait)):tr('Sync with Steam')}</span></button>
  {(s.inventoryVisibility==='NOT_PUBLIC'||msg?.tone==='red')&&<p className="sync-warn" role="alert">{msg?.tone==='red'?msg.text:SYNC_TEXT.PRIVATE}</p>}</>;
}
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

/** S25-C: drawn again only when this skin or its tick changes, not when any of the other 999 does. */
const InventoryCard=memo(function InventoryCard({item,on,can,busy,margin,toggle,open,hide}:{item:Item;/** What a new listing adds to the estimate. */margin:number;on:boolean;can:boolean;busy:boolean;toggle:(id:string,on:boolean)=>void;open:(item:Item)=>void;hide:(item:Item)=>void}){
 const ready=!item.listed&&!item.reserved&&item.tradable&&!item.sync_required,priced=item.price_known!==false&&item.price_minor>0;
 return <article style={rarityStyle(item)} className={'item invitem'+(can?' can-tick':'')+(on?' bulk-selected':'')+(item.listed||ready||item.reserved?'':' locked')}>
   {/* S26-AO (Marc): no box to tick. The card itself is the switch; its own buttons stay on top. */}
   {can&&<label className="bulk-check"><input type="checkbox" checked={on} onChange={e=>toggle(item.id,e.target.checked)} aria-label={tr('Select ')+item.title}/>{on&&<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></i>}</label>}
   <CardHead item={item}/>
   <SkinVisual item={item}/>
   <SkinInfo item={item}/>{/* S10-H: what a listing asks for is in Edit. */}
   <div className={'itemfoot mi-inv-card-actions'+(ready||item.listed&&!item.reserved?' inv-cut':'')}>
    {item.reserved?<span className="listing-state reserved">{tr('Reserved in agreement')}</span>:item.listed?<div className="mi-listing-actions"><button type="button" className="cut-off" disabled={busy||!item.listing_id} onClick={()=>hide(item)} aria-label={tr('Hide {0}',item.title)}>{tr('Remove')}</button><button type="button" className="offer" disabled={busy||!item.tradable} onClick={()=>open(item)} aria-label={tr('Edit listing for {0}',item.title)}>{tr('Edit')}</button></div>:ready?<><span className="inv-for">{priced&&<><small>{tr('It would ask')}</small><b>{money(Math.round(item.price_minor*(1+margin/100)))}</b></>}</span><button className="offer" disabled={busy} aria-label={tr('List skin')+': '+item.title} onClick={()=>open(item)}>{tr('List')}</button></>:null}
   </div>
  </article>;
});
const savedView=()=>{try{return sessionStorage.getItem('skintandem.inventory')}catch{return null}};
export default function Inventory({inventory,api,refresh,onOpenSetup,toList}:InventoryProps){
 // S06-N: "List my skins" lands on the ones that are not listed yet.
 useEffect(()=>{if(toList)toList.current=false},[toList]);
 const [syncAvailable,setSyncAvailable]=useState<boolean|null>(null);
 // S10-E/S25-A: tick cards, then list them (items) or take them off the Market (stall).
 const [selected,setSelected]=useState<string[]>([]),[bulk,setBulk]=useState(false),[bulkEdit,setBulkEdit]=useState(false),[unlisting,setUnlisting]=useState(false);
 const [defaults,setDefaults]=useState<ListingDefaults>({defaultMarginPct:DEFAULT_MARGIN_PCT,defaultMaxDiscountPct:null});
 useEffect(()=>{let live=true;api<ListingDefaults>('/me/settings').then(d=>{if(live)setDefaults(d)}).catch(()=>{});return()=>{live=false}},[api]);
 const mode=useMode();
 const [query,setQuery]=useState(''),[view,setViewState]=useState<'items'|'stall'>(()=>!toList?.current&&typeof sessionStorage!=='undefined'&&savedView()==='stall'?'stall':'items'),[order,setOrder]=useState<'value-high'|'value-low'|'name'>('value-high');
 const [editing,setEditing]=useState<Item|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
 // S25-A (Marc, like CSFloat): what is on the Market is only in the stall, never in both places.
 const stall=useMemo(()=>inventory.filter(x=>x.listed),[inventory]),items=useMemo(()=>inventory.filter(x=>!x.listed),[inventory]),shown=view==='stall'?stall:items;
 const filtered=useMemo(()=>shown.filter(i=>fuzzyMatches(`${i.title} ${i.category} ${i.wear} ${i.phase??''} ${(i.stickers??[]).concat(i.attachments?.charms.map(c=>c.name)??[]).join(' ')}`,query)).sort((a,b)=>order==='name'?a.title.localeCompare(b.title):order==='value-low'?compareEstimate(a,b):compareEstimate(a,b,true)),[shown,query,order]);
 // S26-AF: what cannot be listed yet goes last, apart.
 const lockedOnes=useMemo(()=>view==='items'?filtered.filter(x=>!x.tradable||x.sync_required||x.reserved):[],[filtered,view]),ordered=useMemo(()=>{const last=new Set(lockedOnes.map(x=>x.id));return last.size?[...filtered.filter(x=>!last.has(x.id)),...lockedOnes]:filtered},[filtered,lockedOnes]),firstLocked=lockedOnes[0]?.id;
 const setView=(v:'items'|'stall')=>{setViewState(v);setSelected([]);setFeedback('');try{sessionStorage.setItem('skintandem.inventory',v)}catch{/* private mode */}};
 const selectable=useMemo(()=>view==='stall'?filtered.filter(x=>!x.reserved):bulkEligible(filtered),[filtered,view]),chosen=useMemo(()=>{const ids=new Set(selected);return shown.filter(x=>ids.has(x.id))},[shown,selected]),value=(list:Item[])=>money(priceCoverage(list).subtotal);
 async function unlist(){setBusy(true);setError('');
  try{const r=await api<{closed:string[]}>('/listings/bulk-close','POST',{assetIds:chosen.slice(0,1000).map(x=>x.id)});await refresh();setSelected([]);setUnlisting(false);setFeedback(r.closed.length===1?tr('1 skin is off the Market.'):tr('{0} skins are off the Market.',r.closed.length))}
  catch(e){setUnlisting(false);setError(e instanceof Error?e.message:tr('Could not hide your listing.'))}finally{setBusy(false)}}

 function open(item:Item){setError('');setFeedback('');setEditing(item)}
 async function hide(item:Item){
  if(!item.listing_id||busy)return;setError('');setFeedback('');setBusy(true);
  try{await api('/listings/'+encodeURIComponent(item.listing_id),'DELETE');await refresh();setFeedback(tr('Skin hidden from the Market.'))}catch(err){setError(err instanceof Error?err.message:tr('Could not hide your listing.'))}finally{setBusy(false)}
 }
 const act=useRef({open,hide});act.current={open,hide};
 const onOpen=useCallback((item:Item)=>act.current.open(item),[]),onHide=useCallback((item:Item)=>void act.current.hide(item),[]),toggle=useCallback((id:string,on:boolean)=>setSelected(ids=>on?[...ids,id]:ids.filter(x=>x!==id)),[]);
 const ticked=useMemo(()=>new Set(selected),[selected]),pickable=useMemo(()=>new Set(selectable.map(x=>x.id)),[selectable]);
 const more=useMore(filtered.length,40,view+'|'+order+'|'+query);
 return <section className="inventory-page">
  <h1 className="sr-only">{tr('Inventory')}</h1><div className="pagebar inv-head">{inventory.length>0&&<div className={'inv-views '+view} role="tablist" aria-label={tr('Inventory visibility')}>{([['items',tr('My skins'),items],['stall',tr('My stall'),stall]] as const).map(([id,label,list])=><button key={id} type="button" role="tab" aria-selected={view===id} className={view===id?'active':''} onClick={()=>setView(id)}><strong>{label} <span>{list.length}</span></strong><small>{value(list)}</small></button>)}</div>}<div className="actions">{mode==='steam'&&<SteamSync api={api} refresh={refresh} onOpenSetup={onOpenSetup} onAvailability={setSyncAvailable}/>}{inventoryAction(mode,syncAvailable)==='refresh'&&<button className="btn" onClick={()=>{setBusy(true);setFeedback('');setError('');void refresh().then(()=>setFeedback(tr('Inventory refreshed.'))).catch(err=>setError(err instanceof Error?err.message:tr('Unable to refresh.'))).finally(()=>setBusy(false))}} disabled={busy}>{tr('Refresh inventory')}</button>}</div></div>
  {!inventory.length?<EmptySwap title={tr('Your skins will be here')}><p>{mode==='steam'&&syncAvailable===false?tr('Add your Steam Trade URL first. Then your tradable skins come from Steam by themselves.'):tr('Only tradable CS2 items from your public Steam inventory are shown. Items in trade hold appear when Steam releases them.')}</p></EmptySwap>:<>
  {feedback&&<div className="mi-feedback green" role="status">{feedback}</div>}{error&&!editing&&<div className="mi-feedback red" role="alert">{error}</div>}
  <div className="toolbar inventory-toolbar">
   <label className="search"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input aria-label={tr('Search my inventory')} type="search" placeholder={tr('Search skins or stickers')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <select className="select sort" aria-label={tr('Sort inventory')} value={order} onChange={e=>setOrder(e.target.value as typeof order)}><option value="value-high">{tr('Highest value')}</option><option value="value-low">{tr('Lowest value')}</option><option value="name">{tr('Name')}</option></select>
   <button type="button" className="btn outline inv-all" disabled={!selectable.length} onClick={()=>setSelected(chosen.length>=selectable.length?[]:selectable.map(x=>x.id))}>{chosen.length&&chosen.length>=selectable.length?tr('Clear selection'):tr('Select all ({0})',selectable.length)}</button>
  </div>
  {bulk&&<BulkList defaults={defaults} items={chosen.slice(0,1000)} api={api} onClose={()=>setBulk(false)} onDone={async message=>{setBulk(false);setSelected([]);await refresh();setFeedback(message)}}/>}
  {bulkEdit&&<BulkList edit defaults={defaults} items={chosen.slice(0,1000)} api={api} onClose={()=>setBulkEdit(false)} onDone={async message=>{await refresh();setBulkEdit(false);setSelected([]);setFeedback(message)}}/>}
  {unlisting&&<LocalModal title={chosen.length===1?tr('Take 1 skin off the Market?'):tr('Take {0} skins off the Market?',chosen.length)} onClose={()=>{if(!busy)setUnlisting(false)}} footer={<><button className="btn" onClick={()=>setUnlisting(false)} disabled={busy}>{tr('Cancel')}</button><button className="btn primary" onClick={()=>void unlist()} disabled={busy}>{busy?tr('Saving…'):tr('Take off the Market')}</button></>}><div className="inv-confirm"><Pics items={chosen.slice(0,5)} size="md"/><p>{tr('They go back to My skins. Offers you already received stay open.')}</p></div></LocalModal>}
  {filtered.length?<div className={'invgrid'+(chosen.length?' selecting':'')}>{ordered.slice(0,more.shown).map(item=><Fragment key={item.id}>{item.id===firstLocked&&<h2 className="inv-part">{tr('Not available yet')} <span>{lockedOnes.length}</span><Info about={tr('Not available yet')}>{tr('Locked by Steam, in an agreement or still to sync.')}</Info></h2>}<InventoryCard item={item} margin={defaults.defaultMarginPct} on={ticked.has(item.id)} can={pickable.has(item.id)} busy={busy} toggle={toggle} open={onOpen} hide={onHide}/></Fragment>)}{more.shown<filtered.length&&<div ref={more.ref} className="more-mark" aria-hidden="true"/>}</div>:query.trim()?<div className="empty"><h3>{tr('No skins found')}</h3>
   {mode==='steam'&&view==='items'&&query.trim().length>=3&&query.trim().length<=100&&
    <MissingItemCheck key={query.trim()} title={query.trim()} api={api} refresh={refresh}/>}
   <button className="btn" onClick={()=>setQuery('')}>{tr('Clear filters')}</button></div>
  :view==='stall'?<EmptySwap title={tr('Your stall is empty')}><p>{tr('List skins and other traders will send you offers.')}</p><button className="btn primary" onClick={()=>setView('items')}>{tr('Choose skins to list')}</button></EmptySwap>:<EmptySwap title={tr('Everything is on the Market')}><button className="btn" onClick={()=>setView('stall')}>{tr('See my stall')}</button></EmptySwap>}
  {chosen.length>0&&<div className="inv-dock" role="region" aria-label={view==='stall'?tr('Selected in your stall'):tr('Bulk listing')}>
   <button type="button" className="iconbtn dock-x" aria-label={tr('Clear selection')} title={tr('Clear selection')} onClick={()=>setSelected([])}><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg></button>
   <div><strong>{chosen.length===1?tr('1 selected'):tr('{0} selected',chosen.length)}</strong><small>{value(chosen)}{chosen.length>1000?' · '+tr('1000 at a time'):''}</small></div>
   {view==='stall'?<><button type="button" className="btn" aria-label={tr('Remove {0}',Math.min(chosen.length,1000))} onClick={()=>setUnlisting(true)}>{chosen.length>1000?tr('Remove {0}',1000):tr('Remove')}</button><button type="button" className="btn primary" aria-label={tr('Edit {0}',Math.min(chosen.length,1000))} onClick={()=>setBulkEdit(true)}>{chosen.length>1000?tr('Edit {0}',1000):tr('Edit')}</button></>:<button type="button" className="btn primary" aria-label={tr('List {0}',Math.min(chosen.length,1000))} onClick={()=>setBulk(true)}>{chosen.length>1000?tr('List {0}',1000):tr('List')}</button>}
  </div>}</>}
  {editing&&<EditListing key={editing.id} item={editing} api={api} defaults={defaults} onClose={()=>setEditing(null)} onSaved={async message=>{await refresh();setFeedback(message);setEditing(null)}}/>}
 </section>
}
