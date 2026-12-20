'use client';
import {useCallback,useEffect,useMemo,useState,type FormEvent} from 'react';
import {sum,hasEstimate,estimateText,compareEstimate} from '../trade-view';
import {estimateTooltip} from '../api-types';
import './looking-for.css';

import {itemDetailText,type ItemDetails} from "../api-types";
export type LFItem=ItemDetails & {id:string;owner_id:string;title:string;category:string;wear:string;phase:string|null;price_minor:number;tradable:boolean;listed:boolean;reserved?:boolean;float?:number|string|null;price_known?:boolean;catalog_key?:string;source?:string;sampled_at?:string;price_source?:string|null;price_observed_at?:string|null};
type CatalogItem={catalog_key:string;title:string;category:string;phases?:string[];wears?:string[]};
type Target={kind:'any'}|{kind:'category';category:'knife'|'glove'}|{kind:'skin';title:string};
type Wear='FN'|'MW'|'FT'|'WW'|'BS';
type Request={id:string;owner_id:string;target_kind:'any'|'category'|'skin';target_category:string|null;target_title:string|null;wear:Wear|null;phase:string|null;max_float:number|string;tolerance:number;active:boolean;offered_asset_ids:string[]};
type CommunityRequest=Omit<Request,'offered_asset_ids'>&{owner_name:string;offeredAssets:LFItem[];canFulfill:boolean;fulfillAssetIds:string[];offerUnavailable?:boolean};
type Match=LFItem&{listing_id:string;owner_name:string;wanted_kind:string;wanted_category:string|null;wanted_title:string|null;wanted_min_minor:number|null;wanted_max_minor:number|null;deltaMinor:number;deltaPercentage:number;twoWayMatch:boolean};
type Matches={offeredValueMinor:number;matches:Match[];nearMatches:Match[];offerUnavailable?:boolean;valuationUnavailable?:boolean};
type API=<T>(path:string,method?:string,body?:unknown)=>Promise<T>;
type DraftPrefill={recipientId:string;recipientName:string;offeredAssetIds:string[];requestedAssetIds:string[]};
export type LookingForProps={actor:string;inventory:LFItem[];market:LFItem[];api:API;initialNewRequest?:boolean;onMakeOffer:(prefill:DraftPrefill)=>void;onRefresh?:()=>void|Promise<void>};
const currency=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}),money=(n:number)=>currency.format(n/100);
const count=(n:number,s:string,p=s+'s')=>n+' '+(n===1?s:p);
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const closeWord=(a:string,b:string)=>{
 if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<4)return false;
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}
 return row[b.length]<=1;
};
const fuzzy=(q:string,t:string)=>{const a=norm(q),b=norm(t);return !a||b.includes(a)||a.split(' ').every(w=>b.split(' ').some(x=>x.startsWith(w)||closeWord(w,x)))};
const targetName=(r:{target_kind:string;target_category:string|null;target_title:string|null})=>r.target_kind==='any'?'Any skin':r.target_kind==='category'?'Any '+r.target_category:r.target_title||'Specific skin';
const targetOf=(r:Request):Target=>r.target_kind==='any'?{kind:'any'}:r.target_kind==='category'?{kind:'category',category:r.target_category==='glove'?'glove':'knife'}:{kind:'skin',title:r.target_title||''};
const broadTargets:{target:Target;label:string}[]=[{target:{kind:'any'},label:'Any'},{target:{kind:'category',category:'knife'},label:'Any knife'},{target:{kind:'category',category:'glove'},label:'Any glove'}];
const wearLabels:Record<Wear,string>={FN:'Factory New',MW:'Minimal Wear',FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
const maxByWear:Record<Wear,number>={FN:.07,MW:.15,FT:.38,WW:.45,BS:1};
const minByWear:Record<Wear,number>={FN:0,MW:.07,FT:.15,WW:.38,BS:.45};
const wearOf=(n:number):Wear=>n<.07?'FN':n<.15?'MW':n<.38?'FT':n<.45?'WW':'BS';
const phaseOptions=(title:string)=>!title.toLowerCase().includes('doppler')?[]:['Phase 1','Phase 2','Phase 3','Phase 4',...(title.toLowerCase().includes('gamma doppler')?['Emerald']:['Ruby','Sapphire','Black Pearl'])];
const available=(x:LFItem)=>x.tradable&&!x.reserved;
function Thumb({title,category,small=false}:{title:string;category?:string;small?:boolean}){
 const names:[string,string][]=[['tiger tooth','tigertooth'],['butterfly knife | doppler','butterfly'],['m9 bayonet | doppler','m9'],['karambit | doppler','karambit'],['vice','vice'],['vulcan','vulcan'],['redline','redline'],['fire serpent','fireserpent'],['kill confirmed','killconfirmed'],['glock-18 | fade','fade'],['gungnir','gungnir'],['printstream','printstream'],['neo-noir','neonoir'],['asiimov','asiimov'],['blaze','blaze']];
 const img=names.find(([name])=>title.toLowerCase().includes(name))?.[1];
 return <div className={'lf-thumb'+(small?' lf-thumb-small':'')}>{img?<img alt="" src={'/assets/'+img+'.png'}/>:<span aria-hidden="true">{category==='knife'?'KNIFE':category==='glove'?'GLOVE':'ANY'}</span>}</div>;
}
const wantsText=(x:Match)=>x.wanted_kind==='open'?'Open to offers':x.wanted_kind==='category'?'Any '+x.wanted_category:x.wanted_kind==='item'?x.wanted_title||'Specific skin':money(x.wanted_min_minor||0)+'–'+money(x.wanted_max_minor||0);
const priceHint=(x:LFItem)=>estimateTooltip(x);
const balanceText=(delta:number,pct?:number)=>(delta===0?'Even trade':(delta>0?'In your favor +':'In their favor ')+money(Math.abs(delta)))+(typeof pct==='number'&&Number.isFinite(pct)?' ('+(pct>0?'+':'')+pct.toFixed(1)+'%)':'');
const requestMeta=(r:Pick<Request,'wear'|'phase'|'tolerance'|'max_float'>)=>[r.wear?wearLabels[r.wear]:'Any condition',r.phase,Number(r.max_float)<1?'Float ≤ '+Number(r.max_float).toFixed(6):null,'±'+r.tolerance+'%'].filter(Boolean).join(' · ');
type FormState={id?:string;target:Target;wear:Wear|null;maxFloat:string;phase:string|null;tolerance:number;offeredAssetIds:string[]};
const freshForm=():FormState=>({target:{kind:'any'},wear:null,maxFloat:'1',phase:null,tolerance:10,offeredAssetIds:[]});
function RequestForm({initial,inventory,catalog,onClose,onSave,busy}:{initial:FormState;inventory:LFItem[];catalog:CatalogItem[];onClose:()=>void;onSave:(form:FormState)=>Promise<void>;busy:boolean}){
 const [form,setForm]=useState(initial),[query,setQuery]=useState(initial.target.kind==='skin'?initial.target.title:''),[suggestions,setSuggestions]=useState(false),[confirmed,setConfirmed]=useState(true),[inventoryQuery,setInventoryQuery]=useState(''),[sort,setSort]=useState<'name'|'price'>('name'),[validation,setValidation]=useState('');
 const selectedIds=form.offeredAssetIds.filter(id=>inventory.some(x=>x.id===id&&available(x)));
 const total=sum(inventory.filter(x=>selectedIds.includes(x.id)));
 const phases=confirmed&&form.target.kind==='skin'?phaseOptions(form.target.title):[];
 const options=catalog.filter(x=>fuzzy(query,x.title)).slice(0,8);
 const items=inventory.filter(x=>fuzzy(inventoryQuery,x.title)).sort((a,b)=>sort==='name'?a.title.localeCompare(b.title):compareEstimate(a,b,true));
 function select(target:Target){setForm(f=>({...f,target,phase:null}));setQuery(target.kind==='skin'?target.title:'');setConfirmed(true);setSuggestions(false);setValidation('')}
 async function submit(e:FormEvent){
  e.preventDefault();setValidation('');
  if(!confirmed){setValidation('Choose a skin from the catalog suggestions.');return}
  if(!selectedIds.length){setValidation('Choose at least one available skin to offer.');return}
  const float=Number(form.maxFloat);
  if(!form.maxFloat.trim()||!Number.isFinite(float)||float<0||float>1){setValidation('Maximum float must be between 0 and 1.');return}
  if(form.wear&&(float<minByWear[form.wear]||float>maxByWear[form.wear])){setValidation('Condition and maximum float must agree.');return}
  try{await onSave({...form,offeredAssetIds:selectedIds,phase:phases.includes(form.phase||'')?form.phase:null})}catch(e){setValidation(e instanceof Error?e.message:'Could not save request')}
 }
 return <section className="lf-panel lf-composer" aria-label={form.id?'Edit request':'New request'}>
  <div className="lf-panel-head"><h2>{form.id?'Edit request':'New request'}</h2><button className="lf-icon-button" aria-label="Close form" type="button" onClick={onClose}>×</button></div>
  <form className="lf-form" onSubmit={submit}>
   <div className="lf-field">
    <label htmlFor="lf-skin-search">Skin I want</label>
    <div><input id="lf-skin-search" autoComplete="off" type="search" placeholder="Search skin name…" value={query} onFocus={()=>setSuggestions(true)} onKeyDown={e=>{if(e.key==='Escape')setSuggestions(false)}} onChange={e=>{setQuery(e.target.value);setConfirmed(false);setSuggestions(true)}} aria-label="Search skin catalog"/>
     {suggestions&&<div className="lf-autocomplete" aria-label="Skin suggestions">{options.length?options.map(x=><button type="button" className="lf-suggestion" key={x.catalog_key} onClick={()=>select({kind:'skin',title:x.title})}><Thumb title={x.title} category={x.category} small/><span>{x.title}</span></button>):<div className="lf-empty-small">No skins found in the demo catalog.</div>}<button type="button" className="lf-autocomplete-close" onClick={()=>setSuggestions(false)}>Close suggestions</button></div>}
    </div>
    <div className="lf-broad-options" aria-label="Flexible request targets">{broadTargets.map(x=>{const active=confirmed&&JSON.stringify(x.target)===JSON.stringify(form.target);return <button type="button" key={x.label} className={'lf-chip'+(active?' lf-selected':'')} aria-pressed={active} onClick={()=>select(x.target)}>{x.label}</button>})}</div>
    {confirmed&&form.target.kind==='skin'&&<small>Selected: {form.target.title}</small>}
   </div>
   <div className="lf-form-grid">
    <label className="lf-field">Condition<select value={form.wear||''} onChange={e=>{const wear=e.target.value as Wear|'';setForm(f=>({...f,wear:wear||null,maxFloat:wear?String(maxByWear[wear]):'1'}))}}><option value="">Any condition</option>{Object.entries(wearLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    <label className="lf-field">Maximum float<input type="number" step="any" min={0} max={1} value={form.maxFloat} onChange={e=>{const value=e.target.value,n=Number(value);setForm(f=>({...f,maxFloat:value,wear:value!==''&&n>=0&&n<=1?(n===1?null:wearOf(n)):f.wear}))}}/></label>
    {phases.length>0&&<label className="lf-field">Phase<select value={form.phase||''} onChange={e=>setForm(f=>({...f,phase:e.target.value||null}))}><option value="">Any phase</option>{phases.map(p=><option key={p}>{p}</option>)}</select></label>}
    <label className="lf-field">Value tolerance (%)<input type="number" min={0} max={100} step={1} required value={form.tolerance} onChange={e=>setForm(f=>({...f,tolerance:Number(e.target.value)}))}/></label>
   </div>
   <div><h3>Items I can offer</h3><div className="lf-picker-tools"><input aria-label="Search offered items" placeholder="Search your inventory" type="search" value={inventoryQuery} onChange={e=>setInventoryQuery(e.target.value)}/><select aria-label="Sort offered items" value={sort} onChange={e=>setSort(e.target.value as 'name'|'price')}><option value="name">Name</option><option value="price">Highest value</option></select></div>
    <div className="lf-picker">{items.length?items.map(x=>{const checked=selectedIds.includes(x.id),canSelect=available(x);return <label key={x.id} className={'lf-item-option'+(!canSelect?' lf-locked':'')}><input type="checkbox" checked={checked} disabled={!canSelect||(!checked&&selectedIds.length>=20)} onChange={()=>setForm(f=>({...f,offeredAssetIds:checked?f.offeredAssetIds.filter(id=>id!==x.id):[...selectedIds,x.id]}))}/><Thumb title={x.title} category={x.category} small/><span className="lf-detail"><strong>{x.title}</strong><small>{itemDetailText(x)}</small>{!canSelect&&<small>{x.reserved?'Reserved in agreement':'Trade locked'}</small>}</span><strong title={priceHint(x)}>{estimateText(hasEstimate(x)?x.price_minor:null)}</strong></label>}):<div className="lf-empty-small">No skins in your inventory match this search.</div>}</div>
   </div>
   <div className="lf-estimate" aria-live="polite"><strong>{selectedIds.length?(total===null?'Price estimates unavailable':money(total)+' offered'):'Choose items to offer'}</strong><small>{selectedIds.length&&total===null?'Value matching requires prices for every offered skin.':selectedIds.length&&total!==null?'Matches listings worth '+money(Math.round(total*(1-form.tolerance/100)))+'–'+money(Math.round(total*(1+form.tolerance/100))):'Select your skins to see the estimated value range.'}</small></div>
   {validation&&<p role="alert" className="lf-error">{validation}</p>}
   <div className="lf-form-actions"><button type="button" className="lf-btn" onClick={onClose}>Cancel</button><button type="submit" className="lf-btn lf-primary" disabled={busy||!selectedIds.length||!confirmed}>{busy?'Saving…':'Save request'}</button></div>
  </form>
 </section>;
}
export default function LookingFor({actor,inventory,market,api,onMakeOffer,onRefresh,initialNewRequest=false}:LookingForProps){
 const [view,setView]=useState<'own'|'community'>('own'),[requests,setRequests]=useState<Request[]>([]),[community,setCommunity]=useState<CommunityRequest[]>([]),[catalogRows,setCatalogRows]=useState<CatalogItem[]>([]),[selectedId,setSelectedId]=useState<string|null>(null),[matches,setMatches]=useState<Matches|null>(null),[matchLoading,setMatchLoading]=useState(false),[form,setForm]=useState<FormState|null>(initialNewRequest?freshForm():null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dismissed,setDismissed]=useState<Record<string,string[]>>({}),[reload,setReload]=useState(0),[formVersion,setFormVersion]=useState(0);
 const activeRequest=requests.find(x=>x.id===selectedId)||requests[0],activeId=activeRequest?.id;
 const catalog=useMemo(()=>{const items=new Map<string,CatalogItem>();for(const x of [...inventory,...market])items.set(norm(x.title),{catalog_key:x.catalog_key||norm(x.title),title:x.title,category:x.category});for(const x of catalogRows)items.set(norm(x.title),x);return Array.from(items.values()).sort((a,b)=>a.title.localeCompare(b.title))},[inventory,market,catalogRows]);
 const refresh=useCallback(async()=>{const [r,c,cat]=await Promise.all([api<Request[]>('/requests'),api<CommunityRequest[]>('/requests/community'),api<CatalogItem[]>('/catalog').catch(()=>[])]);setRequests(r);setCommunity(c);setCatalogRows(cat);setSelectedId(id=>id&&r.some(x=>x.id===id)?id:r[0]?.id||null)},[api]);
 useEffect(()=>{let current=true;setLoading(true);setError('');refresh().catch(e=>{if(current)setError(e instanceof Error?e.message:'Could not load requests')}).finally(()=>{if(current)setLoading(false)});const timer=setInterval(()=>{if(!document.hidden)void refresh().then(()=>{if(current)setReload(x=>x+1)}).catch(()=>{})},8000);return()=>{current=false;clearInterval(timer)}},[actor,refresh]);
 useEffect(()=>{let current=true;setMatches(null);if(!activeId){setMatchLoading(false);return}setMatchLoading(true);api<Matches>('/requests/'+encodeURIComponent(activeId)+'/matches').then(x=>{if(current)setMatches(x)}).catch(e=>{if(current)setError(e instanceof Error?e.message:'Could not load matches')}).finally(()=>{if(current)setMatchLoading(false)});return()=>{current=false}},[activeId,api,reload]);
 function newRequest(){setFormVersion(v=>v+1);setForm(freshForm());setView('own')}
 function edit(r:Request){setFormVersion(v=>v+1);setForm({id:r.id,target:targetOf(r),wear:r.wear,phase:r.phase,maxFloat:String(r.max_float),tolerance:r.tolerance,offeredAssetIds:r.offered_asset_ids})}
 async function save(values:FormState){setBusy(true);setError('');try{const row=await api<{id:string}>(values.id?'/requests/'+encodeURIComponent(values.id):'/requests',values.id?'PATCH':'POST',{target:values.target,offeredAssetIds:values.offeredAssetIds,wear:values.wear,phase:values.phase,maxFloat:Number(values.maxFloat),tolerance:values.tolerance});setSelectedId(row.id);setForm(null);setView('own');setDismissed(d=>({...d,[row.id]:[]}));await refresh();setReload(x=>x+1);await onRefresh?.()}finally{setBusy(false)}}
 async function pause(r:Request){setBusy(true);setError('');try{await api('/requests/'+encodeURIComponent(r.id)+'/active','PATCH',{active:!r.active});await refresh();setReload(x=>x+1);await onRefresh?.()}catch(e){setError(e instanceof Error?e.message:'Could not update request')}finally{setBusy(false)}}
 const offeredIds=activeRequest?.offered_asset_ids.filter(id=>inventory.some(x=>x.id===id&&available(x)))||[];
 const shown=matches?.matches.filter(x=>!(dismissed[activeId||'']||[]).includes(x.id))||[],near=matches?.nearMatches.filter(x=>!(dismissed[activeId||'']||[]).includes(x.id))||[];
 function hide(id:string){if(activeId)setDismissed(d=>({...d,[activeId]:[...(d[activeId]||[]),id]}))}
 function matchRow(x:Match,outside=false){return <article className="lf-match-row" key={x.id}>
  <Thumb title={x.title} category={x.category}/><div className="lf-detail"><strong>{x.title}</strong><small>{[itemDetailText(x),x.owner_name].filter(Boolean).join(' · ')}</small><small>Wants: {wantsText(x)}</small><div className="lf-badges">{x.twoWayMatch&&<span className="lf-badge lf-good">2-way match</span>}{outside&&<span className="lf-badge lf-neutral">Outside tolerance</span>}</div></div>
  <div className="lf-match-price"><strong title={priceHint(x)}>{estimateText(hasEstimate(x)?x.price_minor:null)}</strong><small className={x.deltaMinor>0?'lf-positive':x.deltaMinor<0?'lf-negative':''}>{balanceText(x.deltaMinor,x.deltaPercentage)}</small></div>
  <div className="lf-match-actions">{outside?<button className="lf-btn" onClick={()=>activeRequest&&edit(activeRequest)}>Adjust offer</button>:<button className="lf-btn lf-primary" disabled={!offeredIds.length||!!matches?.offerUnavailable} onClick={()=>onMakeOffer({recipientId:x.owner_id,recipientName:x.owner_name,offeredAssetIds:offeredIds,requestedAssetIds:[x.id]})}>Make offer</button>}<button className="lf-icon-button" aria-label={'Dismiss '+x.title} title="Dismiss match" onClick={()=>hide(x.id)}>×</button></div>
 </article>}
 return <section className="lf-page" aria-label="Looking for">
  <div className="lf-heading"><div><h1>Looking for</h1><p>Tell traders what skin you want and what you can offer in return.</p></div><button className="lf-btn lf-primary" onClick={newRequest}>+ New request</button></div>
  <div className="lf-tabs" aria-label="Request views"><button className={view==='own'?'lf-tab-active':''} aria-pressed={view==='own'} onClick={()=>setView('own')}>My requests ({requests.length})</button><button className={view==='community'?'lf-tab-active':''} aria-pressed={view==='community'} onClick={()=>setView('community')}>Community requests</button></div>
  {error&&<div className="lf-error" role="alert">{error} <button className="lf-text-button" onClick={()=>void refresh().then(()=>{setReload(x=>x+1);setError('')}).catch(e=>setError(String(e)))}>Try again</button></div>}
  {form&&<RequestForm key={(form.id||'new')+'-'+formVersion} initial={form} inventory={inventory} catalog={catalog} busy={busy} onClose={()=>setForm(null)} onSave={save}/>}
  {loading?<div className="lf-panel lf-empty" role="status">Loading requests…</div>:view==='own'?<div className="lf-columns">
   <section className="lf-panel"><div className="lf-panel-head"><h2>Your requests</h2><small>{requests.filter(x=>x.active).length} active</small></div>
    {requests.length?requests.map(r=>{const offered=inventory.filter(x=>r.offered_asset_ids.includes(x.id)&&available(x)),value=offered.length===r.offered_asset_ids.length?sum(offered):null,selected=r.id===activeId;const detail=selected&&matches?(matches.offerUnavailable?'Items unavailable':matches.valuationUnavailable?'Price estimates unavailable':matches.matches.length?count(matches.matches.length,'match','matches'):matches.nearMatches.length?count(matches.nearMatches.length,'listing')+' outside tolerance'+(matches.nearMatches.length===1?' ('+matches.nearMatches[0].deltaPercentage.toFixed(1)+'%)':''):'No compatible listings'):'Active';
     return <article className={'lf-request-row'+(selected?' lf-current':'')} key={r.id}><button className="lf-request-select" aria-pressed={selected} onClick={()=>setSelectedId(r.id)}><Thumb title={targetName(r)} category={r.target_category||undefined}/><div className="lf-detail"><strong>{targetName(r)}</strong><small>{requestMeta(r)}</small><small>{count(offered.length,'skin')} offered · {estimateText(value)} est.{offered.length!==r.offered_asset_ids.length?' · Update unavailable items':''}</small></div></button><div className="lf-request-status"><small className={r.active&&selected&&!!matches?.matches.length?'lf-positive':''}>{r.active?detail:'Paused'}</small><div className="lf-request-actions"><button className="lf-text-button" onClick={()=>edit(r)}>Edit</button><button className="lf-text-button" disabled={busy} onClick={()=>void pause(r)}>{r.active?'Pause':'Resume'}</button></div></div></article>}) : <div className="lf-empty"><h3>No requests yet</h3><button className="lf-btn lf-primary" onClick={newRequest}>Create request</button></div>}
   </section>
   <section className="lf-panel"><div className="lf-panel-head"><div><h2>Matching listings</h2><small>{activeRequest?targetName(activeRequest):'Choose a request'}</small></div>{activeRequest&&<button className="lf-btn" onClick={()=>edit(activeRequest)}>Edit request</button>}</div>
    {activeRequest&&<div className="lf-match-overview"><div><small>Your offer · estimated</small><h2>{matches&&!matches.valuationUnavailable?money(matches.offeredValueMinor):'—'}</h2></div><div className="lf-badges">{shown.length>0&&<span className="lf-badge lf-good">{count(shown.length,'match','matches')}</span>}{near.length>0&&<span className="lf-badge lf-neutral">{count(near.length,'listing')} outside tolerance</span>}</div></div>}
    {matchLoading?<div className="lf-empty" role="status">Finding matches…</div>:activeRequest&&!activeRequest.active?<div className="lf-empty"><h3>Request paused</h3><button className="lf-btn" disabled={busy} onClick={()=>void pause(activeRequest)}>Resume request</button></div>:matches?.offerUnavailable?<div className="lf-empty"><h3>Offered items unavailable</h3><p>Update your request to use available skins.</p><button className="lf-btn" onClick={()=>activeRequest&&edit(activeRequest)}>Adjust request</button></div>:matches?.valuationUnavailable?<div className="lf-empty"><h3>Price estimates unavailable</h3><p>You can still negotiate manually from the Market or Community requests.</p></div>:<>{shown.map(x=>matchRow(x))}{near.length>0&&<><h3 className="lf-near-heading">Outside your tolerance</h3>{near.map(x=>matchRow(x,true))}</>}{!shown.length&&!near.length&&<div className="lf-empty"><h3>{activeRequest?'No compatible listings yet':'Choose a request'}</h3>{activeRequest&&<><p>Broaden condition or phase requirements to find more listings.</p><button className="lf-btn" onClick={()=>edit(activeRequest)}>Adjust request</button></>}</div>}{activeId&&(dismissed[activeId]?.length||0)>0&&<div className="lf-restore"><button className="lf-text-button" onClick={()=>setDismissed(d=>({...d,[activeId]:[]}))}>Restore dismissed listings</button></div>}</>}
   </section>
  </div>:<section className="lf-panel"><div className="lf-panel-head"><h2>Requests from other players</h2><small>{count(community.length,'request')}</small></div>
   {community.length?community.map(r=>{const offered=r.offeredAssets,total=sum(offered),candidates=inventory.filter(x=>available(x)&&r.fulfillAssetIds.includes(x.id)).sort((a,b)=>total!==null&&hasEstimate(a)&&hasEstimate(b)?Math.abs(a.price_minor-total)-Math.abs(b.price_minor-total):a.title.localeCompare(b.title)),canFulfill=r.canFulfill&&candidates.length>0&&!r.offerUnavailable;return <article className="lf-community-row" key={r.id}><Thumb title={targetName(r)} category={r.target_category||undefined}/><div className="lf-detail"><strong>{targetName(r)}</strong><small>Wanted by {r.owner_name} · {requestMeta(r)}</small><small>{r.offerUnavailable?'Offered items unavailable':'Offering '+(offered.map(x=>x.title).join(' + ')||'No available items')+(offered.length?(total===null?' · price unavailable':' · '+money(total)+' est.'):'')}</small>{canFulfill&&<div className="lf-badges"><span className="lf-badge lf-good">You can fulfill this</span></div>}</div><button className={'lf-btn'+(canFulfill?' lf-primary':'')} disabled={!offered.length||!!r.offerUnavailable} onClick={()=>onMakeOffer({recipientId:r.owner_id,recipientName:r.owner_name,offeredAssetIds:canFulfill?[candidates[0].id]:[],requestedAssetIds:offered.map(x=>x.id)})}>Make offer</button></article>}) : <div className="lf-empty"><h3>No community requests yet</h3><p>Requests from other traders will appear here.</p></div>}
  </section>}
 </section>;
}
