'use client';
// S06-A: Settings — appearance (per device) and listing defaults (per account).
import LanguagePicker from './LanguagePicker';
import {tr} from '../i18n';
import {useEffect,useState} from 'react';
import {TradingSetupPanel} from './TradingSetup';
import {useExtension} from '../extension';
import AccountData from './AccountData';
import type {Api} from '../api-types';
import {ACCENTS,applyAppearance,loadAppearance,saveAppearance,themeTokens,resolveMode,type Appearance} from '../themes';

export type ListingDefaults={defaultMarginPct:number;defaultMaxDiscountPct:number|null};
export default function Settings({api,onSetupChanged,onExtension}:{api:Api;onSetupChanged?:()=>void;onExtension?:()=>void}){
 const ext=useExtension();
 const [look,setLook]=useState<Appearance>(()=>loadAppearance());
 const [margin,setMargin]=useState(''),[discount,setDiscount]=useState(''),[state,setState]=useState<'loading'|'ready'|'saving'>('loading'),[msg,setMsg]=useState<{tone:'green'|'red';text:string}|null>(null);
 useEffect(()=>{let live=true;api<ListingDefaults>('/me/settings').then(d=>{if(!live)return;setMargin(String(d.defaultMarginPct));setDiscount(d.defaultMaxDiscountPct==null?'':String(d.defaultMaxDiscountPct));setState('ready')}).catch(()=>{if(live){setMargin('8');setState('ready')}});return()=>{live=false}},[api]);
 function change(next:Appearance){setLook(next);saveAppearance(next);applyAppearance(next)}
 const preview=resolveMode(look.mode,typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: light)').matches);
 async function save(e:React.FormEvent){
  e.preventDefault();setMsg(null);
  const m=Number(margin),d=discount.trim()===''?null:Number(discount);
  if(margin.trim()===''||!Number.isFinite(m)||m<-90||m>500||(d!==null&&(!Number.isFinite(d)||d<0||d>95))){setMsg({tone:'red',text:tr('Margin must be between −90 % and 500 %; discount between 0 % and 95 %, or empty for no minimum.')});return}
  setState('saving');
  try{await api('/me/settings','PATCH',{defaultMarginPct:m,defaultMaxDiscountPct:d});setMsg({tone:'green',text:tr('Saved. New listings start with these values.')})}
  catch(err){setMsg({tone:'red',text:err instanceof Error?err.message:tr('Could not save')})}finally{setState('ready')}
 }
 return <section className="settings-page">
  <div className="pagehead"><div><h1>{tr('Settings')}</h1><p>{tr('Steam trading, appearance for this device and defaults for your listings.')}</p></div></div>
  <section className="panel settings-card settings-steam" aria-labelledby="steam-title">
   <h2 id="steam-title">{tr('Steam trading setup')}</h2>
   <TradingSetupPanel api={api} onChanged={onSetupChanged}/>
  </section>
  <section className="panel settings-card settings-ext" aria-labelledby="ext-title">
   <div className="settings-ext-head"><h2 id="ext-title">{tr('Browser extension')}{' '}<small>{tr('optional')}</small></h2><span className={'status'+(ext?' ok':'')}>{ext?tr('Installed · v{0}',ext):tr('Not installed')}</span></div>
   <p className="small">{ext?tr('Steam\'s trade window opens with the agreed items ready to select, and the offer number comes back here after you send.'):tr('SkinTandem works fully without it. With it, Steam\'s trade window opens with the agreed items ready to select.')}</p>
   <div><button type="button" className="btn outline sm" onClick={onExtension}>{ext?tr('How it works'):tr('Set up the extension')}</button></div>
  </section>
  <div className="settings-grid">
   <section className="panel settings-card" aria-labelledby="appearance-title">
    <h2 id="appearance-title">{tr('Appearance')}</h2>
    <fieldset><legend>{tr('Mode')}</legend><div className="segment">{(['dark','light','system'] as const).map(m=><button type="button" key={m} className={look.mode===m?'active':''} aria-pressed={look.mode===m} onClick={()=>change({...look,mode:m})}>{m==='system'?tr('System'):m==='dark'?tr('Dark'):tr('Light')}</button>)}</div></fieldset>
    <fieldset><legend>{tr('Accent colour')}</legend><div className="accent-options">{ACCENTS.map(a=><button type="button" key={a.id} className={'accent-option'+(look.accent===a.id?' active':'')} aria-pressed={look.accent===a.id} onClick={()=>change({...look,accent:a.id})}><span className="swatch" style={{background:themeTokens(preview,a.id).accent}} aria-hidden="true"/>{a.name}{a.id==='amber'?tr(' (default)'):''}</button>)}</div></fieldset>
    <small>{tr('Saved on this device. Every combination meets WCAG AA contrast for text.')}</small>
    <LanguagePicker/>
    <small>{tr('Changing it reloads the page.')}</small>
   </section>
   <form className="panel settings-card" aria-labelledby="defaults-title" onSubmit={e=>void save(e)}>
    <h2 id="defaults-title">{tr('Listing defaults')}</h2>
    <div className="rangefields">
     <label className="field">{tr('Asking margin (%)')}<input type="number" step=".5" min="-90" max="500" className="input" value={margin} onChange={e=>setMargin(e.target.value)} disabled={state==='loading'}/></label>
     <label className="field">{tr('Maximum discount (%)')}<input type="number" step=".5" min="0" max="95" className="input" placeholder={tr('No minimum')} value={discount} onChange={e=>setDiscount(e.target.value)} disabled={state==='loading'}/></label>
    </div>
    <small>{tr('Used when you list one skin or many at once. A minimum only warns the other trader; offers are never blocked.')}</small>
    {msg&&<div className={'mi-feedback '+msg.tone} role={msg.tone==='red'?'alert':'status'}>{msg.text}</div>}
    <div><button className="btn primary" disabled={state!=='ready'}>{state==='saving'?tr('Saving…'):tr('Save defaults')}</button></div>
   </form>
  </div>
  <AccountData api={api}/>
 </section>;
}
