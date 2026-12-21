'use client';
// S10-E: confirm a bulk listing — one margin and an optional minimum for every selected skin, with a preview.
// S10-K: untick rows, or skip whole item types, items without an estimate and items below a value.
import {tr} from '../i18n';
import {useMemo,useState} from 'react';
import './bulk-list.css';
import {type Item,money,LocalModal} from './Market';
import {DEFAULT_MARGIN_PCT} from '../listing-terms';
import {bulkPreview,bulkResultText,bulkSelection,bulkCategories,parseEuros} from '../bulk-list';
import {ITEM_CATEGORIES} from '../categories';
import type {Api} from '../api-types';
import type {ListingDefaults} from './Settings';

export function BulkList({items,api,onClose,onDone,defaults}:{items:Item[];api:Api;onClose:()=>void;onDone:(message:string)=>void;defaults?:ListingDefaults}){
 // S06-A: starts from the account defaults (Settings).
 const [margin,setMargin]=useState(String(defaults?.defaultMarginPct??DEFAULT_MARGIN_PCT)),[discount,setDiscount]=useState(defaults?.defaultMaxDiscountPct!=null?String(defaults.defaultMaxDiscountPct):''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const m=Number(margin),d=discount.trim()===''?null:Number(discount);
 const valid=margin.trim()!==''&&Number.isFinite(m)&&m>=-90&&m<=500&&(d===null||(Number.isFinite(d)&&d>=0&&d<=95));
 const [skipCategories,setSkipCategories]=useState<string[]>([]),[skipUnpriced,setSkipUnpriced]=useState(false),[minText,setMinText]=useState(''),[skipIds,setSkipIds]=useState<string[]>([]);
 const minEstimate=parseEuros(minText),minValid=minEstimate!==undefined;
 const sel=useMemo(()=>bulkSelection(items,{skipCategories,skipUnpriced,minEstimateMinor:minValid?minEstimate:null,skipIds}),[items,skipCategories,skipUnpriced,minEstimate,minValid,skipIds]);
 const reasons=useMemo(()=>new Map(sel.skipped.map(x=>[x.item.id,x.reason])),[sel]);
 const types=useMemo(()=>bulkCategories(items),[items]);
 const chosen=sel.included,n=chosen.length;
 const p=bulkPreview(chosen,valid?m:DEFAULT_MARGIN_PCT,valid?d:null);
 const rows=useMemo(()=>new Map(bulkPreview(items,valid?m:DEFAULT_MARGIN_PCT,valid?d:null).rows.map(r=>[r.id,r])),[items,valid,m,d]);
 const typeName=(id:string)=>ITEM_CATEGORIES.find(c=>c.id===id)?.name??id;
 const toggle=(id:string)=>setSkipIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 async function confirm(){
  if(!valid||!minValid||busy||!n)return;setBusy(true);setError('');
  try{const r=await api<{listed:string[];skipped:{assetId:string;code:string}[]}>('/listings/bulk','POST',{assetIds:chosen.map(x=>x.id),marginPct:m,maxDiscountPct:d,wants:{kind:'open'}});onDone(bulkResultText(r))}
  catch(e){setError(e instanceof Error?e.message:tr('Could not list these skins'))}finally{setBusy(false)}
 }
 return <LocalModal title={tr('List {0} {1}',n,n===1?tr('skin'):tr('skins'))} onClose={()=>{if(!busy)onClose()}} footer={<><button className="btn" onClick={onClose} disabled={busy}>{tr('Cancel')}</button><button className="btn primary" onClick={()=>void confirm()} disabled={busy||!valid||!minValid||!n}>{busy?tr('Listing…'):tr('List {0}',n)}</button></>}>
  <div className="bulk-list">
   <div className="rangefields">
    <label className="field">{tr('Asking margin (%)')}<input type="number" step=".5" min="-90" max="500" className="input" value={margin} onChange={e=>setMargin(e.target.value)}/></label>
    <label className="field">{tr('Maximum discount (%)')}<input type="number" step=".5" min="0" max="95" className="input" placeholder={tr('No minimum')} value={discount} onChange={e=>setDiscount(e.target.value)}/></label>
   </div>
   <small>{tr('Every skin is listed as')}{' '}<strong>{tr('open to offers')}</strong> {' '}{tr('at its estimate')}{' '}{m>=0?'+':''}{margin||0} %. {d===null?tr('No minimum: any offer can be sent.'):tr('Offers below the minimum show a warning to both sides; they are never blocked.')} {' '}{tr('You can edit each listing afterwards.')}</small>
   {!valid&&<div className="mi-feedback red" role="alert">{tr('Margin must be between −90 % and 500 %, and the discount between 0 % and 95 % (or empty).')}</div>}
   <div className="bulk-filters" role="group" aria-label={tr('Skip items')}>
    <span className="bulk-filters-label">{tr('Skip')}</span>
    {types.length>1&&types.map(t=><button type="button" key={t.id} className={`bulk-chip${skipCategories.includes(t.id)?' off':''}`} aria-pressed={skipCategories.includes(t.id)} onClick={()=>setSkipCategories(old=>old.includes(t.id)?old.filter(x=>x!==t.id):[...old,t.id])}>{typeName(t.id)} <span>{t.count}</span></button>)}
    <label className="bulk-skip-unpriced"><input type="checkbox" checked={skipUnpriced} onChange={e=>setSkipUnpriced(e.target.checked)}/>{tr('No estimate')}</label>
    <label className="bulk-min">{tr('Below €')}<input className="input" inputMode="decimal" placeholder="0.00" aria-label={tr('Skip items with an estimate below this value in euros')} value={minText} onChange={e=>setMinText(e.target.value)}/></label>
   </div>
   {!minValid&&<div className="mi-feedback red" role="alert">{tr('Enter a value in euros, for example 1.50.')}</div>}
   <div className="bulk-table bulk-selectable" role="table" aria-label={tr('Listing preview')}>
    <div role="row" className="bulk-head"><span role="columnheader"><input type="checkbox" aria-label={tr('Tick every row')} checked={!skipIds.length} onChange={e=>setSkipIds(e.target.checked?[]:items.map(x=>x.id))}/></span><span role="columnheader">{tr('Skin')}</span><span role="columnheader">{tr('Estimate')}</span><span role="columnheader">{tr('Asking')}</span><span role="columnheader">{tr('Minimum')}</span></div>
    {items.map(x=>{const r=rows.get(x.id)!,why=reasons.get(x.id),filtered=why!==undefined&&why!=='unticked';
     return <div role="row" key={x.id} className={why?'bulk-off':undefined} title={why?tr('Not listed: {0}',why):undefined}>
      <span role="cell"><input type="checkbox" aria-label={tr('List {0}',x.title)} checked={!why} disabled={filtered} onChange={()=>toggle(x.id)}/></span>
      <span role="cell" title={x.title}>{x.title}</span><span role="cell">{r.estimate===null?'—':money(r.estimate)}</span><span role="cell">{why?<em>{why}</em>:r.asking===null?tr('No estimate yet'):money(r.asking)}</span><span role="cell">{!why&&r.minimum!==null?money(r.minimum):'—'}</span></div>})}
   </div>
   <p className="bulk-total"><strong>{tr('Total asking')}{' '}{money(p.totalAsking)}</strong>{p.totalMinimum!==null&&<> {' '}{tr('· minimum')}{' '}{money(p.totalMinimum)}</>}{p.unpriced?<> · {p.unpriced} {' '}{tr('without an estimate (listed without an asking price until one arrives)')}</>:null}{sel.skipped.length?<> · {sel.skipped.length} {' '}{tr('left out')}</>:null}</p>
   {error&&<div className="mi-feedback red" role="alert">{error}</div>}
  </div>
 </LocalModal>;
}
