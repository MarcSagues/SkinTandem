'use client';
// S25-A (Marc: "the pop-up is very ugly"): list many skins at once. First what you ask for in total, one row of margins, and the
// skins with their picture and price.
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
/** S26-F: `edit` changes skins already on the Market; whatever is not touched stays as each one had it. */
export function BulkList({edit=false,items:picked,api,onClose,onDone,defaults}:{edit?:boolean;items:Item[];api:Api;onClose:()=>void;onDone:(message:string)=>void;defaults?:ListingDefaults}){
 // The dearest first: it is what you want to check.
 const items=useMemo(()=>[...picked].sort((a,b)=>b.price_minor-a.price_minor||a.title.localeCompare(b.title)),[picked]);
 // S06-A: starts from the account defaults (Settings).
 const same=<T,>(of:(x:Item)=>T):T|undefined=>edit&&items.every(x=>of(x)===of(items[0]!))?of(items[0]!):undefined;
 const start=Number(same(x=>x.ask_margin_pct)??defaults?.defaultMarginPct??DEFAULT_MARGIN_PCT);
 // S26-F (Marc): your own margin goes first, from 0 % and up to you; the others are shortcuts.
 const [preset,setPreset]=useState<number|null>(MARGINS.includes(start)?start:null),[own,setOwn]=useState(preset===null?String(start):'0'),margin=preset===null?own:String(preset),[startDiscount]=useState(()=>edit?String(same(x=>x.max_discount_pct)??''):defaults?.defaultMaxDiscountPct!=null?String(defaults.defaultMaxDiscountPct):''),[discount,setDiscount]=useState(startDiscount),[discountTouched,touchDiscount]=useState(false),[accept,setAccept]=useState(edit?'keep':'open'),[busy,setBusy]=useState(false),[error,setError]=useState('');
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
  try{const r=await api<{listed:string[];skipped:{assetId:string;code:string}[]}>('/listings/bulk','POST',{assetIds:chosen.map(x=>x.id),marginPct:m,maxDiscountPct:d,wants:accept==='keep'||accept==='open'?{kind:'open'}:{kind:'category',category:accept},
   ...(edit?{keep:[...(accept==='keep'?['wants']:[]),...(discountTouched?[]:['discount'])]}:{})});
   onDone(edit&&!r.skipped.length?(r.listed.length===1?tr('Listing updated.'):tr('{0} listings updated.',r.listed.length)):bulkResultText(r))}
  catch(e){setError(e instanceof Error?e.message:tr('Could not list these skins'))}finally{setBusy(false)}
 }
 return <LocalModal className="bulk-modal" title={edit?(n===1?tr('Edit 1 listing'):tr('Edit {0} listings',n)):n===1?tr('List 1 skin'):tr('List {0} skins',n)} onClose={()=>{if(!busy)onClose()}} footer={<><button className="btn" onClick={onClose} disabled={busy}>{tr('Cancel')}</button><button className="btn primary bulk-go" onClick={()=>void confirm()} disabled={busy||!valid||!minValid||!n}>{edit?(busy?tr('Saving…'):tr('Save {0}',n)):busy?tr('Listing…'):tr('List {0}',n)}</button></>}>
  <div className="bulk">
   {/* S26-BB (Marc: "there is a scroll for the skins and another for the rest"): what you decide on one side, always in view; the skins on the other. */}
   <div className="bulk-set">
    <div className="bulk-hero" aria-live="polite"><small>{tr('You ask for')}</small><strong>{money(p.totalAsking)}</strong><span>{tr('Estimate {0}',money(estimate))}{valid&&m!==0?<b className={m>0?'up':'down'}>{signed(m)}</b>:null}</span></div>
    <div className="bulk-margins" role="group" aria-label={tr('Asking margin (%)')}><label className={preset===null?'on':undefined}><span>{tr('Custom')}</span><span className="bulk-own"><input inputMode="text" aria-label={tr('Your own margin (%)')} value={own} onFocus={e=>{setPreset(null);e.target.select()}} onChange={e=>setOwn(e.target.value)}/>%</span></label>
     {MARGINS.map(x=><button type="button" key={x} aria-pressed={preset===x} onClick={()=>setPreset(x)}>{signed(x)}</button>)}</div>
    {!valid&&<div className="mi-feedback red" role="alert">{tr('Margin must be between −90 % and 500 %, and the discount between 0 % and 95 % (or empty).')}</div>}
    {edit&&chosen.some(x=>x.ask_minor)&&<p className="muted">{tr('Skins with a fixed price keep it.')}</p>}
    <label className="bulk-line"><span>{tr('You accept in exchange')}</span><select className="select" value={accept} onChange={e=>setAccept(e.target.value)}>{edit&&<option value="keep">{tr('What each one had')}</option>}<option value="open">{tr('Any offer')}</option>{ITEM_CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="bulk-line"><span>{tr('Largest discount you accept')}</span><span className="bulk-pct"><input className="input" inputMode="decimal" placeholder={edit&&!discountTouched&&!startDiscount?tr('As it was'):tr('No minimum')} aria-label={tr('Maximum discount (%)')} value={discount} onChange={e=>{touchDiscount(true);setDiscount(e.target.value)}}/>%</span></label>
    {items.length>1&&<fieldset className="bulk-out"><legend>{tr('Leave out')}</legend>
     <label className="bulk-line"><span>{tr('Worth less than')}</span><span className="bulk-pct"><input className="input" inputMode="decimal" placeholder="0" aria-label={tr('Leave out skins worth less than')} value={minText} onChange={e=>setMinText(e.target.value)}/>{currencySymbol}</span></label>
     {!minValid&&<div className="mi-feedback red" role="alert">{tr('Enter an amount, for example 1.50.')}</div>}
     {items.some(x=>x.price_known===false||x.price_minor<=0)&&<label className="bulk-line"><span>{tr('Without a price')}</span><input type="checkbox" aria-label={tr('Leave out skins without a price')} checked={skipUnpriced} onChange={e=>setSkipUnpriced(e.target.checked)}/></label>}
     {types.length>1&&<div className="bulk-types" role="group" aria-label={tr('Skip items')}>{types.map(t=>{const off=skipCategories.includes(t.id);return <button type="button" key={t.id} className={off?'off':''} aria-pressed={!off} title={off?tr('Put back'):tr('Leave out')} onClick={()=>setSkipCategories(old=>off?old.filter(x=>x!==t.id):[...old,t.id])}>{typeName(t.id)} <span>{t.count}</span></button>})}</div>}
    </fieldset>}
    {error&&<div className="mi-feedback red" role="alert">{error}</div>}
   </div>
   <section className="bulk-list" aria-label={tr('Listing preview')}>
    <header><strong>{n===1?tr('1 skin'):tr('{0} skins',n)}</strong>{sel.skipped.length>0&&<span>{tr('{0} left out',sel.skipped.length)} <button type="button" className="textbtn" onClick={()=>{setSkipIds([]);setSkipCategories([]);setSkipUnpriced(false);setMinText('')}}>{tr('Put all back')}</button></span>}</header>
    <ul className="bulk-rows">{items.slice(0,more.shown).map(x=>{const r=rows.get(x.id)!,why=reasons.get(x.id),byHand=why==='unticked';
     return <li key={x.id} className={why?'off':undefined}><Pic size="sm" item={x}/><span className="bulk-name"><b>{x.title}</b><small>{[x.wear,x.phase].filter(Boolean).join(' · ')||typeName(x.category)}</small></span>
      <span className="bulk-price"><b>{r.asking===null?tr('No price yet'):money(r.asking)}</b><small>{r.estimate===null?'':money(r.estimate)}</small></span>
      <button type="button" className="iconbtn" disabled={!!why&&!byHand} aria-label={(why?tr('List {0}',x.title):tr('Leave out {0}',x.title))} title={why?tr('Put back'):tr('Leave out')} onClick={()=>toggle(x.id)}><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={why?'M12 5v14M5 12h14':'M6 6l12 12M18 6 6 18'}/></svg></button></li>})}{more.shown<items.length&&<li ref={more.ref} className="more-mark" aria-hidden="true"/>}</ul>
   </section>
  </div>
 </LocalModal>;
}
