'use client';
// S06-A: Settings — appearance (per device) and listing defaults (per account).
import LanguagePicker from './LanguagePicker';
import CurrencyPicker,{rateNote} from './CurrencyPicker';
import {tr} from '../i18n';
import {useEffect,useState} from 'react';
import {TradingSetupPanel} from './TradingSetup';
import {canHaveExtension,useExtension,installedText} from '../extension';
import AccountData from './AccountData';
import {PushSetting} from './PushPrompt';
import {HeatmapsSetting} from './HeatmapsPrompt';
import SkinAlertsSetting from './SkinAlertsSetting';
import {parsePercent} from '../percent';
import AutoListSetting from './AutoListSetting';
import Avatar from './Avatar';
import {money} from './Market';
import './settings.css';
import type {Api,Me} from '../api-types';
import {ACCENTS,applyAppearance,loadAppearance,saveAppearance,themeTokens,resolveMode,type Appearance} from '../themes';

export type ListingDefaults={defaultMarginPct:number;defaultMaxDiscountPct:number|null};
export default function Settings({api,me,onSetupChanged,onExtension}:{api:Api;me:Me|null;onSetupChanged?:()=>void;onExtension?:()=>void}){
 const ext=useExtension();
 const [look,setLook]=useState<Appearance>(()=>loadAppearance());
 const [margin,setMargin]=useState(''),[discount,setDiscount]=useState(''),[state,setState]=useState<'loading'|'ready'|'saving'>('loading'),[msg,setMsg]=useState<{tone:'green'|'red';text:string}|null>(null);
 useEffect(()=>{let live=true;api<ListingDefaults>('/me/settings').then(d=>{if(!live)return;setMargin(String(d.defaultMarginPct));setDiscount(d.defaultMaxDiscountPct==null?'':String(d.defaultMaxDiscountPct));setState('ready')}).catch(()=>{if(live){setMargin('8');setState('ready')}});return()=>{live=false}},[api]);
 const [shown,setShown]=useState<boolean|null>(null),[steamShown,setSteamShown]=useState<boolean|null>(null);
 useEffect(()=>{let live=true;api<{visible:boolean;steamProfile:boolean}>('/me/directory').then(r=>{if(live){setShown(r.visible);setSteamShown(r.steamProfile)}}).catch(()=>{});return()=>{live=false}},[api]);
 async function show(visible:boolean){setShown(visible);try{await api('/me/directory','PATCH',{visible})}catch(e){setShown(!visible);setMsg({tone:'red',text:e instanceof Error?e.message:tr('Could not save')})}}
 async function showSteam(steamProfile:boolean){setSteamShown(steamProfile);try{await api('/me/directory','PATCH',{steamProfile})}catch(e){setSteamShown(!steamProfile);setMsg({tone:'red',text:e instanceof Error?e.message:tr('Could not save')})}}
 function change(next:Appearance){setLook(next);saveAppearance(next);applyAppearance(next)}
 const preview=resolveMode(look.mode,typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: light)').matches);
 async function save(e:React.FormEvent){
  e.preventDefault();setMsg(null);
  const m=parsePercent(margin),d=discount.trim()===''?null:parsePercent(discount);
  if(margin.trim()===''||!Number.isFinite(m)||m<-90||m>500||(d!==null&&(!Number.isFinite(d)||d<0||d>95))){setMsg({tone:'red',text:tr('Margin must be between −90 % and 500 %; discount between 0 % and 95 %, or empty for no minimum.')});return}
  setState('saving');
  try{await api('/me/settings','PATCH',{defaultMarginPct:m,defaultMaxDiscountPct:d});setMsg({tone:'green',text:tr('Saved. New listings start with these values.')})}
  catch(err){setMsg({tone:'red',text:err instanceof Error?err.message:tr('Could not save')})}finally{setState('ready')}
 }
 const m=parsePercent(margin),d=discount.trim()===''?null:parsePercent(discount),known=margin.trim()!==''&&Number.isFinite(m)&&(d===null||Number.isFinite(d));
 const ask=100_00*(1+m/100),sections=[['account',tr('Account')],['steam',tr('Steam trading')],['listings',tr('Listing defaults')],['appearance',tr('Appearance')],...(canHaveExtension()?[['extension',tr('Browser extension')]]:[]),['data',tr('Your data')]];
 const tile=(mode:'dark'|'light')=>{const t=themeTokens(mode,look.accent);return <b key={mode} style={{background:t.bg,'--line':t['border-light'],'--accent':t.accent} as React.CSSProperties}/>};
 return <section className="set-page">
  <div className="pagehead"><h1>{tr('Settings')}</h1></div>
  <nav className="set-nav" aria-label={tr('Settings sections')}>{sections.map(([id,label])=><a key={id} href={'#'+id} onClick={e=>{e.preventDefault();document.getElementById(id!)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}}>{label}</a>)}</nav>
  <div className="set-body">
   <section id="account" aria-label={tr('Account')}><div className="set-account"><Avatar name={me?.display_name??'?'} hash={me?.avatar_hash}/><div><strong>{me?.display_name}</strong><small>{me?.identity_verified?tr('Signed in with your verified Steam account'):tr('Demo account')}</small></div></div>
    <div className="set-rows set-directory"><div className="set-row"><div><label htmlFor="set-directory"><strong>{tr('Show me in Traders')}</strong></label><small>{tr('Your name and the estimated total value of your public inventory, for anyone signed in. Off unless you turn it on. It does not change your listings.')}</small></div><input id="set-directory" type="checkbox" checked={shown??false} disabled={shown===null} onChange={e=>void show(e.target.checked)}/></div>
     <div className="set-row"><div><label htmlFor="set-steam-profile"><strong>{tr('Show my Steam profile')}</strong></label><small>{tr('A link to it on your SkinTandem profile. Whoever trades with you still sees it on Steam.')}</small></div><input id="set-steam-profile" type="checkbox" checked={steamShown??true} disabled={steamShown===null} onChange={e=>void showSteam(e.target.checked)}/></div>
     <PushSetting api={api}/><SkinAlertsSetting api={api}/>{!me?.is_moderator&&<HeatmapsSetting/>}</div></section>
   <section id="steam" aria-labelledby="steam-title"><h2 id="steam-title">{tr('Steam trading')}</h2><div className="set-rows"><TradingSetupPanel api={api} onChanged={onSetupChanged}/></div></section>
   <section id="listings" aria-labelledby="defaults-title"><h2 id="defaults-title">{tr('Listing defaults')}</h2><AutoListSetting api={api}/>
    <form className="set-rows" onSubmit={e=>void save(e)}>
     <div className="set-row"><div><label htmlFor="set-margin"><strong>{tr('Asking margin')}</strong></label><small>{tr('Added to the market estimate to get your asking value.')}</small></div><span className="set-num"><input id="set-margin" inputMode="text" className="input" value={margin} onChange={e=>setMargin(e.target.value)} disabled={state==='loading'}/>%</span></div>
     <div className="set-row"><div><label htmlFor="set-discount"><strong>{tr('Maximum discount')}</strong></label><small>{tr('How far below your asking value. Other traders get a warning under it; offers are never blocked.')}</small></div><span className="set-num"><input id="set-discount" inputMode="decimal" className="input" placeholder={tr('None')} value={discount} onChange={e=>setDiscount(e.target.value)} disabled={state==='loading'}/>%</span></div>
     {known&&<p className="set-example" aria-live="polite">{tr('Example: a skin estimated at {0} is listed for',money(100_00))} <strong>{money(Math.round(ask))}</strong>{d!==null&&<> {tr('and warns below')} <strong>{money(Math.round(ask*(1-d/100)))}</strong></>}.</p>}
     <div className="set-save"><button className="btn primary sm" disabled={state!=='ready'}>{state==='saving'?tr('Saving…'):tr('Save defaults')}</button>{msg?<div className={'mi-feedback '+msg.tone} role={msg.tone==='red'?'alert':'status'}>{msg.text}</div>:<small className="muted">{tr('Only for new listings. Each one can be changed.')}</small>}</div>
    </form></section>
   <section id="appearance" aria-labelledby="appearance-title"><h2 id="appearance-title">{tr('Appearance')}</h2><div className="set-rows">
    <div className="set-row"><div><strong>{tr('Mode')}</strong><small>{tr('Saved on this device.')}</small></div><div className="set-modes" role="group" aria-label={tr('Mode')}>{(['dark','light','system'] as const).map(x=><button type="button" className="set-mode" key={x} aria-pressed={look.mode===x} onClick={()=>change({...look,mode:x})}><i aria-hidden="true">{x==='system'?[tile('dark'),tile('light')]:tile(x)}</i>{x==='system'?tr('System'):x==='dark'?tr('Dark'):tr('Light')}</button>)}</div></div>
    <div className="set-row"><div><strong>{tr('Accent colour')}</strong><small>{ACCENTS.find(a=>a.id===look.accent)?.name}</small></div><div className="set-accents" role="group" aria-label={tr('Accent colour')}>{ACCENTS.map(a=><button type="button" className="set-accent" key={a.id} aria-pressed={look.accent===a.id} aria-label={a.name} title={a.name} onClick={()=>change({...look,accent:a.id})}><i style={{background:themeTokens(preview,a.id).accent}} aria-hidden="true"/></button>)}</div></div>
    <div className="set-row"><div><strong>{tr('Language')}</strong><small>{tr('Changing it reloads the page.')}</small></div><LanguagePicker bare/></div>
    <div className="set-row"><div><strong>{tr('Currency')}</strong><small>{rateNote()}</small></div><CurrencyPicker label={false}/></div>
   </div></section>
   {canHaveExtension()&&<section id="extension" aria-labelledby="ext-title"><h2 id="ext-title">{tr('Browser extension')}</h2><div className="set-rows"><div className="set-row"><div><strong>{ext?installedText(ext):tr('Not installed')}</strong><small>{tr('Optional. It adds the agreed items in Steam\'s trade window when you press its button.')}</small></div><div className="set-row-actions"><button type="button" className="btn outline sm" onClick={onExtension}>{ext?tr('How it works'):tr('Set up the extension')}</button></div></div></div></section>}
   <AccountData api={api}/>
  </div>
 </section>;
}
