'use client';
// S10-E: confirm a bulk listing — one margin and an optional minimum for every selected skin, with a preview.
import {useState} from 'react';
import {type Item,money,LocalModal} from './Market';
import {DEFAULT_MARGIN_PCT} from '../listing-terms';
import {bulkPreview,bulkResultText} from '../bulk-list';
import type {Api} from '../api-types';
import type {ListingDefaults} from './Settings';

export function BulkList({items,api,onClose,onDone,defaults}:{items:Item[];api:Api;onClose:()=>void;onDone:(message:string)=>void;defaults?:ListingDefaults}){
 // S06-A: starts from the account defaults (Settings).
 const [margin,setMargin]=useState(String(defaults?.defaultMarginPct??DEFAULT_MARGIN_PCT)),[discount,setDiscount]=useState(defaults?.defaultMaxDiscountPct!=null?String(defaults.defaultMaxDiscountPct):''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const m=Number(margin),d=discount.trim()===''?null:Number(discount);
 const valid=margin.trim()!==''&&Number.isFinite(m)&&m>=-90&&m<=500&&(d===null||(Number.isFinite(d)&&d>=0&&d<=95));
 const p=bulkPreview(items,valid?m:DEFAULT_MARGIN_PCT,valid?d:null);
 async function confirm(){
  if(!valid||busy)return;setBusy(true);setError('');
  try{const r=await api<{listed:string[];skipped:{assetId:string;code:string}[]}>('/listings/bulk','POST',{assetIds:items.map(x=>x.id),marginPct:m,maxDiscountPct:d,wants:{kind:'open'}});onDone(bulkResultText(r))}
  catch(e){setError(e instanceof Error?e.message:'Could not list these skins')}finally{setBusy(false)}
 }
 return <LocalModal title={`List ${items.length} ${items.length===1?'skin':'skins'}`} onClose={()=>{if(!busy)onClose()}} footer={<><button className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn primary" onClick={()=>void confirm()} disabled={busy||!valid}>{busy?'Listing…':`List ${items.length}`}</button></>}>
  <div className="bulk-list">
   <div className="rangefields">
    <label className="field">Asking margin (%)<input type="number" step=".5" min="-90" max="500" className="input" value={margin} onChange={e=>setMargin(e.target.value)}/></label>
    <label className="field">Maximum discount (%)<input type="number" step=".5" min="0" max="95" className="input" placeholder="No minimum" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>
   </div>
   <small>Every skin is listed as <strong>open to offers</strong> at its estimate {m>=0?'+':''}{margin||0} %. {d===null?'No minimum: any offer can be sent.':'Offers below the minimum show a warning to both sides; they are never blocked.'} You can edit each listing afterwards.</small>
   {!valid&&<div className="mi-feedback red" role="alert">Margin must be between −90 % and 500 %, and the discount between 0 % and 95 % (or empty).</div>}
   <div className="bulk-table" role="table" aria-label="Listing preview">
    <div role="row" className="bulk-head"><span role="columnheader">Skin</span><span role="columnheader">Estimate</span><span role="columnheader">Asking</span><span role="columnheader">Minimum</span></div>
    {p.rows.map(r=><div role="row" key={r.id}><span role="cell" title={r.title}>{r.title}</span><span role="cell">{r.estimate===null?'—':money(r.estimate)}</span><span role="cell">{r.asking===null?'No estimate yet':money(r.asking)}</span><span role="cell">{r.minimum===null?'—':money(r.minimum)}</span></div>)}
   </div>
   <p className="bulk-total"><strong>Total asking {money(p.totalAsking)}</strong>{p.totalMinimum!==null&&<> · minimum {money(p.totalMinimum)}</>}{p.unpriced?<> · {p.unpriced} without an estimate (listed without an asking price until one arrives)</>:null}</p>
   {error&&<div className="mi-feedback red" role="alert">{error}</div>}
  </div>
 </LocalModal>;
}
