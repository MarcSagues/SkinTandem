'use client';
// S25-A (Marc: "the pop-up is very ugly"): list many skins at once. First what you ask for in total, one row of margins, and the
// skins with their picture and price. Leaving things out and the minimum are under "More options".
import {tr} from '../i18n';
import {useMemo,useState} from 'react';
import './bulk-list.css';
import {type Item,money,LocalModal} from './Market';
import {Pic} from './Swap';
import {useMore} from '../use-more';
import {DEFAULT_MARGIN_PCT} from '../listing-terms';
import {bulkPreview,bulkResultText,bulkSelection,bulkCategories} from '../bulk-list';
import {currencySymbol,toEuroCents} from '../currency';
import {ITEM_CATEGORIES} from '../categories';
import type {Api} from '../api-types';
import type {ListingDefaults} from './Settings';

const MARGINS=[5,8,12,20];
const signed=(n:number)=>(n>0?'+':n<0?'−':'')+Math.abs(n)+' %';
export function BulkList({items,api,onClose,onDone,defaults}:{items:Item[];api:Api;onClose:()=>void;onDone:(message:string)=>void;defaults?:ListingDefaults}){
 // S06-A: starts from the account defaults (Settings).
 const start=defaults?.defaultMarginPct??DEFAULT_MARGIN_PCT;
 // S26-F (Marc): your own margin goes first, from 0 % and up to you; the others are shortcuts.
 const [preset,setPreset]=useState<number|null>(MARGINS.includes(start)?start:null),[own,setOwn]=useState(preset===null?String(start):'0'),margin=preset===null?own:String(preset),[discount,setDiscount]=useState(defaults?.defaultMaxDiscountPct!=null?String(defaults.defaultMaxDiscountPct):''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const m=Number(margin.replace(',','.')),d=discount.trim()===''?null:Number(discount.replace(',','.'));
 const valid=margin.trim()!==''&&Number.isFinite(m)&&m>=-90&&m<=500&&(d===null||(Number.isFinite(d)&&d>=0&&d<=95));
 const [skipCategories,setSkipCategories]=useState<string[]>([]),[skipUnpriced,setSkipUnpriced]=useState(false),[minText,setMinText]=useState(''),[skipIds,setSkipIds]=useState<string[]>([]);
 const minEstimate=toEuroCents(minText),minValid=minEstimate!==undefined;
 const sel=useMemo(()=>bulkSelection(items,{skipCategories,skipUnpriced,minEstimateMinor:minValid?minEstimate:null,skipIds}),[items,skipCategories,skipUnpriced,minEstimate,minValid,skipIds]);
 const reasons=useMemo(()=>new Map(sel.skipped.map(x=>[x.item.id,x.reason])),[sel]);
 const types=useMemo(()=>bulkCategories(items),[items]);
 const chosen=sel.included,n=chosen.length;
 const preview=useMemo(()=>bulkPreview(items,valid?m:DEFAULT_MARGIN_PCT,valid?d:null),[items,valid,m,d]);
 const rows=useMemo(()=>new Map(preview.rows.map(r=>[r.id,r])),[preview]),p=bulkPreview(chosen,valid?m:DEFAULT_MARGIN_PCT,valid?d:null);
 const estimate=p.rows.reduce((a,r)=>a+(r.estimate??0),0);
 const typeName=(id:string)=>ITEM_CATEGORIES.find(c=>c.id===id)?.name??id;
 const toggle=(id:string)=>setSkipIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 const more=useMore(items.length,40,items);
 async function confirm(){
  if(!valid||!minValid||busy||!n)return;setBusy(true);setError('');
  try{const r=await api<{listed:string[];skipped:{assetId:string;code:string}[]}>('/listings/bulk','POST',{assetIds:chosen.map(x=>x.id),marginPct:m,maxDiscountPct:d,wants:{kind:'open'}});onDone(bulkResultText(r))}
  catch(e){setError(e instanceof Error?e.message:tr('Could not list these skins'))}finally{setBusy(false)}
 }
 return <LocalModal title={n===1?tr('List 1 skin'):tr('List {0} skins',n)} onClose={()=>{if(!busy)onClose()}} footer={<><button className="btn" onClick={onClose} disabled={busy}>{tr('Cancel')}</button><button className="btn primary bulk-go" onClick={()=>void confirm()} disabled={busy||!valid||!minValid||!n}>{busy?tr('Listing…'):tr('List {0}',n)}</button></>}>
  <div className="bulk">
   <div className="bulk-hero" aria-live="polite"><small>{tr('You ask for')}</small><strong>{money(p.totalAsking)}</strong><span>{tr('Estimate {0}',money(estimate))}{valid&&m!==0?<b className={m>0?'up':'down'}>{signed(m)}</b>:null}</span></div>
   <div className="bulk-margins" role="group" aria-label={tr('Asking margin (%)')}><label className={preset===null?'on':undefined}><span>{tr('Custom')}</span><span className="bulk-own"><input inputMode="text" aria-label={tr('Your own margin (%)')} value={own} onFocus={e=>{setPreset(null);e.target.select()}} onChange={e=>setOwn(e.target.value)}/>%</span></label>
    {MARGINS.map(x=><button type="button" key={x} aria-pressed={preset===x} onClick={()=>setPreset(x)}>{signed(x)}</button>)}</div>
   {!valid&&<div className="mi-feedback red" role="alert">{tr('Margin must be between −90 % and 500 %, and the discount between 0 % and 95 % (or empty).')}</div>}
   <ul className="bulk-rows" aria-label={tr('Listing preview')}>{items.slice(0,more.shown).map(x=>{const r=rows.get(x.id)!,why=reasons.get(x.id),byHand=why==='unticked';
    return <li key={x.id} className={why?'off':undefined}><Pic size="sm" item={x}/><span className="bulk-name"><b>{x.title}</b><small>{[x.wear,x.phase].filter(Boolean).join(' · ')||typeName(x.category)}</small></span>
     <span className="bulk-price"><b>{r.asking===null?tr('No price yet'):money(r.asking)}</b><small>{r.estimate===null?'':money(r.estimate)}</small></span>
     <button type="button" className="iconbtn" disabled={!!why&&!byHand} aria-label={(why?tr('List {0}',x.title):tr('Leave out {0}',x.title))} title={why?tr('Put back'):tr('Leave out')} onClick={()=>toggle(x.id)}>{why?'+':'×'}</button></li>})}{more.shown<items.length&&<li ref={more.ref} className="more-mark" aria-hidden="true"/>}</ul>
   <details className="bulk-more"><summary>{tr('More options')}</summary><div>
    <label className="bulk-line"><span>{tr('Largest discount you accept')}</span><span className="bulk-pct"><input className="input" inputMode="decimal" placeholder={tr('No minimum')} aria-label={tr('Maximum discount (%)')} value={discount} onChange={e=>setDiscount(e.target.value)}/>%</span></label>
    <label className="bulk-line"><span>{tr('Leave out skins worth less than')}</span><span className="bulk-pct"><input className="input" inputMode="decimal" placeholder="0" aria-label={tr('Leave out skins worth less than')} value={minText} onChange={e=>setMinText(e.target.value)}/>{currencySymbol}</span></label>
    {!minValid&&<div className="mi-feedback red" role="alert">{tr('Enter an amount, for example 1.50.')}</div>}
    <label className="bulk-line"><span>{tr('Leave out skins without a price')}</span><input type="checkbox" checked={skipUnpriced} onChange={e=>setSkipUnpriced(e.target.checked)}/></label>
    {types.length>1&&<div className="bulk-types" role="group" aria-label={tr('Skip items')}>{types.map(t=>{const off=skipCategories.includes(t.id);return <button type="button" key={t.id} className={off?'off':''} aria-pressed={!off} onClick={()=>setSkipCategories(old=>off?old.filter(x=>x!==t.id):[...old,t.id])}>{typeName(t.id)} {t.count}</button>})}</div>}
   </div></details>
   {error&&<div className="mi-feedback red" role="alert">{error}</div>}
  </div>
 </LocalModal>;
}
