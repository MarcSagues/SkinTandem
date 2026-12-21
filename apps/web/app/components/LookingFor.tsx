'use client';
import {tr,moneyLocale} from '../i18n';
import Avatar from './Avatar';
import {RowSkeleton} from './Skeleton';
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {sum,hasEstimate,estimateText,compareEstimate} from '../trade-view';
import {estimateTooltip} from '../api-types';
import './looking-for.css';
import {categorySingular,ITEM_CATEGORIES} from '../categories';
import {phasesOf,skinLabel,skinOptions,wantedLabel,bundlePrefill,type AlsoWant,type SkinOption} from '../request-target';
import {type Target,type DraftPrefill,broadTargets,targetName,targetOf,sameTarget,ownMatchPrefill,communityPrefill,filterCommunity} from '../request-target';

import {itemDetailText,type ItemDetails} from "../api-types";
export type LFItem=ItemDetails & {id:string;owner_id:string;title:string;category:string;wear:string;phase:string|null;price_minor:number;tradable:boolean;listed:boolean;reserved?:boolean;float?:number|string|null;price_known?:boolean;catalog_key?:string;source?:string;sampled_at?:string;price_source?:string|null;price_observed_at?:string|null};
type CatalogItem={catalog_key:string;title:string;category:string;phases?:string[];wears?:string[];icons?:Record<string,string>|null};
type Wear='FN'|'MW'|'FT'|'WW'|'BS';
type Request={id:string;owner_id:string;target_kind:'any'|'category'|'skin';target_category:string|null;target_title:string|null;wear:Wear|null;phase:string|null;max_float:number|string;tolerance:number;active:boolean;offered_asset_ids:string[];also_want?:AlsoWant[]};
type CommunityRequest=Omit<Request,'offered_asset_ids'>&{owner_name:string;owner_avatar?:string|null;openRequest?:boolean;offeredAssets:LFItem[];canFulfill:boolean;fulfillAssetIds:string[];offerUnavailable?:boolean;fulfillAll?:boolean;fulfilledCount?:number;wantedCount?:number};
type Match=LFItem&{listing_id:string;owner_name:string;wanted_kind:string;wanted_category:string|null;wanted_title:string|null;wanted_min_minor:number|null;wanted_max_minor:number|null;deltaMinor:number;deltaPercentage:number;twoWayMatch:boolean};
type Bundle={ownerId:string;ownerName:string;items:Match[];valueMinor:number;deltaMinor:number;deltaPercentage:number;covered:number;wanted:number;complete:boolean;twoWayMatch:boolean};
type Matches={offeredValueMinor:number;openRequest?:boolean;matches:Match[];nearMatches:Match[];offerUnavailable?:boolean;valuationUnavailable?:boolean;bundles?:Bundle[];nearBundles?:Bundle[]};
type API=<T>(path:string,method?:string,body?:unknown)=>Promise<T>;
export type LookingForProps={actor:string;inventory:LFItem[];api:API;initialNewRequest?:boolean;onMakeOffer:(prefill:DraftPrefill)=>void;onRefresh?:()=>void|Promise<void>};
const currency=new Intl.NumberFormat(moneyLocale,{style:'currency',currency:'EUR'}),money=(n:number)=>currency.format(n/100);
const count=(n:number,s:string,p=s+'s')=>n+' '+tr(n===1?s:p);
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const closeWord=(a:string,b:string)=>{
 if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<4)return false;
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}
 return row[b.length]<=1;
};
const fuzzy=(q:string,t:string)=>{const a=norm(q),b=norm(t);return !a||b.includes(a)||a.split(' ').every(w=>b.split(' ').some(x=>x.startsWith(w)||closeWord(w,x)))};
const wearLabels:Record<Wear,string>={FN:tr('Factory New'),MW:tr('Minimal Wear'),FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
const maxByWear:Record<Wear,number>={FN:.07,MW:.15,FT:.38,WW:.45,BS:1};
const minByWear:Record<Wear,number>={FN:0,MW:.07,FT:.15,WW:.38,BS:.45};
const wearOf=(n:number):Wear=>n<.07?'FN':n<.15?'MW':n<.38?'FT':n<.45?'WW':'BS';
const available=(x:LFItem)=>x.tradable&&!x.reserved;
// S10-T (Marc): every Doppler phase has its own picture. Without a known Steam icon for that phase, a colour swatch
// stands in rather than another phase's picture.
const PHASE_COLOURS:Record<string,string>={'Phase 1':'linear-gradient(135deg,#1b1b22,#7a2a5c)','Phase 2':'linear-gradient(135deg,#7a2a6a,#e05aa8)','Phase 3':'linear-gradient(135deg,#1f6b5a,#4aa0b8)','Phase 4':'linear-gradient(135deg,#1d3fa8,#6a8cff)',Ruby:'linear-gradient(135deg,#6a0d16,#e0243a)',Sapphire:'linear-gradient(135deg,#0b2c8c,#2f7bff)','Black Pearl':'linear-gradient(135deg,#120c1c,#5a3a7a)',Emerald:'linear-gradient(135deg,#0b5a2c,#2fd27a)'};
function Thumb({title,category,small=false,icon,phase}:{title:string;category?:string;small?:boolean;icon?:string|null;phase?:string|null}){
 const steam=icon&&/^[A-Za-z0-9_-]{1,2048}$/.test(icon)?`https://community.cloudflare.steamstatic.com/economy/image/${icon}/128fx128f`:null;
 if(steam)return <div className={'lf-thumb'+(small?' lf-thumb-small':'')}><img alt="" src={steam} referrerPolicy="no-referrer" loading="lazy"/></div>;
 if(phase)return <div className={'lf-thumb lf-thumb-phase'+(small?' lf-thumb-small':'')} style={{background:PHASE_COLOURS[phase]??'var(--surface-2)'}}><span aria-hidden="true">{phase.replace('Phase ','P').replace('Black Pearl','BP').replace('Sapphire','SA').replace('Emerald','EM').replace('Ruby','RU')}</span></div>;
 const names:[string,string][]=[['tiger tooth','tigertooth'],[tr('butterfly knife | doppler'),'butterfly'],[tr('m9 bayonet | doppler'),'m9'],[tr('karambit | doppler'),'karambit'],['vice','vice'],['vulcan','vulcan'],['redline','redline'],['fire serpent','fireserpent'],['kill confirmed','killconfirmed'],['glock-18 | fade','fade'],['gungnir','gungnir'],['printstream','printstream'],['neo-noir','neonoir'],['asiimov','asiimov'],['blaze','blaze']];
 const img=names.find(([name])=>title.toLowerCase().includes(name))?.[1];
 return <div className={'lf-thumb'+(small?' lf-thumb-small':'')}>{img?<img alt="" src={'/assets/'+img+'.png'}/>:<span aria-hidden="true">{category==='knife'?tr('KNIFE'):category==='glove'?tr('GLOVE'):tr('ANY')}</span>}</div>;
}
const wantsText=(x:Match)=>x.wanted_kind==='open'?tr('Open to offers'):x.wanted_kind==='category'?tr('Any ')+categorySingular(x.wanted_category):x.wanted_kind==='item'?x.wanted_title||tr('Specific skin'):money(x.wanted_min_minor||0)+'–'+money(x.wanted_max_minor||0);
const priceHint=(x:LFItem)=>estimateTooltip(x);
const balanceText=(delta:number,pct?:number)=>(delta===0?tr('Even trade'):(delta>0?tr('In your favor +'):tr('In their favor '))+money(Math.abs(delta)))+(typeof pct==='number'&&Number.isFinite(pct)?' ('+(pct>0?'+':'')+pct.toFixed(1)+'%)':'');
const requestMeta=(r:Pick<Request,'wear'|'phase'|'tolerance'|'max_float'>)=>[r.wear?wearLabels[r.wear]:tr('Any condition'),r.phase,Number(r.max_float)<1?tr('Float ≤ ')+Number(r.max_float).toFixed(6):null,'±'+r.tolerance+'%'].filter(Boolean).join(' · ');
type FormState={id?:string;target:Target;wear:Wear|null;maxFloat:string;phase:string|null;tolerance:number;offeredAssetIds:string[];alsoWant:AlsoWant[]};
const freshForm=():FormState=>({target:{kind:'any'},wear:null,maxFloat:'1',phase:null,tolerance:10,offeredAssetIds:[],alsoWant:[]});
const MAX_ALSO_WANT=4;
/** Catalogue suggestions for a typed skin name: local rows first, then the API's full catalogue (S24-D). */
function useSkinSuggestions(api:API|undefined,catalog:CatalogItem[],query:string){
 const [remote,setRemote]=useState<CatalogItem[]>([]);
 useEffect(()=>{const q=query.trim();if(!api||q.length<2){setRemote([]);return}let current=true;const t=setTimeout(()=>{api<CatalogItem[]>('/catalog?q='+encodeURIComponent(q.slice(0,100))).then(rows=>{if(current)setRemote(rows)}).catch(()=>{})},250);return()=>{current=false;clearTimeout(t)}},[api,query]);
 const merged=useMemo(()=>{const m=new Map<string,CatalogItem>();for(const x of [...catalog,...remote])m.set(x.title.toLowerCase(),x);return [...m.values()]},[catalog,remote]);
 return skinOptions(merged).filter(x=>fuzzy(query,x.label)).slice(0,12);
}
/** S24-G: one more skin wanted in the same request ("two skins of €500 for my €1,000 one"). */
function AddWantedSkin({api,catalog,onAdd,onCancel}:{api?:API;catalog:CatalogItem[];onAdd:(x:AlsoWant)=>void;onCancel:()=>void}){
 const [query,setQuery]=useState(''),[wear,setWear]=useState<Wear|''>('');
 const options=useSkinSuggestions(api,catalog,query);
 return <div className="lf-also-add">
  <div className="lf-also-row"><input autoFocus type="search" autoComplete="off" placeholder={tr('Search another skin…')} aria-label={tr('Search another wanted skin')} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')onCancel()}}/>
   <select aria-label={tr('Condition of the other skin')} value={wear} onChange={e=>setWear(e.target.value as Wear|'')}><option value="">{tr('Any condition')}</option>{Object.entries(wearLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
   <button type="button" className="lf-btn" onClick={onCancel}>{tr('Cancel')}</button></div>
  {query.trim().length>0&&<div className="lf-autocomplete" aria-label={tr('Other skin suggestions')}>{options.length?options.map((x:SkinOption)=><button type="button" className="lf-suggestion" key={x.key} onClick={()=>onAdd({title:x.title,phase:x.phase,wear:wear||null})}><Thumb title={x.title} category={x.category} small icon={x.icon} phase={x.phase}/><span>{x.label}</span></button>):<div className="lf-empty-small">{tr('No skins found.')}</div>}</div>}
 </div>;
}
function RequestForm({initial,inventory,catalog,api,onClose,onSave,busy}:{initial:FormState;inventory:LFItem[];catalog:CatalogItem[];api?:API;onClose:()=>void;onSave:(form:FormState)=>Promise<void>;busy:boolean}){
 const [form,setForm]=useState(initial),[query,setQuery]=useState(initial.target.kind==='skin'?skinLabel(initial.target.title,initial.phase):''),[suggestions,setSuggestions]=useState(false),[confirmed,setConfirmed]=useState(true),[inventoryQuery,setInventoryQuery]=useState(''),[sort,setSort]=useState<'name'|'price'>('name'),[validation,setValidation]=useState('');
 const selectedIds=form.offeredAssetIds.filter(id=>inventory.some(x=>x.id===id&&available(x)));
 const total=sum(inventory.filter(x=>selectedIds.includes(x.id)));
 const phases=confirmed&&form.target.kind==='skin'?phasesOf(form.target.title):[];
 // S24-B: the phase is part of the option ("★ M9 Bayonet | Doppler (Phase 2)"); there is no separate Phase field.
 // S24-D: the API searches every known skin as you type (the local list only seeds the first suggestions).
 const options=useSkinSuggestions(api,catalog,query);
 const [adding,setAdding]=useState(false);
 const many=form.target.kind==='skin'&&form.alsoWant.length>0;
 const items=inventory.filter(x=>fuzzy(inventoryQuery,x.title)).sort((a,b)=>sort==='name'?a.title.localeCompare(b.title):compareEstimate(a,b,true));
 function select(target:Target,phase:string|null=null){setForm(f=>({...f,target,phase,alsoWant:target.kind==='skin'?f.alsoWant:[]}));if(target.kind!=='skin')setAdding(false);setQuery(target.kind==='skin'?skinLabel(target.title,phase):'');setConfirmed(true);setSuggestions(false);setValidation('')}
 async function submit(e:FormEvent){
  e.preventDefault();setValidation('');
  if(!confirmed){setValidation(tr('Choose a skin from the catalog suggestions.'));return}
  const float=Number(form.maxFloat);
  if(!form.maxFloat.trim()||!Number.isFinite(float)||float<0||float>1){setValidation(tr('Maximum float must be between 0 and 1.'));return}
  if(form.wear&&(float<minByWear[form.wear]||float>maxByWear[form.wear])){setValidation(tr('Condition and maximum float must agree.'));return}
  try{await onSave({...form,offeredAssetIds:selectedIds,phase:phases.includes(form.phase||'')?form.phase:null,alsoWant:form.target.kind==='skin'?form.alsoWant:[]})}catch(e){setValidation(e instanceof Error?e.message:tr('Could not save request'))}
 }
 return <section className="lf-panel lf-composer" aria-label={form.id?tr('Edit request'):tr('New request')}>
  <div className="lf-panel-head"><h2>{form.id?tr('Edit request'):tr('New request')}</h2><button className="lf-icon-button" aria-label={tr('Close form')} type="button" onClick={onClose}>×</button></div>
  <form className="lf-form" onSubmit={submit}>
   <div className="lf-field">
    <label htmlFor="lf-skin-search">{tr('Skin I want')}</label>
    <div><input id="lf-skin-search" autoComplete="off" type="search" placeholder={tr('Search skin name…')} value={query} onFocus={()=>setSuggestions(true)} onKeyDown={e=>{if(e.key==='Escape')setSuggestions(false)}} onChange={e=>{setQuery(e.target.value);setConfirmed(false);setSuggestions(true)}} aria-label={tr('Search skin catalog')}/>
     {suggestions&&<div className="lf-autocomplete" aria-label={tr('Skin suggestions')}>{options.length?options.map(x=><button type="button" className="lf-suggestion" key={x.key} onClick={()=>select({kind:'skin',title:x.title},x.phase)}><Thumb title={x.title} category={x.category} small icon={x.icon} phase={x.phase}/><span>{x.label}</span></button>):<div className="lf-empty-small">{tr('No skins found. Check the spelling.')}</div>}<button type="button" className="lf-autocomplete-close" onClick={()=>setSuggestions(false)}>{tr('Close suggestions')}</button></div>}
    </div>
    <div className="lf-broad-options" aria-label={tr('Flexible request targets')}>{broadTargets.map(x=>{const active=confirmed&&sameTarget(x.target,form.target);return <button type="button" key={x.label} className={'lf-chip'+(active?' lf-selected':'')} aria-pressed={active} onClick={()=>select(x.target)}>{x.label}</button>})}</div>
    {confirmed&&form.target.kind==='skin'&&<small>{tr('Selected:')}{' '}{skinLabel(form.target.title,form.phase)}</small>}
    {confirmed&&form.target.kind==='skin'&&<div className="lf-also" aria-label={tr('Other skins wanted together')}>
     {form.alsoWant.map((x,i)=><div className="lf-also-item" key={i+x.title+x.phase}><span>+ {skinLabel(x.title,x.phase)}{x.wear?' · '+wearLabels[x.wear as Wear]:''}</span><button type="button" className="lf-icon-button" aria-label={tr('Remove ')+skinLabel(x.title,x.phase)} onClick={()=>setForm(f=>({...f,alsoWant:f.alsoWant.filter((_,j)=>j!==i)}))}>×</button></div>)}
     {adding?<AddWantedSkin api={api} catalog={catalog} onCancel={()=>setAdding(false)} onAdd={x=>{setForm(f=>({...f,alsoWant:[...f.alsoWant,x].slice(0,MAX_ALSO_WANT)}));setAdding(false)}}/>
      :form.alsoWant.length<MAX_ALSO_WANT&&<button type="button" className="lf-text-button lf-also-more" onClick={()=>setAdding(true)}>{tr('+ Add another skin')}</button>}
     {many&&<small>{tr('Traders who have all')}{' '}{form.alsoWant.length+1} {' '}{tr('skins are matched first. The condition and float below apply to the first skin.')}</small>}
    </div>}
    {confirmed&&form.target.kind==='category'&&!broadTargets.some(x=>sameTarget(x.target,form.target))&&<small>{tr('Selected: Any')}{' '}{form.target.category}</small>}
   </div>
   <div className="lf-form-grid">
    <label className="lf-field">{tr('Condition')}<select value={form.wear||''} onChange={e=>{const wear=e.target.value as Wear|'';setForm(f=>({...f,wear:wear||null,maxFloat:wear?String(maxByWear[wear]):'1'}))}}><option value="">{tr('Any condition')}</option>{Object.entries(wearLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    <label className="lf-field">{tr('Maximum float')}<input type="number" step="any" min={0} max={1} value={form.maxFloat} onChange={e=>{const value=e.target.value,n=Number(value);setForm(f=>({...f,maxFloat:value,wear:value!==''&&n>=0&&n<=1?(n===1?null:wearOf(n)):f.wear}))}}/></label>
    <label className="lf-field">{tr('Value tolerance (%)')}<input type="number" min={0} max={100} step={1} required value={form.tolerance} onChange={e=>setForm(f=>({...f,tolerance:Number(e.target.value)}))}/></label>
   </div>
   <div><h3>{tr('Items I can offer')}{' '}<small className="lf-optional">{tr('(optional)')}</small></h3><div className="lf-picker-tools"><input aria-label={tr('Search offered items')} placeholder={tr('Search your inventory')} type="search" value={inventoryQuery} onChange={e=>setInventoryQuery(e.target.value)}/><select aria-label={tr('Sort offered items')} value={sort} onChange={e=>setSort(e.target.value as 'name'|'price')}><option value="name">{tr('Name')}</option><option value="price">{tr('Highest value')}</option></select></div>
    <div className="lf-picker">{items.length?items.map(x=>{const checked=selectedIds.includes(x.id),canSelect=available(x);return <label key={x.id} className={'lf-item-option'+(!canSelect?' lf-locked':'')}><input type="checkbox" checked={checked} disabled={!canSelect||(!checked&&selectedIds.length>=20)} onChange={()=>setForm(f=>({...f,offeredAssetIds:checked?f.offeredAssetIds.filter(id=>id!==x.id):[...selectedIds,x.id]}))}/><Thumb title={x.title} category={x.category} small/><span className="lf-detail"><strong>{x.title}</strong><small>{itemDetailText(x)}</small>{!canSelect&&<small>{x.reserved?tr('Reserved in agreement'):tr('Trade locked')}</small>}</span><strong title={priceHint(x)}>{estimateText(hasEstimate(x)?x.price_minor:null)}</strong></label>}):<div className="lf-empty-small">{tr('No skins in your inventory match this search.')}</div>}</div>
   </div>
   <div className="lf-estimate" aria-live="polite"><strong>{selectedIds.length?(total===null?tr('Price estimates unavailable'):money(total)+tr(' offered')):tr('No items offered')}</strong><small>{selectedIds.length&&total===null?tr('Value matching requires prices for every offered skin.'):selectedIds.length&&total!==null?(many?tr('Matches traders whose ')+(form.alsoWant.length+1)+tr(' skins together are worth '):tr('Matches listings worth '))+money(Math.round(total*(1-form.tolerance/100)))+'–'+money(Math.round(total*(1+form.tolerance/100))):tr('Other traders will see you are open to offers and propose what they want in return. Add skins to match by value instead.')}</small></div>
   {validation&&<p role="alert" className="lf-error">{validation}</p>}
   <div className="lf-form-actions"><button type="button" className="lf-btn" onClick={onClose}>{tr('Cancel')}</button><button type="submit" className="lf-btn lf-primary" disabled={busy||!confirmed}>{busy?tr('Saving…'):tr('Save request')}</button></div>
  </form>
 </section>;
}
export default function LookingFor({actor,inventory,api,onMakeOffer,onRefresh,initialNewRequest=false}:LookingForProps){
 const [view,setView]=useState<'own'|'community'>('own'),[requests,setRequests]=useState<Request[]>([]),[community,setCommunity]=useState<CommunityRequest[]>([]),[catalogRows,setCatalogRows]=useState<CatalogItem[]>([]),[selectedId,setSelectedId]=useState<string|null>(null),[matches,setMatches]=useState<Matches|null>(null),[matchLoading,setMatchLoading]=useState(false),[form,setForm]=useState<FormState|null>(initialNewRequest?freshForm():null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dismissed,setDismissed]=useState<Record<string,string[]>>({}),[reload,setReload]=useState(0),[formVersion,setFormVersion]=useState(0);
 // S24-E: Community requests filters.
 const [cQuery,setCQuery]=useState(''),[cFulfill,setCFulfill]=useState(false),[cCategory,setCCategory]=useState('all');
 const shownCommunity=useMemo(()=>filterCommunity(community,{query:cQuery,canFulfillOnly:cFulfill,category:cCategory},fuzzy,r=>targetName(r)),[community,cQuery,cFulfill,cCategory]);
 const communityCategories=useMemo(()=>[...new Set(community.map(r=>r.target_category).filter((c):c is string=>!!c))].sort(),[community]);
 const activeRequest=requests.find(x=>x.id===selectedId)||requests[0],activeId=activeRequest?.id;
 const catalog=useMemo(()=>{const items=new Map<string,CatalogItem>();for(const x of inventory)items.set(norm(x.title),{catalog_key:x.catalog_key||norm(x.title),title:x.title,category:x.category});for(const x of catalogRows)items.set(norm(x.title),x);return Array.from(items.values()).sort((a,b)=>a.title.localeCompare(b.title))},[inventory,catalogRows]);
 const refresh=useCallback(async()=>{const [r,c]=await Promise.all([api<Request[]>('/requests'),api<CommunityRequest[]>('/requests/community')]);setRequests(r);setCommunity(c);setSelectedId(id=>id&&r.some(x=>x.id===id)?id:r[0]?.id||null)},[api]);
 useEffect(()=>{let current=true;api<CatalogItem[]>('/catalog').then(rows=>{if(current)setCatalogRows(rows)}).catch(()=>{});return()=>{current=false}},[api]);
 useEffect(()=>{let current=true;setLoading(true);setError('');refresh().catch(e=>{if(current)setError(e instanceof Error?e.message:tr('Could not load requests'))}).finally(()=>{if(current)setLoading(false)});const timer=setInterval(()=>{if(!document.hidden)void refresh().then(()=>{if(current)setReload(x=>x+1)}).catch(()=>{})},30_000);return()=>{current=false;clearInterval(timer)}},[actor,refresh]);
 const shownFor=useRef<string|undefined>(undefined),matchedFor=useRef<string|undefined>(undefined);
 useEffect(()=>{let current=true;if(shownFor.current!==activeId){shownFor.current=activeId;setMatches(null)}if(!activeId){setMatchLoading(false);return}setMatchLoading(shownFor.current!==matchedFor.current);api<Matches>('/requests/'+encodeURIComponent(activeId)+'/matches').then(x=>{if(current){matchedFor.current=activeId;setMatches(x)}}).catch(e=>{if(current)setError(e instanceof Error?e.message:tr('Could not load matches'))}).finally(()=>{if(current)setMatchLoading(false)});return()=>{current=false}},[activeId,api,reload]);
 function newRequest(){setFormVersion(v=>v+1);setForm(freshForm());setView('own')}
 function edit(r:Request){setFormVersion(v=>v+1);setForm({id:r.id,target:targetOf(r),wear:r.wear,phase:r.phase,maxFloat:String(r.max_float),tolerance:r.tolerance,offeredAssetIds:r.offered_asset_ids,alsoWant:(r.also_want??[]).map(x=>({title:x.title,phase:x.phase,wear:x.wear}))})}
 async function save(values:FormState){setBusy(true);setError('');try{const row=await api<{id:string}>(values.id?'/requests/'+encodeURIComponent(values.id):'/requests',values.id?'PATCH':'POST',{target:values.target,offeredAssetIds:values.offeredAssetIds,wear:values.wear,phase:values.phase,maxFloat:Number(values.maxFloat),tolerance:values.tolerance,alsoWant:values.alsoWant});setSelectedId(row.id);setForm(null);setView('own');setDismissed(d=>({...d,[row.id]:[]}));await refresh();setReload(x=>x+1);await onRefresh?.()}finally{setBusy(false)}}
 async function pause(r:Request){setBusy(true);setError('');try{await api('/requests/'+encodeURIComponent(r.id)+'/active','PATCH',{active:!r.active});await refresh();setReload(x=>x+1);await onRefresh?.()}catch(e){setError(e instanceof Error?e.message:tr('Could not update request'))}finally{setBusy(false)}}
 const offeredIds=activeRequest?.offered_asset_ids.filter(id=>inventory.some(x=>x.id===id&&available(x)))||[];
 const shown=matches?.matches.filter(x=>!(dismissed[activeId||'']||[]).includes(x.id))||[],near=matches?.nearMatches.filter(x=>!(dismissed[activeId||'']||[]).includes(x.id))||[];
 const bundles=matches?.bundles??[],nearB=matches?.nearBundles??[];
 function bundleRow(b:Bundle,outside=false){return <article className="lf-match-row lf-bundle" key={b.ownerId}>
  <div className="lf-bundle-thumbs">{b.items.map(x=><Thumb key={x.id} title={x.title} category={x.category} small/>)}</div>
  <div className="lf-detail"><strong>{b.ownerName}</strong><small>{b.items.map(x=>skinLabel(x.title,x.phase)).join(' + ')}</small><div className="lf-badges"><span className={'lf-badge '+(b.complete?'lf-good':'lf-neutral')}>{b.covered} {' '}{tr('of')}{' '}{b.wanted} {' '}{tr('skins')}</span>{b.twoWayMatch&&<span className="lf-badge lf-good">{tr('2-way match')}</span>}{outside&&b.complete&&<span className="lf-badge lf-neutral">{tr('Outside tolerance')}</span>}</div></div>
  <div className="lf-match-price"><strong>{money(b.valueMinor)}</strong>{!matches?.openRequest&&<small className={b.deltaMinor>0?'lf-positive':b.deltaMinor<0?'lf-negative':''}>{balanceText(b.deltaMinor,b.deltaPercentage)}</small>}</div>
  <div className="lf-match-actions">{outside&&!b.complete?<button className="lf-btn" onClick={()=>onMakeOffer(bundlePrefill(b,offeredIds,inventory))}>{tr('Offer for')}{' '}{b.covered===1?tr('this one'):tr('these')}</button>:outside?<button className="lf-btn" onClick={()=>activeRequest&&edit(activeRequest)}>{tr('Adjust offer')}</button>:<button className="lf-btn lf-primary" disabled={(!offeredIds.length&&!matches?.openRequest)||!!matches?.offerUnavailable} onClick={()=>onMakeOffer(bundlePrefill(b,offeredIds,inventory))}>{tr('Make offer')}</button>}</div>
 </article>}
 function hide(id:string){if(activeId)setDismissed(d=>({...d,[activeId]:[...(d[activeId]||[]),id]}))}
 function matchRow(x:Match,outside=false){return <article className="lf-match-row" key={x.id}>
  <Thumb title={x.title} category={x.category}/><div className="lf-detail"><strong>{x.title}</strong><small>{[itemDetailText(x),x.owner_name].filter(Boolean).join(' · ')}</small><small>{tr('Wants:')}{' '}{wantsText(x)}</small><div className="lf-badges">{x.twoWayMatch&&<span className="lf-badge lf-good">{tr('2-way match')}</span>}{outside&&<span className="lf-badge lf-neutral">{tr('Outside tolerance')}</span>}</div></div>
  <div className="lf-match-price"><strong title={priceHint(x)}>{estimateText(hasEstimate(x)?x.price_minor:null)}</strong>{!matches?.openRequest&&<small className={x.deltaMinor>0?'lf-positive':x.deltaMinor<0?'lf-negative':''}>{balanceText(x.deltaMinor,x.deltaPercentage)}</small>}</div>
  <div className="lf-match-actions">{outside?<button className="lf-btn" onClick={()=>activeRequest&&edit(activeRequest)}>{tr('Adjust offer')}</button>:<button className="lf-btn lf-primary" disabled={(!offeredIds.length&&!matches?.openRequest)||!!matches?.offerUnavailable} onClick={()=>onMakeOffer(ownMatchPrefill(x,offeredIds,inventory))}>{tr('Make offer')}</button>}<button className="lf-icon-button" aria-label={tr('Dismiss ')+x.title} title={tr('Dismiss match')} onClick={()=>hide(x.id)}>×</button></div>
 </article>}
 return <section className="lf-page" aria-label={tr('Looking for')}>
  <div className="lf-heading"><div><h1>{tr('Looking for')}</h1><p>{tr('Tell traders what skin you want. Add what you can offer, or just let them make you offers.')}</p></div><button className="lf-btn lf-primary" onClick={newRequest}>{tr('+ New request')}</button></div>
  <div className="lf-tabs" aria-label={tr('Request views')}><button className={view==='own'?'lf-tab-active':''} aria-pressed={view==='own'} onClick={()=>setView('own')}>{tr('My requests (')}{requests.length})</button><button className={view==='community'?'lf-tab-active':''} aria-pressed={view==='community'} onClick={()=>setView('community')}>{tr('Community requests')}</button></div>
  {error&&<div className="lf-error" role="alert">{error} <button className="lf-text-button" onClick={()=>void refresh().then(()=>{setReload(x=>x+1);setError('')}).catch(e=>setError(String(e)))}>{tr('Try again')}</button></div>}
  {form&&<RequestForm key={(form.id||'new')+'-'+formVersion} initial={form} inventory={inventory} catalog={catalog} api={api} busy={busy} onClose={()=>setForm(null)} onSave={save}/>}
  {loading?<RowSkeleton label={tr('Loading requests…')}/>:view==='own'?<div className="lf-columns">
   <section className="lf-panel"><div className="lf-panel-head"><h2>{tr('Your requests')}</h2><small>{requests.filter(x=>x.active).length} {' '}{tr('active')}</small></div>
    {requests.length?requests.map(r=>{const offered=inventory.filter(x=>r.offered_asset_ids.includes(x.id)&&available(x)),value=offered.length===r.offered_asset_ids.length?sum(offered):null,selected=r.id===activeId;const detail=selected&&matches?(matches.offerUnavailable?tr('Items unavailable'):matches.valuationUnavailable?tr('Price estimates unavailable'):matches.bundles?(matches.bundles.length?count(matches.bundles.length,'trader')+tr(' with every skin'):matches.nearBundles?.length?count(matches.nearBundles.length,tr('partial match'),'partial matches'):tr('No compatible traders')):matches.matches.length?count(matches.matches.length,tr('match'),'matches'):matches.nearMatches.length?count(matches.nearMatches.length,'listing')+tr(' outside tolerance')+(matches.nearMatches.length===1?' ('+matches.nearMatches[0].deltaPercentage.toFixed(1)+'%)':''):tr('No compatible listings')):'Active';
     return <article className={'lf-request-row'+(selected?' lf-current':'')} key={r.id}><button className="lf-request-select" aria-pressed={selected} onClick={()=>setSelectedId(r.id)}><Thumb title={targetName(r)} category={r.target_category||undefined}/><div className="lf-detail"><strong>{wantedLabel(r)}</strong><small>{requestMeta(r)}</small><small>{r.offered_asset_ids.length?<>{count(offered.length,'skin')} {' '}{tr('offered ·')}{' '}{estimateText(value)} {' '}{tr('est.')}{offered.length!==r.offered_asset_ids.length?tr(' · Update unavailable items'):''}</>:tr('Open to offers · nothing offered yet')}</small></div></button><div className="lf-request-status"><small className={r.active&&selected&&!!(matches?.matches.length||matches?.bundles?.length)?'lf-positive':''}>{r.active?detail:tr('Paused')}</small><div className="lf-request-actions"><button className="lf-text-button" onClick={()=>edit(r)}>{tr('Edit')}</button><button className="lf-text-button" disabled={busy} onClick={()=>void pause(r)}>{r.active?tr('Pause'):tr('Resume')}</button></div></div></article>}) : <div className="lf-empty"><h3>{tr('No requests yet')}</h3><button className="lf-btn lf-primary" onClick={newRequest}>{tr('Create request')}</button></div>}
   </section>
   <section className="lf-panel"><div className="lf-panel-head"><div><h2>{tr('Matching listings')}</h2><small>{activeRequest?wantedLabel(activeRequest):tr('Choose a request')}</small></div>{activeRequest&&<button className="lf-btn" onClick={()=>edit(activeRequest)}>{tr('Edit request')}</button>}</div>
    {activeRequest&&<div className="lf-match-overview"><div><small>{matches?.openRequest?tr('Your offer'):tr('Your offer · estimated')}</small><h2>{matches?.openRequest?tr('Open to offers'):matches&&!matches.valuationUnavailable?money(matches.offeredValueMinor):'—'}</h2></div><div className="lf-badges">{bundles.length>0&&<span className="lf-badge lf-good">{count(bundles.length,'trader')} {' '}{tr('with every skin')}</span>}{nearB.length>0&&<span className="lf-badge lf-neutral">{count(nearB.length,tr('partial match'),'partial matches')}</span>}{shown.length>0&&<span className="lf-badge lf-good">{count(shown.length,tr('match'),'matches')}</span>}{near.length>0&&<span className="lf-badge lf-neutral">{count(near.length,'listing')} {' '}{tr('outside tolerance')}</span>}</div></div>}
    {matchLoading?<div className="lf-empty" role="status">{tr('Finding matches…')}</div>:activeRequest&&!activeRequest.active?<div className="lf-empty"><h3>{tr('Request paused')}</h3><button className="lf-btn" disabled={busy} onClick={()=>void pause(activeRequest)}>{tr('Resume request')}</button></div>:matches?.offerUnavailable?<div className="lf-empty"><h3>{tr('Offered items unavailable')}</h3><p>{tr('Update your request to use available skins.')}</p><button className="lf-btn" onClick={()=>activeRequest&&edit(activeRequest)}>{tr('Adjust request')}</button></div>:matches?.valuationUnavailable?<div className="lf-empty"><h3>{tr('Price estimates unavailable')}</h3><p>{tr('You can still negotiate manually from the Market or Community requests.')}</p></div>:matches?.bundles?<>{bundles.map(b=>bundleRow(b))}{nearB.length>0&&<><h3 className="lf-near-heading">{tr('Partial or outside your tolerance')}</h3>{nearB.map(b=>bundleRow(b,true))}</>}{!bundles.length&&!nearB.length&&<div className="lf-empty"><h3>{tr('No trader has these skins yet')}</h3><p>{tr('Remove a skin or broaden the condition to find more traders.')}</p><button className="lf-btn" onClick={()=>activeRequest&&edit(activeRequest)}>{tr('Adjust request')}</button></div>}</>:<>{shown.map(x=>matchRow(x))}{near.length>0&&<><h3 className="lf-near-heading">{tr('Outside your tolerance')}</h3>{near.map(x=>matchRow(x,true))}</>}{!shown.length&&!near.length&&<div className="lf-empty"><h3>{activeRequest?tr('No compatible listings yet'):tr('Choose a request')}</h3>{activeRequest&&<><p>{tr('Broaden condition or phase requirements to find more listings.')}</p><button className="lf-btn" onClick={()=>edit(activeRequest)}>{tr('Adjust request')}</button></>}</div>}{activeId&&(dismissed[activeId]?.length||0)>0&&<div className="lf-restore"><button className="lf-text-button" onClick={()=>setDismissed(d=>({...d,[activeId]:[]}))}>{tr('Restore dismissed listings')}</button></div>}</>}
   </section>
  </div>:<section className="lf-panel"><div className="lf-panel-head"><h2>{tr('Requests from other players')}</h2><small>{shownCommunity.length===community.length?count(community.length,'request'):tr('{0} of {1}',shownCommunity.length,count(community.length,'request'))}</small></div>
   {community.length>0&&<div className="lf-community-filters" role="search"><input type="search" className="input" aria-label={tr('Search community requests')} placeholder={tr('Search a skin, weapon or trader')} value={cQuery} onChange={e=>setCQuery(e.target.value)}/>{communityCategories.length>1&&<select className="select" aria-label={tr('Wanted type')} value={cCategory} onChange={e=>setCCategory(e.target.value)}><option value="all">{tr('Any type')}</option>{communityCategories.map(c=><option key={c} value={c}>{ITEM_CATEGORIES.find(x=>x.id===c)?.name??c}</option>)}</select>}<label className="lf-check"><input type="checkbox" checked={cFulfill} onChange={e=>setCFulfill(e.target.checked)}/>{tr('Only ones I can fulfill')}</label></div>}
   {shownCommunity.length?shownCommunity.map(r=>{const offered=r.offeredAssets,total=sum(offered),{canFulfill,prefill}=communityPrefill(r,inventory);return <article className="lf-community-row" key={r.id}><Thumb title={targetName(r)} category={r.target_category||undefined}/><div className="lf-detail"><strong>{wantedLabel(r)}</strong><small className="lf-owner"><Avatar name={r.owner_name} hash={r.owner_avatar}/>{tr('Wanted by')}{' '}{r.owner_name} · {requestMeta(r)}</small><small>{r.openRequest?tr('Open to offers: propose what you want in return'):r.offerUnavailable?tr('Offered items unavailable'):tr('Offering ')+(offered.map(x=>x.title).join(' + ')||tr('No available items'))+(offered.length?(total===null?tr(' · price unavailable'):' · '+money(total)+tr(' est.')):'')}</small>{canFulfill?<div className="lf-badges"><span className="lf-badge lf-good">{tr('You can fulfill this')}</span></div>:(r.wantedCount??1)>1&&(r.fulfilledCount??0)>0&&<div className="lf-badges"><span className="lf-badge lf-neutral">{tr('You have')}{' '}{r.fulfilledCount} {' '}{tr('of')}{' '}{r.wantedCount}</span></div>}</div><button className={'lf-btn'+(canFulfill?' lf-primary':'')} disabled={!offered.length||!!r.offerUnavailable} onClick={()=>onMakeOffer(prefill)}>{tr('Make offer')}</button></article>}) : <div className="lf-empty"><h3>{tr('No community requests yet')}</h3><p>{tr('Requests from other traders will appear here.')}</p></div>}
  </section>}
 </section>;
}
