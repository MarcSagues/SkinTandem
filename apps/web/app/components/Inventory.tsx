'use client';
import {tr,trServer,intl} from '../i18n';
import {useMode} from '../mode';
import {compareEstimate} from '../trade-view';

import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {askingPrice,minimumOffer,DEFAULT_MARGIN_PCT} from '../listing-terms';
import {BulkList} from './BulkList';
import type {ListingDefaults} from './Settings';
import {lookupMessage,type LookupResult} from '../inventory-lookup';
import {bulkEligible} from '../bulk-list';
import {EmptySwap} from './Swap';
import {type Item,categories,fuzzyMatches,money,wantsText,SkinVisual,SkinInfo,CardHead,AppliedStickers,LocalModal,Availability,PriceTag,rarityStyle} from './Market';

type Api=<T>(path:string,method?:string,body?:unknown)=>Promise<T>;
type InventoryProps={inventory:Item[];api:Api;refresh:()=>Promise<void>;onOpenSetup?:()=>void;toList?:{current:boolean}};
import {priceNotice,priceCoverage,coverageNotice,type PricingStatus,type PriceNotice} from '../pricing-status';
type SyncStatus={pricing?:PricingStatus|null;available:boolean;detailsProviderAvailable?:boolean;reason:string|null;message:string|null;inventoryVisibility:string;lastAttemptAt:string|null;lastResult:string|null;lastSuccessAt:string|null;itemCount:number|null;nextSyncAt:string|null;inProgress:boolean;fresh:boolean};
type SyncResult={inspectionResult?:'OK'|'UNAVAILABLE'|'RATE_LIMITED'|'COOLDOWN';result:'OK'|'PRIVATE'|'RATE_LIMITED'|'UNAVAILABLE';itemCount:number|null;removedCount:number;notTradableCount:number;notVisibleCount?:number};
const SYNC_TEXT:Record<Exclude<SyncResult['result'],'OK'>,string>={
 PRIVATE:tr('Your Steam inventory is private. In Steam, set Edit Profile › Privacy Settings › Inventory to Public, then sync again.'),
 RATE_LIMITED:tr('Steam is limiting requests right now. Your last synced inventory is kept; try again in a few minutes.'),
 UNAVAILABLE:tr('Steam did not provide a usable inventory. Your last synced inventory is kept; try again later.'),
};
const when=(iso:string|null)=>iso?new Date(iso).toLocaleString(intl,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):tr('never');

/** S10-B: player text + action; technical detail on its own line, labelled for the operator. */
function Notice({n}:{n:PriceNotice}){
 return <><small className={'price-notice '+n.tone}>{n.text}{n.action?' '+n.action:''}</small>{n.operator&&<small className="price-operator">{tr('Operator detail:')}{' '}{n.operator}</small>}</>;
}
/**
 * S10-C: a single inventory action. «Sync with Steam» already reloads the inventory afterwards, so «Refresh inventory»
 * only appears when Steam sync is not usable (demo mode, no Trade URL, status unavailable). Nothing while the status loads.
 */
export function inventoryAction(mode:string,syncAvailable:boolean|null):'sync'|'refresh'|'none'{
 if(mode!=='steam')return 'refresh';
 return syncAvailable===null?'none':syncAvailable?'sync':'refresh';
}

/** Steam inventory sync (0.10): on demand, after the Trade URL, from the Public Steam inventory. */
function SteamSync({api,refresh,onOpenSetup,inventory,onAvailability}:{api:Api;refresh:()=>Promise<void>;onOpenSetup?:()=>void;inventory:Item[];onAvailability?:(available:boolean)=>void}){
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
 async function sync(withDetails=false){setBusy(true);setMsg(null);
  try{const r=await api<SyncResult>(withDetails?'/me/inventory/sync-details':'/me/inventory/sync','POST');
   if(r.result==='OK'){await refresh();setMsg({tone:'green',text:tr('Synced {0} tradable {1} from Steam.{2}{3}{4}{5}',r.itemCount,r.itemCount===1?tr('item'):tr('items'),r.notTradableCount?tr(' {0} not tradable (trade hold or never tradable) left out.',r.notTradableCount):'',r.notVisibleCount?tr(' {0} {1} not visible in the public inventory.',r.notVisibleCount,r.notVisibleCount===1?tr('item was'):tr('items were')):'',r.removedCount?tr(' {0} no longer available.',r.removedCount):'',withDetails?(r.inspectionResult==='OK'?tr(' Phase lookup finished; coverage may be partial.'):tr(' Phase lookup unavailable or limited; existing verified details kept where consistent.')) : '')})}
   else {await refresh();setMsg({tone:'red',text:SYNC_TEXT[r.result]})};
  }catch(e){setMsg({tone:'red',text:e instanceof Error?e.message:tr('Could not sync your inventory.')})}
  finally{setBusy(false);void load()}
 }
 // S06-K: the first visit after adding the Trade URL brings the skins by itself; later it is always the person's choice.
 const first=useRef(false);
 useEffect(()=>{if(s?.available&&!s.lastAttemptAt&&!s.inProgress&&!first.current){first.current=true;void sync()}});
 if(!s)return null;
 if(!s.available)return <div className="safety-notice sync-panel" role="status"><span>{trServer(s.message??'')}</span>{s.reason==='TRADE_URL_REQUIRED'&&onOpenSetup&&<button className="btn sm primary" onClick={onOpenSetup}>{tr('Add Trade URL')}</button>}</div>;
 // S06-I: one line and one button. What needs attention stays in view; the rest waits under "Details".
 const price=priceNotice(s.pricing,when),coverage=coverageNotice(priceCoverage(inventory),Boolean(s.detailsProviderAvailable)),stale=!!s.lastSuccessAt&&!s.fresh;
 return <div className="sync-line" aria-live="polite">
  <div className="sync-now"><span>{tr('Last synced:')}{' '}<strong>{when(s.lastSuccessAt)}</strong>{s.itemCount!=null?tr(' · {0} items',s.itemCount):''}</span><button className={'btn sm'+(stale||!s.lastSuccessAt?' primary':'')} disabled={busy} onClick={()=>void sync()}>{busy?tr('Syncing…'):tr('Sync with Steam')}</button></div>
  {s.inventoryVisibility==='NOT_PUBLIC'&&<p className="sync-warn">{SYNC_TEXT.PRIVATE}</p>}
  {stale&&<p className="sync-warn">{s.lastResult==='REFRESH_REQUIRED'?tr('A trade changed. Sync with Steam before trading again.'):tr('Sync again before trading.')}</p>}
  {price.tone==='warn'&&<p className="sync-warn">{price.text}{price.action?' '+price.action:''}</p>}
  <details><summary>{tr('About prices and sync')}</summary><div>
   <small>{tr('Only tradable items are imported. Float, pattern, stickers and charms appear when Steam supplies them.')}</small>
   {price.tone!=='warn'?<Notice n={price}/>:price.operator&&<small className="price-operator">{tr('Operator detail:')}{' '}{price.operator}</small>}{coverage&&<Notice n={coverage}/>}
   {s.detailsProviderAvailable&&<><small>{tr('Optional phase lookup sends your public SteamID to CS2.SPACE. Only use it if you agree.')}</small><button className="btn outline sm" disabled={busy} onClick={()=>void sync(true)}>{tr('Sync with Steam + phase lookup')}</button></>}
  </div></details>
  {msg&&<div className={`mi-feedback ${msg.tone}`} role={msg.tone==='red'?'alert':'status'}>{msg.text}</div>}
 </div>;
}
type WantKind='open'|'category'|'item'|'range';
type ListingForm={kind:WantKind;category:string;title:string;min:string;max:string;margin:string;discount:string};
const formFor=(item:Item,defaults:ListingDefaults={defaultMarginPct:DEFAULT_MARGIN_PCT,defaultMaxDiscountPct:null}):ListingForm=>({
 kind:(['open','category','item','range'].includes(item.wanted_kind??'')?item.wanted_kind:'open') as WantKind,
 category:item.wanted_category??'knife',title:item.wanted_title??'',
 min:item.wanted_min_minor!=null?(item.wanted_min_minor/100).toFixed(2):Math.round(item.price_minor*.9/100).toString(),
 max:item.wanted_max_minor!=null?(item.wanted_max_minor/100).toFixed(2):Math.round(item.price_minor*1.1/100).toString(),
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
function fieldCents(input:string){const value=Number(input);return input.trim()&&Number.isFinite(value)?Math.round(value*100):NaN}

export default function Inventory({inventory,api,refresh,onOpenSetup,toList}:InventoryProps){
 // S06-N: "List my skins" lands on the ones that are not listed yet.
 useEffect(()=>{if(toList)toList.current=false},[toList]);
 const [syncAvailable,setSyncAvailable]=useState<boolean|null>(null);
 // S10-E: bulk listing — selection mode, selected ids and the confirmation dialog.
 const [selecting,setSelecting]=useState(false),[selected,setSelected]=useState<string[]>([]),[bulk,setBulk]=useState(false);
 const [defaults,setDefaults]=useState<ListingDefaults>({defaultMarginPct:DEFAULT_MARGIN_PCT,defaultMaxDiscountPct:null});
 useEffect(()=>{let live=true;api<ListingDefaults>('/me/settings').then(d=>{if(live)setDefaults(d)}).catch(()=>{});return()=>{live=false}},[api]);
 const mode=useMode();
 const [query,setQuery]=useState(''),[status,setStatus]=useState<'all'|'listed'|'hidden'|'locked'>(()=>toList?.current&&inventory.some(i=>!i.listed)?'hidden':'all'),[order,setOrder]=useState<'value-high'|'value-low'|'name'>('value-high');
 const [editing,setEditing]=useState<Item|null>(null),[form,setForm]=useState<ListingForm|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState(''),[catalog,setCatalog]=useState<string[]>([]);
 const listed=inventory.filter(x=>x.listed),tradable=inventory.filter(x=>x.tradable&&!x.reserved),locked=inventory.filter(x=>!x.tradable||x.reserved);
 const filtered=useMemo(()=>inventory.filter(i=>fuzzyMatches(`${i.title} ${i.category} ${i.wear} ${i.phase??''} ${(i.stickers??[]).concat(i.attachments?.charms.map(c=>c.name)??[]).join(' ')}`,query)&&(status==='all'||(status==='listed'?i.listed:status==='hidden'?!i.listed:!i.tradable||i.reserved))).sort((a,b)=>order==='name'?a.title.localeCompare(b.title):order==='value-low'?compareEstimate(a,b):compareEstimate(a,b,true)),[inventory,query,status,order]);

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
 const estimateStat=(items:Item[],label:string)=>{
  // Subtotal of priced items only (S10-B): unknown prices are never counted as zero.
  const c=priceCoverage(items),partial=c.priced>0&&c.priced<c.total;
  return <div className="stat"><small>{label}{partial?tr(' · Partial'):''}</small><strong>{c.priced?money(c.subtotal):'—'}</strong>{c.priced<c.total&&<small>{c.priced} {' '}{tr('of')}{' '}{c.total} {' '}{tr('priced')}</small>}</div>;
 };
 return <section className="inventory-page">
  <div className="pagehead"><div><h1>{tr('Inventory')}</h1><p>{tr('Choose which skins are available to trade.')}</p></div><div className="actions">{inventoryAction(mode,syncAvailable)==='refresh'&&<button className="btn" onClick={()=>{setBusy(true);setFeedback('');setError('');void refresh().then(()=>setFeedback(tr('Inventory refreshed.'))).catch(err=>setError(err instanceof Error?err.message:tr('Unable to refresh.'))).finally(()=>setBusy(false))}} disabled={busy}>{tr('Refresh inventory')}</button>}</div></div>
  {mode==='steam'&&<SteamSync api={api} refresh={refresh} onOpenSetup={onOpenSetup} inventory={inventory} onAvailability={setSyncAvailable}/>}
  {!inventory.length?<EmptySwap title={tr('Your skins will be here')}><p>{mode==='steam'&&syncAvailable===false?tr('Add your Steam Trade URL first. Then your tradable skins come from Steam by themselves.'):tr('Only tradable CS2 items from your public Steam inventory are shown. Items in trade hold appear when Steam releases them.')}</p></EmptySwap>:<><div className="invstats">
   {estimateStat(inventory,tr('Inventory estimate'))}
   {estimateStat(listed,tr('Listed estimate'))}
   <div className="stat"><small>{tr('Tradable skins')}</small><strong>{tradable.length}</strong></div>
   <div className="stat"><small>{tr('Locked / reserved')}</small><strong>{locked.length}</strong></div>
  </div>
  {feedback&&<div className="mi-feedback green" role="status">{feedback}</div>}{error&&!editing&&<div className="mi-feedback red" role="alert">{error}</div>}
  <div className="toolbar inventory-toolbar">
   <label className="search"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input aria-label={tr('Search my inventory')} type="search" placeholder={tr('Search skins or stickers')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="segment" aria-label={tr('Inventory visibility')}>{[
    ['all',tr('All'),inventory.length],['listed',tr('Listed'),listed.length],['hidden',tr('Hidden'),inventory.length-listed.length],['locked',tr('Locked'),locked.length]
   ].map(([value,label,count])=><button key={value} aria-pressed={status===value} className={status===value?'active':''} onClick={()=>setStatus(value as typeof status)}>{label} <small>{count}</small></button>)}</div>
   <select className="select sort" aria-label={tr('Sort inventory')} value={order} onChange={e=>setOrder(e.target.value as typeof order)}><option value="value-high">{tr('Highest value')}</option><option value="value-low">{tr('Lowest value')}</option><option value="name">{tr('Name')}</option></select>
  </div>
  <div className="resultbar"><span><span className="count">{filtered.length}</span> {filtered.length===1?tr('skin'):tr('skins')}</span><button type="button" className={'btn sm'+(selecting?' primary':'')} aria-pressed={selecting} onClick={()=>{setSelecting(v=>!v);setSelected([])}}>{selecting?tr('Done selecting'):tr('Select to list')}</button></div>
  {selecting&&(()=>{const eligible=bulkEligible(filtered),chosen=inventory.filter(x=>selected.includes(x.id));return <div className="bulk-bar" role="region" aria-label={tr('Bulk listing')}>
   <span><strong>{chosen.length}</strong> {' '}{tr('selected ·')}{' '}{eligible.length} {' '}{tr('can be listed')}</span>
   <button type="button" className="btn sm" onClick={()=>setSelected(eligible.map(x=>x.id))} disabled={!eligible.length}>{tr('Select all')}</button>
   <button type="button" className="btn sm" onClick={()=>setSelected([])} disabled={!chosen.length}>{tr('Clear')}</button>
   <button type="button" className="btn sm primary" onClick={()=>setBulk(true)} disabled={!chosen.length}>{tr('List')}{' '}{chosen.length}</button>
  </div>})()}
  {bulk&&<BulkList defaults={defaults} items={inventory.filter(x=>selected.includes(x.id))} api={api} onClose={()=>setBulk(false)} onDone={async message=>{setBulk(false);setSelecting(false);setSelected([]);await refresh();setFeedback(message)}}/>}
  {filtered.length?<div className="invgrid">{filtered.map(item=><article key={item.id} style={rarityStyle(item)} className={'item invitem'+(selected.includes(item.id)?' bulk-selected':'')}>
   {selecting&&bulkEligible([item]).length>0&&<label className="bulk-check"><input type="checkbox" checked={selected.includes(item.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))} aria-label={tr('Select ')+item.title}/></label>}
   <CardHead item={item}/>
   <SkinVisual item={item}/>
   <SkinInfo item={item}/>{/* S10-H: what a listing asks for is in Edit and in the tooltip of the Listed badge. */}
   <div className="itemfoot mi-inv-card-actions">
    <span className={`listing-state${item.reserved?' reserved':item.listed?' listed':''}`} title={item.listed&&!item.reserved?tr('Wants: ')+wantsText(item):undefined}>{item.reserved?tr('Reserved in agreement'):item.listed?tr('Listed'):tr('Hidden')}</span>
    {item.listed?<div className="mi-listing-actions"><button className="btn sm" disabled={busy||!item.tradable||!!item.reserved} onClick={()=>open(item)} aria-label={tr('Edit listing for {0}',item.title)}>{tr('Edit')}</button><button className="btn sm" disabled={busy||!item.listing_id} onClick={()=>void hide(item)} aria-label={tr('Hide {0}',item.title)}>{tr('Hide')}</button></div>:<button className="offer" disabled={busy||!item.tradable||!!item.reserved} onClick={()=>open(item)}>{item.reserved?tr('Reserved'):item.sync_required?tr('Sync required'):item.tradable?tr('List skin'):tr('Trade locked')}</button>}
   </div>
  </article>)}</div>:<div className="empty"><h3>{tr('No skins found')}</h3>
   {mode==='steam'&&status==='all'&&query.trim().length>=3&&query.trim().length<=100&&
    <MissingItemCheck key={query.trim()} title={query.trim()} api={api} refresh={refresh}/>}
   <button className="btn" onClick={()=>{setQuery('');setStatus('all')}}>{tr('Clear filters')}</button></div>}</>}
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
    {form.kind==='range'&&<><div className="rangefields"><label className="field">{tr('Minimum (€)')}<input type="number" min="0" step=".01" className="input" value={form.min} onChange={e=>patch({min:e.target.value})} required/></label><label className="field">{tr('Maximum (€)')}<input type="number" min=".01" step=".01" className="input" value={form.max} onChange={e=>patch({max:e.target.value})} required/></label></div><small>{tr('These are estimated item values, not cash payments.')}</small></>}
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
