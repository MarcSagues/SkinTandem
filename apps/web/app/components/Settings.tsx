'use client';
// S06-A: Settings — appearance (per device) and listing defaults (per account). Nothing changes until Save (S26-AF).
import LanguagePicker from './LanguagePicker';
import CurrencyPicker,{rateNote} from './CurrencyPicker';
import {locale,setLocale,tr,type Locale} from '../i18n';
import {useEffect,useRef,useState} from 'react';
import {TradingSetupPanel} from './TradingSetup';
import {canHaveExtension,useExtension,installedText} from '../extension';
import AccountData from './AccountData';
import {PushSetting} from './PushPrompt';
import {usePush} from '../push';
import {HeatmapsSetting} from './HeatmapsPrompt';
import {answer,setAnswer} from '../heatmaps';
import {currency,fromEuroCents,saveCurrency,toEuroCents,type RateTable} from '../currency';
import {discountOf,pending,wrong,type Edits,type Field,type Saved} from '../settings-draft';
import {parsePercent} from '../percent';
import AutoListSetting from './AutoListSetting';
import Avatar from './Avatar';
import {RepBadgeRequest} from './RepBadge';
import {LocalModal,money} from './Market';
import './settings.css';
import type {Api,Me} from '../api-types';
import {ACCENTS,applyAppearance,loadAppearance,saveAppearance,themeTokens,resolveMode,type Appearance} from '../themes';

export type ListingDefaults={defaultMarginPct:number;defaultMaxDiscountPct:number|null};
type Auto={available:boolean;on:boolean;minMinor:number};
const nothing={visible:null,steamProfile:null,auto:null,autoMin:0,margin:null,discount:null};
/** S26-AF: every control writes in `edits`; the bar at the bottom saves them together or throws them away. */
export default function Settings({api,me,unsaved,onSetupChanged,onExtension}:{api:Api;me:Me|null;/** Tells the page to ask before leaving. */unsaved:React.RefObject<boolean>;onSetupChanged?:()=>void;onExtension?:()=>void}){
 const ext=useExtension(),push=usePush(api);
 const [look,setLook]=useState<Appearance>(()=>loadAppearance()),[heat,setHeat]=useState(()=>answer()==='yes');
 const [server,setServer]=useState<Pick<Saved,'visible'|'steamProfile'|'auto'|'autoMin'|'margin'|'discount'>>(nothing);
 const [edits,setEdits]=useState<Edits>({}),[rates,setRates]=useState<RateTable|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState<{tone:'green'|'red';text:string}|null>(null);
 useEffect(()=>{let live=true;const got=(x:Partial<Saved>)=>{if(live)setServer(s=>({...s,...x}))};
  api<ListingDefaults>('/me/settings').then(d=>got({margin:d.defaultMarginPct,discount:d.defaultMaxDiscountPct}),()=>{});
  api<{visible:boolean;steamProfile:boolean}>('/me/directory').then(r=>got({visible:r.visible,steamProfile:r.steamProfile}),()=>{});
  api<Auto>('/me/auto-list').then(r=>{if(r.available)got({auto:r.on,autoMin:r.minMinor})},()=>{});
  return()=>{live=false}},[api]);
 const saved:Saved={...server,...look,heatmaps:heat,push:push.state===null?null:push.state==='on',locale,currency};
 const changed=pending(saved,edits),dirty=changed.length>0;
 const edit=(x:Edits)=>{setNote(null);setEdits(e=>({...e,...x}))};
 const margin=edits.margin??(server.margin===null?'':String(server.margin)),discount=edits.discount??(server.discount===null?'':String(server.discount)),autoMin=edits.autoMin??(server.autoMin?fromEuroCents(server.autoMin):'');
 // The look is tried on at once, and taken off if it is not saved.
 const mode=edits.mode??look.mode,accent=edits.accent??look.accent,kept=useRef(look);
 useEffect(()=>{kept.current=look},[look]);
 useEffect(()=>{applyAppearance({mode,accent})},[mode,accent]);
 useEffect(()=>()=>applyAppearance(kept.current),[]);
 useEffect(()=>{unsaved.current=dirty;if(!dirty)return;const ask=(e:BeforeUnloadEvent)=>{if(unsaved.current)e.preventDefault()};window.addEventListener('beforeunload',ask);return()=>{window.removeEventListener('beforeunload',ask);unsaved.current=false}},[dirty,unsaved]);
 useEffect(()=>{if(note?.tone!=='green')return;const t=setTimeout(()=>setNote(null),4000);return()=>clearTimeout(t)},[note]);
 const preview=resolveMode(mode,typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: light)').matches);
 async function save(){
  if(busy||!dirty)return;
  const bad=wrong(changed,edits);
  if(bad){setNote({tone:'red',text:bad==='autoMin'?tr('Enter an amount, for example 1.50.'):tr('Margin must be between −90 % and 500 %; discount between 0 % and 95 %, or empty for no minimum.')});document.getElementById('set-'+bad)?.focus();return}
  setBusy(true);setNote(null);
  const has=(...k:Field[])=>k.some(x=>changed.includes(x)),errors:string[]=[];
  // What fails stays as a pending change; the rest is saved.
  const part=async(run:()=>Promise<void>)=>{try{await run()}catch(e){errors.push(e instanceof Error?e.message:tr('Could not save'))}};
  // First: the browser only shows its question right after the press.
  if(has('push')&&!await push.set(edits.push!)){errors.push(edits.push?tr('Notifications are still off: the browser did not allow them.'):tr('Could not save'));setEdits(({push:_,...rest})=>rest)}
  if(has('visible','steamProfile'))await part(async()=>{const x={...(has('visible')?{visible:edits.visible!}:{}),...(has('steamProfile')?{steamProfile:edits.steamProfile!}:{})};await api('/me/directory','PATCH',x);setServer(s=>({...s,...x}))});
  if(has('margin','discount'))await part(async()=>{const x={margin:parsePercent(margin),discount:discountOf(discount)};await api('/me/settings','PATCH',{defaultMarginPct:x.margin,defaultMaxDiscountPct:x.discount});setServer(s=>({...s,...x}))});
  if(has('auto','autoMin'))await part(async()=>{const r=await api<Auto>('/me/auto-list','PUT',{on:edits.auto??server.auto,minMinor:has('autoMin')?toEuroCents(autoMin)??0:server.autoMin});setServer(s=>({...s,auto:r.on,autoMin:r.minMinor}))});
  if(has('mode','accent')){saveAppearance({mode,accent});setLook({mode,accent})}
  if(has('heatmaps')){unsaved.current=false;setAnswer(edits.heatmaps!);setHeat(edits.heatmaps!)}
  // These two reload the page, so they wait until everything else is safe.
  if(!errors.length&&has('locale','currency')){
   if(has('currency')&&!(rates&&saveCurrency(edits.currency!,rates)))errors.push(tr('Exchange rates are not available right now.'));
   else{unsaved.current=false;if(has('locale'))setLocale(edits.locale as Locale);else window.location.reload();return}
  }
  setBusy(false);setNote(errors.length?{tone:'red',text:[...new Set(errors)].join(' ')}:{tone:'green',text:tr('Changes saved')});
 }
 const onEnter=(e:React.KeyboardEvent)=>{if(e.key==='Enter'){e.preventDefault();void save()}};
 const m=parsePercent(margin),d=discount.trim()===''?null:parsePercent(discount),known=margin.trim()!==''&&Number.isFinite(m)&&(d===null||Number.isFinite(d));
 const ask=100_00*(1+m/100),sections=[['account',tr('Account')],['badge',tr('Confirmed trader')],['steam',tr('Steam trading')],['listings',tr('Listing defaults')],['appearance',tr('Appearance')],...(canHaveExtension()?[['extension',tr('Browser extension')]]:[]),['data',tr('Your data')]];
 const tile=(mode:'dark'|'light')=>{const t=themeTokens(mode,accent);return <b key={mode} style={{background:t.bg,'--line':t['border-light'],'--accent':t.accent} as React.CSSProperties}/>};
 return <section className="set-page">
  <div className="pagehead"><h1>{tr('Settings')}</h1></div>
  <nav className="set-nav" aria-label={tr('Settings sections')}>{sections.map(([id,label])=><a key={id} href={'#'+id} onClick={e=>{e.preventDefault();document.getElementById(id!)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}}>{label}</a>)}</nav>
  <div className="set-body">
   <section id="account" aria-label={tr('Account')}><div className="set-account"><Avatar name={me?.display_name??'?'} hash={me?.avatar_hash}/><div><strong>{me?.display_name}</strong><small>{me?.identity_verified?tr('Signed in with your verified Steam account'):tr('Demo account')}</small></div></div>
    <div className="set-rows set-directory"><div className="set-row"><div><label htmlFor="set-directory"><strong>{tr('Show me in Traders')}</strong></label><small>{tr('Your name and the estimated total value of your public inventory, for anyone signed in. Off unless you turn it on. It does not change your listings.')}</small></div><input id="set-directory" type="checkbox" checked={edits.visible??server.visible??false} disabled={server.visible===null} onChange={e=>edit({visible:e.target.checked})}/></div>
     <div className="set-row"><div><label htmlFor="set-steam-profile"><strong>{tr('Show my Steam profile')}</strong></label><small>{tr('A link to it on your SkinTandem profile. Whoever trades with you still sees it on Steam.')}</small></div><input id="set-steam-profile" type="checkbox" checked={edits.steamProfile??server.steamProfile??true} disabled={server.steamProfile===null} onChange={e=>edit({steamProfile:e.target.checked})}/></div>
     <PushSetting push={push} checked={edits.push??saved.push??false} onChange={on=>edit({push:on})}/>{!me?.is_moderator&&<HeatmapsSetting checked={edits.heatmaps??heat} onChange={on=>edit({heatmaps:on})}/>}</div></section>
   <section id="badge" aria-labelledby="badge-title"><h2 id="badge-title">{tr('Confirmed trader')}</h2><div className="set-rows"><RepBadgeRequest api={api} moderator={!!me?.is_moderator} row/></div></section>
   <section id="steam" aria-labelledby="steam-title"><h2 id="steam-title">{tr('Steam trading')}</h2><div className="set-rows"><TradingSetupPanel api={api} onChanged={onSetupChanged}/></div></section>
   <section id="listings" aria-labelledby="defaults-title"><h2 id="defaults-title">{tr('Listing defaults')}</h2>{server.auto!==null&&<AutoListSetting on={edits.auto??server.auto} min={autoMin} onChange={on=>edit({auto:on})} onMin={x=>edit({autoMin:x})} onEnter={onEnter}/>}
    <div className="set-rows">
     <div className="set-row"><div><label htmlFor="set-margin"><strong>{tr('Asking margin')}</strong></label><small>{tr('Added to the market estimate to get your asking value.')}</small></div><span className="set-num"><input id="set-margin" inputMode="text" className="input" value={margin} onChange={e=>edit({margin:e.target.value})} onKeyDown={onEnter} disabled={server.margin===null}/>%</span></div>
     <div className="set-row"><div><label htmlFor="set-discount"><strong>{tr('Maximum discount')}</strong></label><small>{tr('How far below your asking value. Other traders get a warning under it; offers are never blocked.')}</small></div><span className="set-num"><input id="set-discount" inputMode="decimal" className="input" placeholder={tr('None')} value={discount} onChange={e=>edit({discount:e.target.value})} onKeyDown={onEnter} disabled={server.margin===null}/>%</span></div>
     {known&&<p className="set-example" aria-live="polite">{tr('Example: a skin estimated at {0} is listed for',money(100_00))} <strong>{money(Math.round(ask))}</strong>{d!==null&&<> {tr('and warns below')} <strong>{money(Math.round(ask*(1-d/100)))}</strong></>}.</p>}
     <p className="set-foot">{tr('Only for new listings. Each one can be changed.')}</p>
    </div></section>
   <section id="appearance" aria-labelledby="appearance-title"><h2 id="appearance-title">{tr('Appearance')}</h2><div className="set-rows">
    <div className="set-row"><div><strong>{tr('Mode')}</strong><small>{tr('Saved on this device.')}</small></div><div className="set-modes" role="group" aria-label={tr('Mode')}>{(['dark','light','system'] as const).map(x=><button type="button" className="set-mode" key={x} aria-pressed={mode===x} onClick={()=>edit({mode:x})}><i aria-hidden="true">{x==='system'?[tile('dark'),tile('light')]:tile(x)}</i>{x==='system'?tr('System'):x==='dark'?tr('Dark'):tr('Light')}</button>)}</div></div>
    <div className="set-row"><div><strong>{tr('Accent colour')}</strong><small>{ACCENTS.find(a=>a.id===accent)?.name}</small></div><div className="set-accents" role="group" aria-label={tr('Accent colour')}>{ACCENTS.map(a=><button type="button" className="set-accent" key={a.id} aria-pressed={accent===a.id} aria-label={a.name} title={a.name} onClick={()=>edit({accent:a.id})}><i style={{background:themeTokens(preview,a.id).accent}} aria-hidden="true"/></button>)}</div></div>
    <div className="set-row"><div><strong>{tr('Language')}</strong><small>{tr('Saving it reloads the page.')}</small></div><LanguagePicker bare value={edits.locale??locale} onPick={l=>edit({locale:l})}/></div>
    <div className="set-row"><div><strong>{tr('Currency')}</strong><small>{rateNote()}</small></div><CurrencyPicker label={false} value={edits.currency??currency} onPick={(c,table)=>{setRates(table);edit({currency:c})}}/></div>
   </div></section>
   {canHaveExtension()&&<section id="extension" aria-labelledby="ext-title"><h2 id="ext-title">{tr('Browser extension')}</h2><div className="set-rows"><div className="set-row"><div><strong>{ext?installedText(ext):tr('Not installed')}</strong><small>{tr('Optional. It adds the agreed items in Steam\'s trade window when you press its button.')}</small></div><div className="set-row-actions"><button type="button" className="btn outline sm" onClick={onExtension}>{ext?tr('How it works'):tr('Set up the extension')}</button></div></div></div></section>}
   <AccountData api={api}/>
   <div className={'set-bar'+(dirty||note?' on':'')} role="region" aria-label={tr('Unsaved changes')}>{(dirty||note)&&<div className="set-bar-in">
     <div className="set-bar-text">{dirty&&<strong role="status">{changed.length===1?tr('1 unsaved change'):tr('{0} unsaved changes',changed.length)}</strong>}{note&&<span className={note.tone} role={note.tone==='red'?'alert':'status'}>{note.text}</span>}</div>
     {dirty&&<><button type="button" className="btn outline" disabled={busy} onClick={()=>{setEdits({});setNote(null)}}>{tr('Discard')}</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void save()}>{busy?tr('Saving…'):tr('Save changes')}</button></>}
    </div>}</div>
  </div>
 </section>;
}

/** Asked when a press or Back would lose what was not saved. */
export function LeaveSettings({onStay,onLeave}:{onStay:()=>void;onLeave:()=>void}){
 return <LocalModal title={tr('Leave without saving?')} onClose={onStay} footer={<><button type="button" className="btn outline" onClick={onLeave}>{tr('Leave without saving')}</button><button type="button" className="btn primary" onClick={onStay}>{tr('Keep editing')}</button></>}><p>{tr('What you changed in Settings has not been saved.')}</p></LocalModal>;
}
