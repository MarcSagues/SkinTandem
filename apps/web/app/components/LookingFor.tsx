'use client';
import {tr,intl} from '../i18n';
import {money} from '../currency';
import Avatar from './Avatar';
import {Pic,Pics,Duo,SwapMark,EmptySwap,type Picture} from './Swap';
import {fuzzy,norm,useSkinSuggestions,SkinOptions,type CatalogItem} from './SkinPicker';
import {CardSkeleton,RowSkeleton} from './Skeleton';
import {CardHead,SkinImage,LocalModal,rarityStyle,type Item} from './Market';
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {sum,hasEstimate,estimateText,compareEstimate} from '../trade-view';
import {estimateTooltip} from '../api-types';
import './looking-for.css';
import {anyCategory,isSkinCategory,ITEM_CATEGORIES} from '../categories';
import {hasCondition,phasesOf,skinLabel,wantedLabel,bundlePrefill,type AlsoWant,type SkinOption} from '../request-target';
import {type Target,type DraftPrefill,broadTargets,targetName,targetOf,ownMatchPrefill,communityPrefill,filterCommunity} from '../request-target';

import {itemDetailText,type ItemDetails} from "../api-types";
export type LFItem=ItemDetails & {id:string;owner_id:string;title:string;category:string;wear:string;phase:string|null;price_minor:number;tradable:boolean;listed:boolean;reserved?:boolean;float?:number|string|null;price_known?:boolean;catalog_key?:string;source?:string;sampled_at?:string;price_source?:string|null;price_observed_at?:string|null;icon_path?:string|null;rarity_color?:string|null};
type Wear='FN'|'MW'|'FT'|'WW'|'BS';
type Request={id:string;owner_id:string;target_kind:'any'|'category'|'skin';target_category:string|null;target_title:string|null;wear:Wear|null;phase:string|null;max_float:number|string;tolerance:number;active:boolean;offered_asset_ids:string[];also_want?:AlsoWant[];target_icon?:string|null;target_rarity?:string|null;/** The conditions the wanted skin exists in. */target_wears?:string[]|null};
type CommunityRequest=Omit<Request,'offered_asset_ids'>&{owner_name:string;owner_avatar?:string|null;openRequest?:boolean;offeredAssets:LFItem[];canFulfill:boolean;fulfillAssetIds:string[];offerUnavailable?:boolean;fulfillAll?:boolean;fulfilledCount?:number;wantedCount?:number};
type Match=LFItem&{listing_id:string;owner_name:string;owner_avatar?:string|null;wanted_kind:string;wanted_category:string|null;wanted_title:string|null;wanted_min_minor:number|null;wanted_max_minor:number|null;deltaMinor:number;deltaPercentage:number;twoWayMatch:boolean};
type Bundle={ownerId:string;ownerName:string;items:Match[];valueMinor:number;deltaMinor:number;deltaPercentage:number;covered:number;wanted:number;complete:boolean;twoWayMatch:boolean};
type Matches={offeredValueMinor:number;openRequest?:boolean;matches:Match[];nearMatches:Match[];offerUnavailable?:boolean;valuationUnavailable?:boolean;bundles?:Bundle[];nearBundles?:Bundle[]};
type API=<T>(path:string,method?:string,body?:unknown)=>Promise<T>;
export type LookingForProps={actor:string;inventory:LFItem[];api:API;initialNewRequest?:boolean;onMakeOffer:(prefill:DraftPrefill)=>void;onRefresh?:()=>void|Promise<void>};
const wearLabels:Record<Wear,string>={FN:tr('Factory New'),MW:tr('Minimal Wear'),FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
const maxByWear:Record<Wear,number>={FN:.07,MW:.15,FT:.38,WW:.45,BS:1};
const minByWear:Record<Wear,number>={FN:0,MW:.07,FT:.15,WW:.38,BS:.45};
const WEARS=['FN','MW','FT','WW','BS'] as const;
/** A skin wanted in a condition it does not have, saved before S26-AW: nobody can ever answer it. */
const neverExists=(r:Pick<Request,'wear'|'max_float'|'target_wears'>)=>{const w=r.target_wears?.filter(x=>x in minByWear) as Wear[]|undefined;return !!w&&(w.length?r.wear?!w.includes(r.wear):minByWear[w[0]!]>0&&Number(r.max_float)<=minByWear[w[0]!]:!!r.wear)};
const available=(x:LFItem)=>x.tradable&&!x.reserved;
/** What a request wants, as pictures: the first skin (or a whole category) and the others wanted with it. */
type Wanting=Pick<Request,'target_kind'|'target_category'|'target_title'|'phase'|'also_want'>&{target_icon?:string|null;target_rarity?:string|null};
const isBroad=(r:Wanting)=>r.target_kind!=='skin';
function WantPics({r,size}:{r:Wanting;size?:'sm'|'md'|'lg'}){
 if(isBroad(r))return <span className="swap-pics"><Pic broad size={size} item={{title:targetName(r),category:r.target_category}}/></span>;
 return <Pics size={size} items={[{title:r.target_title??'',phase:r.phase,icon_path:r.target_icon,rarity_color:r.target_rarity},...(r.also_want??[]) as Picture[]]}/>;
}
const wantsText=(x:Match)=>x.wanted_kind==='open'?tr('Open to offers'):x.wanted_kind==='category'?anyCategory(x.wanted_category):x.wanted_kind==='item'?x.wanted_title||tr('Specific skin'):money(x.wanted_min_minor||0)+'–'+money(x.wanted_max_minor||0);
const priceHint=(x:LFItem)=>estimateTooltip(x);
const balanceText=(delta:number,pct?:number)=>(delta===0?tr('Even trade'):(delta>0?tr('In your favor +'):tr('In their favor '))+money(Math.abs(delta)))+(typeof pct==='number'&&Number.isFinite(pct)?' ('+(pct>0?'+':'')+pct.toLocaleString(intl,{maximumFractionDigits:1})+' %)':'');
/** The conditions of a request in one line. The tolerance only means something when there is a value to compare. */
const worn=(r:Wanting&{target_wears?:string[]|null})=>r.target_kind==='any'?false:r.target_kind==='category'?isSkinCategory(r.target_category):r.target_wears?r.target_wears.length>0:!!r.target_title?.includes('|');
const requestMeta=(r:Wanting&Pick<Request,'wear'|'tolerance'|'max_float'|'target_wears'>,priced=true)=>[r.wear?wearLabels[r.wear]:worn(r)?tr('Any condition'):null,Number(r.max_float)<1&&Number(r.max_float)!==(r.wear?maxByWear[r.wear]:1)?tr('Float ≤ ')+Number(r.max_float):null,priced?(r.tolerance===0?tr('same value'):tr('±{0} % in value',r.tolerance)):null].filter(Boolean).join(' · ');
type FormState={id?:string;target:Target;wear:Wear|null;maxFloat:string;phase:string|null;tolerance:number;offeredAssetIds:string[];alsoWant:AlsoWant[];icon?:string|null};
const freshForm=():FormState=>({target:{kind:'any'},wear:null,maxFloat:'1',phase:null,tolerance:10,offeredAssetIds:[],alsoWant:[]});
const MAX_ALSO_WANT=4;
const broadName=(t:Target)=>t.kind==='category'?anyCategory(t.category):tr('Any item');
function WearChips({value,wears,onChange,label}:{/** Only the conditions this skin exists in. */wears:readonly Wear[];value:Wear|null;onChange:(w:Wear|null)=>void;label:string}){
 return <div className="lf-chips" role="group" aria-label={label}><button type="button" className="lf-chip" aria-pressed={!value} onClick={()=>onChange(null)}>{tr('Any')}</button>{wears.map(w=><button type="button" className="lf-chip" key={w} aria-pressed={value===w} title={wearLabels[w]} aria-label={wearLabels[w]} onClick={()=>onChange(w)}>{w}</button>)}</div>;
}
/**
 * S25-A (Marc): one skin at a time. Search, pick it, choose its condition, accept; then it is one line and the step is gone until
 * "Add another skin". The condition is asked only for a specific weapon, knife or gloves that has one.
 */
/** The conditions a skin exists in: from the search, or asked for once. Every one of them while it is not known. */
function useWears(api:API|undefined,title:string|undefined,known:string[]|null|undefined):readonly Wear[]{
 const [asked,setAsked]=useState<{title:string;wears:string[]|null}|null>(null);
 useEffect(()=>{if(!api||!title||known!==undefined)return;let live=true;api<CatalogItem[]>('/catalog?q='+encodeURIComponent(title.slice(0,100))).then(rows=>{if(live)setAsked({title,wears:rows.find(x=>x.title.toLowerCase()===title.toLowerCase())?.wears??null})}).catch(()=>{});return()=>{live=false}},[api,title,known]);
 const list=known===undefined?(asked?.title===title?asked?.wears:null):known,real=WEARS.filter(w=>list?.includes(w));
 return real.length?real:WEARS;
}
type Prices=Record<string,number>;
const priced=new Map<string,Promise<Prices>>();
/** S26-BC (Marc): what a wanted skin is worth. In any condition, the cheapest one it exists in. Nothing while it is not known. */
function WantPrice({api,title,phase,wear}:{api?:API;title:string;phase:string|null;wear:Wear|null}){
 const key=title+'|'+(phase??''),[got,setGot]=useState<{key:string;prices:Prices}|null>(null);
 useEffect(()=>{if(!api)return;let live=true;
  let ask=priced.get(key);if(!ask){ask=api<Prices>('/catalog/prices?title='+encodeURIComponent(title)+(phase?'&phase='+encodeURIComponent(phase):''));priced.set(key,ask);ask.catch(()=>priced.delete(key));setTimeout(()=>priced.delete(key),600_000)}
  ask.then(prices=>{if(live)setGot({key,prices})},()=>{});return()=>{live=false}},[api,key,title,phase]);
 const prices=got?.key===key?got.prices:null,all=prices?Object.values(prices):[],value=prices?wear?prices[wear]:all.length?Math.min(...all):undefined:undefined;
 if(value===undefined)return null;
 return <span className="lf-price"><b>{!wear&&all.length>1?tr('from {0}',money(value)):money(value)}</b> <small>{tr('est.')}</small></span>;
}
type Wanted={wears?:string[]|null;title:string;phase:string|null;wear:Wear|null;maxFloat:string;icon?:string|null;category?:string|null};
function WantStep({api,catalog,first,start,onDone,onBroad,onCancel}:{api?:API;catalog:CatalogItem[];/** Broad requests ("any knife") only as the whole request. */first:boolean;start:Wanted|null;onDone:(x:Wanted)=>void;onBroad:(t:Target)=>void;onCancel?:()=>void}){
 const [query,setQuery]=useState(''),[skin,setSkin]=useState<Wanted|null>(start),[error,setError]=useState('');
 const wears=useWears(api,skin?.title,skin?.wears),picked=skin?.wear&&wears.includes(skin.wear)?skin.wear:null,lowest=minByWear[wears[0]!];
 const options=useSkinSuggestions(api,catalog,query);
 const pick=(x:SkinOption)=>{const next={title:x.title,phase:x.phase,wear:null,maxFloat:'1',icon:x.icon,category:x.category,wears:x.wears};setQuery('');if(hasCondition(x.title,x.category))setSkin(next);else onDone(next)};
 function accept(){if(!skin)return;const f=Number(skin.maxFloat.replace(',','.')||(picked?maxByWear[picked]:1));
  if(!Number.isFinite(f)||f<0||f>1){setError(tr('Maximum float must be between 0 and 1.'));return}
  if(!picked&&lowest>0&&f<=lowest){setError(tr('This skin does not exist with a float of {0} or less.',lowest));return}
  if(picked&&(f<minByWear[picked]||f>maxByWear[picked])){setError(tr('Condition and maximum float must agree.'));return}
  onDone({...skin,wear:picked,maxFloat:String(f)})}
 if(skin)return <div className="lf-step" role="group" aria-label={tr('Condition of {0}',skinLabel(skin.title,skin.phase))}>
  <div className="lf-step-skin"><Pic size="lg" item={{title:skin.title,phase:skin.phase,icon_path:skin.icon}}/><strong>{skinLabel(skin.title,skin.phase)}</strong><WantPrice api={api} title={skin.title} phase={skin.phase} wear={picked}/></div>
  <WearChips wears={wears} value={picked} label={tr('Condition')} onChange={wear=>{setError('');setSkin({...skin,wear,maxFloat:wear?String(maxByWear[wear]):'1'})}}/>
  {wears.length<WEARS.length&&<p className="lf-hint lf-only">{wears.length>1?tr('It only exists from {0} to {1}.',wearLabels[wears[0]!],wearLabels[wears.at(-1)!]):tr('It only exists in {0}.',wearLabels[wears[0]!])}</p>}
  {first&&<label className="lf-step-float">{tr('Maximum float')}<input className="input" inputMode="decimal" value={skin.maxFloat} onChange={e=>setSkin({...skin,maxFloat:e.target.value})}/></label>}
  {error&&<p role="alert" className="lf-error">{error}</p>}
  <div className="lf-step-actions"><button type="button" className="btn outline" onClick={()=>{if(start&&onCancel)onCancel();else setSkin(null)}}>{start?tr('Cancel'):tr('Back')}</button><button type="button" className="btn primary" onClick={accept}>{start?tr('Save'):tr('Add this skin')}</button></div>
 </div>;
 return <div className="lf-step">
  <div className="lf-step-search"><input id="lf-skin-search" className="input" autoFocus={!first} type="search" autoComplete="off" placeholder={tr('Search skin name…')} aria-label={first?tr('Search skin catalog'):tr('Search another wanted skin')} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();if(e.key==='Escape'){if(query)setQuery('');else onCancel?.()}}}/>{onCancel&&<button type="button" className="btn outline" onClick={onCancel}>{tr('Cancel')}</button>}</div>
  {query.trim()?<SkinOptions options={options} label={tr('Skin suggestions')} empty={tr('No skins found. Check the spelling.')} onPick={pick}/>
   :first&&<div className="lf-chips" role="group" aria-label={tr('Flexible request targets')}>{broadTargets.map(x=><button type="button" key={x.label} className="lf-chip" onClick={()=>onBroad(x.target)}>{x.label}</button>)}</div>}
 </div>;
}
function RequestForm({initial,inventory,catalog,api,onClose,onSave,busy}:{initial:FormState;inventory:LFItem[];catalog:CatalogItem[];api?:API;onClose:()=>void;onSave:(form:FormState)=>Promise<void>;busy:boolean}){
 const [form,setForm]=useState(initial),[inventoryQuery,setInventoryQuery]=useState(''),[sort,setSort]=useState<'name'|'price'>('price'),[validation,setValidation]=useState('');
 // The first skin carries the request's own condition; the others go in alsoWant.
 const [wanted,setWanted]=useState<Wanted[]>(()=>initial.target.kind==='skin'?[{title:initial.target.title,phase:initial.phase,wear:initial.wear,maxFloat:initial.maxFloat,icon:initial.icon},...initial.alsoWant.map(x=>({title:x.title,phase:x.phase,wear:(x.wear??null) as Wear|null,maxFloat:'1',icon:(x as Picture).icon_path}))]:[]);
 const [broad,setBroad]=useState<Target|null>(initial.id&&initial.target.kind!=='skin'?initial.target:null);
 const [step,setStep]=useState<number|'new'|null>(initial.id?null:'new');
 const box=useRef<HTMLElement>(null);
 useEffect(()=>{box.current?.scrollIntoView({block:'nearest'})},[]);
 const chosen=inventory.filter(x=>form.offeredAssetIds.includes(x.id)&&available(x)),selectedIds=chosen.map(x=>x.id),total=sum(chosen),many=wanted.length>1;
 const items=inventory.filter(x=>fuzzy(inventoryQuery,x.title)).sort((a,b)=>Number(available(b))-Number(available(a))||(sort==='name'?a.title.localeCompare(b.title):compareEstimate(a,b,true)));
 const categoryOf=(x:Wanted)=>x.category??catalog.find(c=>c.title===x.title)?.category;
 const drop=(i:number)=>{const next=wanted.filter((_,j)=>j!==i);setWanted(next);setStep(next.length?null:'new')};
 async function submit(e:FormEvent){
  e.preventDefault();setValidation('');
  if(step!==null&&(wanted.length||broad)){setValidation(tr('Finish the skin you are adding, or cancel it.'));return}
  const [main,...rest]=wanted;
  if(!main&&!broad){setValidation(tr('Choose what you want.'));return}
  const phase=main&&phasesOf(main.title).includes(main.phase||'')?main.phase:null;
  try{await onSave({...form,offeredAssetIds:selectedIds,target:main?{kind:'skin',title:main.title}:broad!,wear:main?.wear??null,maxFloat:main?.maxFloat??'1',phase,alsoWant:rest.map(x=>({title:x.title,phase:x.phase,wear:x.wear}))})}catch(e){setValidation(e instanceof Error?e.message:tr('Could not save request'))}
 }
 return <section ref={box} className="lf-composer" aria-label={form.id?tr('Edit request'):tr('New request')}>
  <div className="lf-composer-head"><h2>{form.id?tr('Edit request'):tr('New request')}</h2><button className="iconbtn" aria-label={tr('Close form')} type="button" onClick={onClose}>×</button></div>
  <form onSubmit={submit}>
   <div className="lf-composer-sides">
    <div className="panel lf-side-panel">
     <h3>{tr('You want')}</h3>
     {broad?<div className="lf-wanted"><Pic size="md" broad item={{title:broadName(broad),category:broad.kind==='category'?broad.category:null}}/><strong>{broadName(broad)}</strong><button type="button" className="iconbtn" aria-label={tr('Remove ')+broadName(broad)} onClick={()=>{setBroad(null);setStep('new')}}>×</button></div>
      :wanted.map((x,i)=>{const can=hasCondition(x.title,categoryOf(x))||!!x.wear,label=skinLabel(x.title,x.phase);
       return step===i?<WantStep key={'e'+i} api={api} catalog={catalog} first={i===0} start={x} onBroad={()=>{}} onCancel={()=>setStep(null)} onDone={v=>{setWanted(w=>w.map((o,j)=>j===i?v:o));setStep(null)}}/>
       :<div className="lf-wanted" key={i+label}><Pic size="md" item={{title:x.title,phase:x.phase,icon_path:x.icon}}/><span><strong>{label}</strong>{can&&<button type="button" className="textbtn" disabled={step!==null} aria-label={tr('Change the condition of {0}',label)} onClick={()=>setStep(i)}>{x.wear?wearLabels[x.wear]:tr('Any condition')}{Number(x.maxFloat)<(x.wear?maxByWear[x.wear]:1)?' · '+tr('Float ≤ ')+x.maxFloat:''}</button>}<WantPrice api={api} title={x.title} phase={x.phase} wear={x.wear}/></span><button type="button" className="iconbtn" aria-label={tr('Remove ')+label} onClick={()=>drop(i)}>×</button></div>})}
     {step==='new'?<WantStep key="new" api={api} catalog={catalog} first={!wanted.length} start={null} onBroad={t=>{setBroad(t);setStep(null);setValidation('')}} onCancel={wanted.length?()=>setStep(null):undefined} onDone={x=>{setWanted(w=>[...w,x].slice(0,MAX_ALSO_WANT+1));setStep(null);setValidation('')}}/>
      :!broad&&step===null&&wanted.length<=MAX_ALSO_WANT&&<button type="button" className="btn outline lf-add-skin" onClick={()=>setStep('new')}>{tr('+ Add another skin')}</button>}
    </div>
    <div className="panel lf-side-panel">
     <h3>{tr('You offer')} <small>{tr('(optional)')}</small></h3>
     <div className="lf-picker-tools"><input className="input" aria-label={tr('Search offered items')} placeholder={tr('Search your inventory')} type="search" value={inventoryQuery} onChange={e=>setInventoryQuery(e.target.value)}/><select className="select" aria-label={tr('Sort offered items')} value={sort} onChange={e=>setSort(e.target.value as 'name'|'price')}><option value="price">{tr('Highest value')}</option><option value="name">{tr('Name')}</option></select></div>
     <div className="lf-picker">{items.length?items.map(x=>{const checked=selectedIds.includes(x.id),can=available(x);return <label key={x.id} className={'lf-item-option'+(checked?' lf-picked':'')+(can?'':' lf-locked')} title={x.title+' · '+itemDetailText(x)}><input type="checkbox" checked={checked} disabled={!can||(!checked&&selectedIds.length>=20)} onChange={()=>setForm(f=>({...f,offeredAssetIds:checked?selectedIds.filter(id=>id!==x.id):[...selectedIds,x.id]}))}/><Pic item={x}/><strong>{x.title}</strong><small>{can?[x.wear in wearLabels?x.wear:null,x.phase].filter(Boolean).join(' · ')||'\u00a0':x.reserved?tr('Reserved in agreement'):tr('Trade locked')}</small><span title={priceHint(x)}>{estimateText(hasEstimate(x)?x.price_minor:null)}</span></label>}):<p className="lf-hint">{tr('No skins in your inventory match this search.')}</p>}</div>
    </div>
   </div>
   <div className="lf-composer-foot">
    <div className="lf-estimate" aria-live="polite">{chosen.length>0&&<Pics size="sm" items={chosen}/>}<div><strong>{selectedIds.length?(total===null?tr('Price estimates unavailable'):money(total)+tr(' offered')):tr('Open to offers')}</strong>{selectedIds.length>0&&<small>{selectedIds.length&&total===null?tr('Value matching requires prices for every offered skin.'):total!==null&&(many?tr('Matches traders whose {0} skins together are worth {1}–{2}',wanted.length,money(Math.round(total*(1-form.tolerance/100))),money(Math.round(total*(1+form.tolerance/100)))):tr('Matches listings worth ')+money(Math.round(total*(1-form.tolerance/100)))+'–'+money(Math.round(total*(1+form.tolerance/100))))}</small>}</div></div>
    {selectedIds.length>0&&<label className="lf-tolerance"><span>{tr('Difference in value you accept')} <output>±{form.tolerance} %</output></span><input type="range" min={0} max={100} step={1} value={form.tolerance} aria-label={tr('Difference in value you accept')+' (%)'} onChange={e=>setForm(f=>({...f,tolerance:Number(e.target.value)}))}/></label>}
    {validation&&<p role="alert" className="lf-error">{validation}</p>}
    <div className="lf-form-actions"><button type="button" className="btn outline" onClick={onClose}>{tr('Cancel')}</button><button type="submit" className="btn primary" disabled={busy}>{busy?tr('Saving…'):tr('Save request')}</button></div>
   </div>
  </form>
 </section>;
}
export default function LookingFor({actor,inventory,api,onMakeOffer,onRefresh,initialNewRequest=false}:LookingForProps){
 const [view,setView]=useState<'own'|'community'>('own'),[requests,setRequests]=useState<Request[]>([]),[community,setCommunity]=useState<CommunityRequest[]>([]),[catalogRows,setCatalogRows]=useState<CatalogItem[]>([]),[selectedId,setSelectedId]=useState<string|null>(null),[matches,setMatches]=useState<Matches|null>(null),[matchLoading,setMatchLoading]=useState(false),[form,setForm]=useState<FormState|null>(initialNewRequest?freshForm():null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dismissed,setDismissed]=useState<Record<string,string[]>>({}),[reload,setReload]=useState(0),[formVersion,setFormVersion]=useState(0),[deleting,setDeleting]=useState<Request|null>(null),[allRequests,setAllRequests]=useState(false);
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
 function edit(r:Request){setFormVersion(v=>v+1);setForm({id:r.id,target:targetOf(r),wear:r.wear,phase:r.phase,maxFloat:String(Number(r.max_float)),tolerance:r.tolerance,offeredAssetIds:r.offered_asset_ids,alsoWant:(r.also_want??[]).map(x=>({...x})),icon:r.target_icon})}
 async function save(values:FormState){setBusy(true);setError('');try{const row=await api<{id:string}>(values.id?'/requests/'+encodeURIComponent(values.id):'/requests',values.id?'PATCH':'POST',{target:values.target,offeredAssetIds:values.offeredAssetIds,wear:values.wear,phase:values.phase,maxFloat:Number(values.maxFloat),tolerance:values.tolerance,alsoWant:values.alsoWant.map(x=>({title:x.title,phase:x.phase,wear:x.wear}))});setSelectedId(row.id);setForm(null);setView('own');setDismissed(d=>({...d,[row.id]:[]}));await refresh();setReload(x=>x+1);await onRefresh?.()}finally{setBusy(false)}}
 async function pause(r:Request){setBusy(true);setError('');try{await api('/requests/'+encodeURIComponent(r.id)+'/active','PATCH',{active:!r.active});await refresh();setReload(x=>x+1);await onRefresh?.()}catch(e){setError(e instanceof Error?e.message:tr('Could not update request'))}finally{setBusy(false)}}
 async function remove(r:Request){setBusy(true);setError('');try{await api('/requests/'+encodeURIComponent(r.id),'DELETE');setDeleting(null);await refresh();setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:tr('Could not update request'))}finally{setBusy(false)}}
 /** One click from "nothing found" to a wider search: same skin, any condition. */
 async function widen(r:Request){setBusy(true);setError('');try{await api('/requests/'+encodeURIComponent(r.id),'PATCH',{target:targetOf(r),offeredAssetIds:r.offered_asset_ids,wear:null,phase:r.phase,maxFloat:1,tolerance:r.tolerance,alsoWant:(r.also_want??[]).map(x=>({title:x.title,phase:x.phase,wear:x.wear}))});await refresh();setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:tr('Could not update request'))}finally{setBusy(false)}}
 /** The difference in value is chosen where its effect is seen, and saved with the request. */
 async function accept(r:Request,tolerance:number){if(tolerance===r.tolerance)return;setBusy(true);setError('');try{await api('/requests/'+encodeURIComponent(r.id),'PATCH',{target:targetOf(r),offeredAssetIds:r.offered_asset_ids,wear:r.wear,phase:r.phase,maxFloat:Number(r.max_float),tolerance,alsoWant:(r.also_want??[]).map(x=>({title:x.title,phase:x.phase,wear:x.wear}))});await refresh();setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:tr('Could not update request'))}finally{setBusy(false)}}
 const differences=[...new Set([5,10,25,50,100,...(activeRequest?[activeRequest.tolerance]:[])])].sort((a,b)=>a-b);
 const offeredIds=activeRequest?.offered_asset_ids.filter(id=>inventory.some(x=>x.id===id&&available(x)))||[];
 const shown=matches?.matches.filter(x=>!(dismissed[activeId||'']||[]).includes(x.id))||[],near=matches?.nearMatches.filter(x=>!(dismissed[activeId||'']||[]).includes(x.id))||[];
 const bundles=matches?.bundles??[],nearB=matches?.nearBundles??[],open=!!matches?.openRequest;
 const found=(matches?.matches.length??0)+bundles.length,nearCount=(matches?.nearMatches.length??0)+nearB.length;
 const cantOffer=(!offeredIds.length&&!open)||!!matches?.offerUnavailable;
 const delta=(minor:number,pct:number)=>!open&&<small className={'lf-delta'+(minor>0?' lf-positive':minor<0?' lf-negative':'')}>{balanceText(minor,pct)}</small>;
 function bundleCard(b:Bundle,outside=false){return <article className="panel lf-bundle" key={b.ownerId}>
  <Pics size="lg" items={b.items}/>
  <div className="lf-bundle-info"><strong>{b.items.map(x=>skinLabel(x.title,x.phase)).join(' + ')}</strong><small>{b.ownerName} · {tr('{0} of {1} skins',b.covered,b.wanted)}{b.twoWayMatch?' · '+tr('2-way match'):''}</small></div>
  <div className="lf-bundle-price"><strong>{money(b.valueMinor)}</strong>{delta(b.deltaMinor,b.deltaPercentage)}</div>
  {<button className={'btn'+(outside&&!b.complete?'':' primary')} disabled={(!outside||b.complete)&&cantOffer} onClick={()=>onMakeOffer(bundlePrefill(b,offeredIds,inventory))}>{!b.complete?(b.covered===1?tr('Offer for this one'):tr('Offer for these')):tr('Make offer')}</button>}
 </article>}
 function hide(id:string){if(activeId)setDismissed(d=>({...d,[activeId]:[...(d[activeId]||[]),id]}))}
 function matchCard(x:Match){return <article className="item market-card lf-card" key={x.id} style={rarityStyle(x)}>
  <button className="lf-dismiss" aria-label={tr('Dismiss ')+x.title} title={tr('Dismiss match')} onClick={()=>hide(x.id)}>×</button>
  <CardHead item={x as unknown as Item}/>
  <div className="itemvisual"><SkinImage item={x as unknown as Item}/></div>
  <div className="itembody"><strong className="price" title={priceHint(x)}>{estimateText(hasEstimate(x)?x.price_minor:null)}</strong>{delta(x.deltaMinor,x.deltaPercentage)}
   <small>{x.float!=null?Number(x.float).toFixed(6):'\u00a0'}</small><small className="lf-card-wants">{x.twoWayMatch?<b className="lf-positive">{tr('✓ Wants what you offer')}</b>:<>{tr('Wants:')} {wantsText(x)}</>}</small></div>
  <div className="lf-card-foot"><span><Avatar name={x.owner_name} hash={x.owner_avatar}/>{x.owner_name}</span><button className="btn sm primary" disabled={cantOffer} onClick={()=>onMakeOffer(ownMatchPrefill(x,offeredIds,inventory))}>{tr('Make offer')}</button></div>
 </article>}
 const offeredOf=(r:Request)=>inventory.filter(x=>r.offered_asset_ids.includes(x.id)&&available(x));
 const missing=(r:Request)=>offeredOf(r).length!==r.offered_asset_ids.length;
 function give(r:Request,size?:'sm'|'md'|'lg'){const o=offeredOf(r);return r.offered_asset_ids.length?<Pics size={size} max={size==='sm'?2:4} items={o}/>:<span className="swap-pics"><span className={'swap-pic swap-open swap-pic-'+(size??'md')} aria-hidden="true">+</span></span>}
 const actions=(r:Request)=><div className="lf-hero-actions"><button type="button" className="btn sm" onClick={()=>edit(r)}>{tr('Edit')}</button><button type="button" className="btn sm outline" disabled={busy} onClick={()=>void pause(r)}>{r.active?tr('Pause'):tr('Resume')}</button><button type="button" className="btn sm outline" disabled={busy} onClick={()=>setDeleting(r)}>{tr('Delete')}</button></div>;
 /** What you give, in one line: the first skin, how many more and what they are worth. */
 const giveText=(r:Request)=>{if(!r.offered_asset_ids.length)return tr('Open to offers');if(missing(r))return tr('Offered items unavailable');const o=offeredOf(r);return tr('You give {0}',estimateText(sum(o))+' · '+o[0]!.title+(o.length>1?' +'+(o.length-1):''))};
 function results(r:Request){
  if(matchLoading||!matches)return <CardSkeleton count={4} label={tr('Finding matches…')}/>;
  if(!r.active)return <div className="lf-note"><h3>{tr('Request paused')}</h3><p>{tr('Nobody sees it and it finds nothing until you resume it.')}</p><button className="btn" disabled={busy} onClick={()=>void pause(r)}>{tr('Resume request')}</button></div>;
  if(matches.offerUnavailable)return <div className="lf-note"><h3>{tr('Offered items unavailable')}</h3><p>{tr('Update your request to use available skins.')}</p><button className="btn" onClick={()=>edit(r)}>{tr('Adjust request')}</button></div>;
  if(matches.valuationUnavailable)return <div className="lf-note"><h3>{tr('Price estimates unavailable')}</h3><p>{tr('You can still negotiate manually from the Market or Community requests.')}</p></div>;
  const strict=!!r.wear||Number(r.max_float)<1,hidden=dismissed[r.id]?.length||0,none=!shown.length&&!near.length&&!bundles.length&&!nearB.length;
  return <>
   {bundles.length>0&&<div className="lf-bundles">{bundles.map(b=>bundleCard(b))}</div>}
   {nearB.length>0&&<><h3 className="lf-group">{bundles.length?tr('They have part of it, or the value is further apart'):tr('Nobody has all of it for a similar value. These come closest.')}</h3><div className="lf-bundles">{nearB.map(b=>bundleCard(b,true))}</div></>}
   {shown.length>0&&<div className="lf-cards">{shown.map(x=>matchCard(x))}</div>}
   {near.length>0&&<><h3 className="lf-group">{shown.length?tr('Also, with more difference in value'):tr('None is worth about the same as your {0}. These come closest.',money(matches.offeredValueMinor))}</h3><div className="lf-cards">{near.map(x=>matchCard(x))}</div></>}
   {none&&!hidden&&<div className="lf-note"><h3>{tr('Nobody has it listed right now')}</h3><p>{tr('Your request is public: a trader who has it can send you an offer. New listings will appear here.')}</p>{strict&&<button className="btn" disabled={busy} onClick={()=>void widen(r)}>{tr('Search in any condition')}</button>}</div>}
   {hidden>0&&<button className="textbtn lf-restore" onClick={()=>setDismissed(d=>({...d,[r.id]:[]}))}>{tr('Restore dismissed listings')}</button>}
  </>;
 }
 const ordered=useMemo(()=>[...shownCommunity].sort((a,b)=>Number(communityPrefill(b,inventory).canFulfill)-Number(communityPrefill(a,inventory).canFulfill)),[shownCommunity,inventory]);
 function communityCard(r:CommunityRequest){const offered=r.offeredAssets,total=sum(offered),{canFulfill,prefill}=communityPrefill(r,inventory);
  return <article className={'panel lf-ticket'+(canFulfill?' lf-can':'')} key={r.id}>
   <header><Avatar name={r.owner_name} hash={r.owner_avatar}/><strong>{r.owner_name}</strong>{canFulfill?<span className="lf-tag">{tr('You can fulfill this')}</span>:(r.wantedCount??1)>1&&(r.fulfilledCount??0)>0&&<span className="lf-tag lf-tag-soft">{tr('You have {0} of {1}',r.fulfilledCount,r.wantedCount)}</span>}</header>
   <Duo quiet={!canFulfill} give={{label:tr('Wants'),pics:<WantPics r={r}/>,title:wantedLabel(r),note:requestMeta(r,!r.openRequest)}}
    get={r.openRequest?{label:tr('Offers'),pics:<span className="swap-pics"><span className="swap-pic swap-open swap-pic-md" aria-hidden="true">+</span></span>,title:tr('Open to offers'),note:tr('Ask for what you want in return')}:{label:tr('Offers'),pics:<Pics items={offered}/>,title:r.offerUnavailable?tr('Offered items unavailable'):total===null?tr('Price unavailable'):money(total),note:offered.map(x=>x.title).join(' + ')||tr('No available items')}}/>
   <button className={'btn'+(canFulfill?' primary':'')} disabled={!!r.offerUnavailable} onClick={()=>onMakeOffer(prefill)}>{tr('Make offer')}</button>
  </article>}
 return <section className="lf-page" aria-label={tr('Looking for')}>
  <h1 className="sr-only">{tr('Looking for')}</h1>
  {error&&<div className="lf-error" role="alert">{error} <button className="textbtn" onClick={()=>void refresh().then(()=>{setReload(x=>x+1);setError('')}).catch(e=>setError(String(e)))}>{tr('Try again')}</button></div>}
  {form?<RequestForm key={(form.id||'new')+'-'+formVersion} initial={form} inventory={inventory} catalog={catalog} api={api} busy={busy} onClose={()=>setForm(null)} onSave={save}/>:<>
  <div className="pagebar"><div className="segment lf-tabs" aria-label={tr('Request views')}><button className={view==='own'?'active':''} aria-pressed={view==='own'} onClick={()=>setView('own')}>{tr('My requests')} <span>{requests.length}</span></button><button className={view==='community'?'active':''} aria-pressed={view==='community'} onClick={()=>setView('community')}>{tr('Community requests')} <span>{community.length}</span></button></div>{(view==='community'||requests.length>0)&&<button className="btn primary" onClick={newRequest}>{tr('New request')}</button>}</div>
  {loading?<RowSkeleton label={tr('Loading requests…')}/>:view==='own'?(!requests.length||!activeRequest?<EmptySwap title={tr('What are you looking for?')}><p>{tr('Pick a skin and, if you want, what you give for it. You will see who has it, and traders who have it can write to you.')}</p><button className="btn primary" onClick={newRequest}>{tr('New request')}</button></EmptySwap>:<div className="lf-own">
   <nav className="lf-list" aria-label={tr('My requests')}>{(allRequests?requests:requests.filter((r,i)=>i<5||r.id===activeId)).map(r=>{const current=r.id===activeId;return <div key={r.id} className={'lf-entry'+(current?' active':'')+(r.active?'':' lf-paused')}>
    <button type="button" className={'lf-row'+(current?' active':'')} aria-current={current||undefined} onClick={()=>setSelectedId(r.id)}><span className="lf-row-pics">{give(r,'sm')}<SwapMark/><WantPics r={r} size="sm"/></span><span><strong>{wantedLabel(r)}</strong><small>{!r.active?tr('Paused'):giveText(r)}</small></span></button>
    {current&&<div className="lf-entry-more"><small>{requestMeta(r,false)}</small>{actions(r)}</div>}</div>})}
    {requests.length>5&&<button type="button" className="textbtn lf-all" onClick={()=>setAllRequests(x=>!x)}>{allRequests?tr('Show fewer'):tr('Show all ({0})',requests.length)}</button>}</nav>
   <div className="lf-open">
    <section className="lf-hero">
     <Duo give={{label:tr('You offer'),pics:give(activeRequest,'lg'),title:activeRequest.offered_asset_ids.length?estimateText(missing(activeRequest)?null:sum(offeredOf(activeRequest))):tr('Open to offers'),note:activeRequest.offered_asset_ids.length?offeredOf(activeRequest).map(x=>x.title).join(' + ')||tr('Offered items unavailable'):tr('Traders tell you what they want')}}
      get={{label:tr('You want'),pics:<WantPics r={activeRequest} size="lg"/>,title:wantedLabel(activeRequest),note:requestMeta(activeRequest,!!activeRequest.offered_asset_ids.length)}}/>
     {actions(activeRequest)}</section>
    <div className="lf-results-head"><h2>{targetOf(activeRequest).kind==='any'?tr('What you can get'):tr('Who has it')}</h2>{matches&&!matchLoading&&activeRequest.active&&!open&&!matches.offerUnavailable&&!matches.valuationUnavailable&&(found>0||nearCount>0)&&<div className="lf-accept" role="group" aria-label={tr('Difference in value you accept')}><span>{tr('Difference in value you accept')}</span>{differences.map(n=><button key={n} type="button" className="lf-chip" aria-pressed={activeRequest.tolerance===n} disabled={busy} onClick={()=>void accept(activeRequest,n)}>{n===0?tr('No difference'):'±'+n+'\u00a0%'}</button>)}<select className="select" aria-label={tr('Difference in value you accept')} value={activeRequest.tolerance} disabled={busy} onChange={e=>void accept(activeRequest,Number(e.target.value))}>{differences.map(n=><option key={n} value={n}>{n===0?tr('Same value'):tr('Value ±{0} %',n)}</option>)}</select></div>}</div>
    {neverExists(activeRequest)?<div className="lf-note"><h3>{tr('This skin does not exist in that condition')}</h3><p>{tr('Nobody can have it. Choose one it does exist in.')}</p><button className="btn" onClick={()=>edit(activeRequest)}>{tr('Edit request')}</button></div>:results(activeRequest)}
   </div></div>):<>
   {community.length>0&&<div className="lf-filters" role="search"><label className="search"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" aria-label={tr('Search community requests')} placeholder={tr('Search a skin, weapon or trader')} value={cQuery} onChange={e=>setCQuery(e.target.value)}/></label>{communityCategories.length>1&&<select className="select" aria-label={tr('Wanted type')} value={cCategory} onChange={e=>setCCategory(e.target.value)}><option value="all">{tr('Any type')}</option>{communityCategories.map(c=><option key={c} value={c}>{ITEM_CATEGORIES.find(x=>x.id===c)?.name??c}</option>)}</select>}<label className="lf-check"><input type="checkbox" checked={cFulfill} onChange={e=>setCFulfill(e.target.checked)}/>{tr('Only ones I can fulfill')}</label></div>}
   {ordered.length?<div className="lf-tickets">{ordered.map(communityCard)}</div>:community.length?<div className="lf-note"><h3>{tr('No requests match')}</h3><button className="btn" onClick={()=>{setCQuery('');setCFulfill(false);setCCategory('all')}}>{tr('Clear filters')}</button></div>:<EmptySwap title={tr('No community requests yet')}><p>{tr('Requests from other traders will appear here.')}</p></EmptySwap>}
  </>}</>}
  {deleting&&<LocalModal title={tr('Delete this request?')} onClose={()=>!busy&&setDeleting(null)} footer={<><button className="btn outline" disabled={busy} onClick={()=>setDeleting(null)}>{tr('Cancel')}</button><button className="btn danger" disabled={busy} onClick={()=>void remove(deleting)}>{tr('Delete')}</button></>}><p>{wantedLabel(deleting)}</p><p className="muted">{tr('Offers you already sent are not affected.')}</p></LocalModal>}
 </section>;
}
