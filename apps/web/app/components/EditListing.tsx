'use client';
// S26-F (Marc): the same window edits a listing from the Inventory and from the Market, without leaving either.
import {useEffect,useState,type FormEvent} from 'react';
import {tr} from '../i18n';
import {askingPrice,minimumOffer,DEFAULT_MARGIN_PCT} from '../listing-terms';
import {currencySymbol,fromEuroCents,toEuroCents} from '../currency';
import {type Item,categories,money,SkinVisual,AppliedStickers,LocalModal,Availability,PriceTag} from './Market';
import type {ListingDefaults} from './Settings';
import type {Api} from '../api-types';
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
});const fieldCents=(input:string)=>toEuroCents(input)??NaN;

export default function EditListing({item:editing,api,defaults,titles=[],onClose,onSaved}:{item:Item;api:Api;defaults?:ListingDefaults;titles?:string[];onClose:()=>void;onSaved:(message:string)=>Promise<void>}){
 const [form,setForm]=useState<ListingForm>(()=>formFor(editing,defaults)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[catalog,setCatalog]=useState<string[]>([]);
 // Catalog is public demo data, not a third-party lookup. Only suggestions; titles remain explicit.
 useEffect(()=>{
  if(form.kind!=='item')return;
  let active=true;const timer=setTimeout(()=>{void api<Array<{title:string}>>('/catalog?q='+encodeURIComponent(form.title)).then(rows=>{if(active)setCatalog([...new Set(rows.map(r=>r.title))])}).catch(()=>{if(active)setCatalog([])})},150);
  return ()=>{active=false;clearTimeout(timer)};
 },[form.kind,form.title,api]);
 function close(){if(!busy)onClose()}
 function patch(value:Partial<ListingForm>){setForm(current=>({...current,...value}))}
 function listingTerms(){
  const marginPct=Number(form.margin),maxDiscountPct=form.discount.trim()===''?null:Number(form.discount);
  if(form.margin.trim()===''||!Number.isFinite(marginPct)||marginPct<-90||marginPct>500)throw new Error(tr('Enter an asking margin between −90 % and 500 %.'));
  if(maxDiscountPct!==null&&(!Number.isFinite(maxDiscountPct)||maxDiscountPct<0||maxDiscountPct>95))throw new Error(tr('Enter a maximum discount between 0 % and 95 %, or leave it empty for no minimum.'));
  return {marginPct,maxDiscountPct};
 }
 function wants(){
  switch(form.kind){
   case 'open':return {kind:'open'};
   case 'category':return {kind:'category',category:form.category};
   case 'item':{const title=form.title.trim();if(title.length<2||title.length>160)throw new Error(tr('Enter the exact skin name you want (2–160 characters).'));return {kind:'item',title}}
   case 'range':{const minMinor=fieldCents(form.min),maxMinor=fieldCents(form.max);if(!Number.isSafeInteger(minMinor)||!Number.isSafeInteger(maxMinor)||minMinor<0||maxMinor<=0||minMinor>maxMinor)throw new Error(tr('Enter a valid minimum and maximum estimated value.'));return {kind:'range',minMinor,maxMinor}}
  }
 }
 function listingBody(){
  return {assetId:editing.id,...listingTerms(),wants:wants()};
 }
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{await api('/listings','POST',listingBody());await onSaved(editing.listed?tr('Listing updated.'):tr('Skin listed.'))}catch(err){setError(err instanceof Error?err.message:tr('Could not save your listing.'));setBusy(false)}
 }
 return <LocalModal title={editing.listed?tr('Edit listing'):tr('List a skin')} onClose={close} footer={<><button className="btn" onClick={close} disabled={busy}>{tr('Cancel')}</button><button type="submit" form="mi-listing-form" className="btn primary" disabled={busy}>{busy?tr('Saving…'):editing.listed?tr('Save listing'):tr('List skin')}</button></>}>
   <div className="mi-listing-preview"><div className="mi-preview-visual"><SkinVisual item={editing}/></div><div><h3>{editing.title}</h3><p className="price"><PriceTag item={editing}/></p><AppliedStickers item={editing} expanded/><Availability item={editing}/></div></div>
   <form id="mi-listing-form" onSubmit={e=>void save(e)} className="mi-listing-form">
    <h3>{tr('What would you accept in exchange?')}</h3>
    <div className="mi-wants-options">{[
      ['open',tr('Open to offers'),tr('Any suitable offer')],['category',tr('Any category'),tr('A knife, glove or other category')],
      ['item',tr('Specific skin'),tr('Name the skin you want')],['range',tr('Value range'),tr('Offer estimate within a range')]
     ].map(([kind,label,description])=><label key={kind} className={`mi-wants-choice${form.kind===kind?' selected':''}`}><input type="radio" name="wants-kind" checked={form.kind===kind} onChange={()=>patch({kind:kind as WantKind})}/><span><strong>{label}</strong><small>{description}</small></span></label>)}</div>
    {form.kind==='category'&&<label className="field">{tr('Accepted category')}<select className="select" value={form.category} onChange={e=>patch({category:e.target.value})}>{categories.filter(c=>c.id!=='all').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    {form.kind==='item'&&<label className="field">{tr('Exact skin name')}<input list="mi-catalog-list" className="input full" placeholder={tr('e.g. AK-47 | Vulcan')} value={form.title} maxLength={160} minLength={2} onChange={e=>patch({title:e.target.value})} required/><datalist id="mi-catalog-list">{[...new Set([...catalog,...titles])].map(title=><option key={title} value={title}/>)}</datalist></label>}
    {form.kind==='range'&&<><div className="rangefields"><label className="field">{tr('Minimum ({0})',currencySymbol)}<input type="number" min="0" step=".01" className="input" value={form.min} onChange={e=>patch({min:e.target.value})} required/></label><label className="field">{tr('Maximum ({0})',currencySymbol)}<input type="number" min=".01" step=".01" className="input" value={form.max} onChange={e=>patch({max:e.target.value})} required/></label></div><small>{tr('These are estimated item values, not cash payments.')}</small></>}
    <ListingTermsFields form={form} item={editing} patch={patch}/>
    {error&&<div className="mi-feedback red" role="alert">{error}</div>}
   </form>
  </LocalModal>;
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
