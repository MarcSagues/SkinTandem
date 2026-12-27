'use client';
// S06-A: Settings — appearance (per device) and listing defaults (per account). Nothing changes until Save (S26-AF).
import LanguagePicker from './LanguagePicker';
import CurrencyPicker,{rateNote} from './CurrencyPicker';
import {locale,setLocale,tr,type Locale} from '../i18n';
import Info from './Info';
import {useEffect,useRef,useState} from 'react';
import {TradingSetupPanel} from './TradingSetup';
import {canHaveExtension,useExtension,installedText} from '../extension';
import AccountData from './AccountData';
import {PushSetting} from './PushPrompt';
import {inApp,usePush} from '../push';
import {HeatmapsSetting} from './HeatmapsPrompt';
import {answer,setAnswer} from '../heatmaps';
import {currency,fromEuroCents,saveCurrency,toEuroCents,type RateTable} from '../currency';
import {discountOf,pending,wrong,type Edits,type Field,type Saved} from '../settings-draft';
import {parsePercent} from '../percent';
import AutoListSetting from './AutoListSetting';
import Avatar from './Avatar';
import {RepBadge,RepBadgeRequest} from './RepBadge';
import {LocalModal,money} from './Market';
import './settings.css';
import './profile.css';
import type {Api,Me} from '../api-types';
import {ACCENTS,applyAppearance,loadAppearance,saveAppearance,themeTokens,resolveMode,type Appearance} from '../themes';

export type ListingDefaults={defaultMarginPct:number;defaultMaxDiscountPct:number|null};
type Section='profile'|'steam'|'listings'|'device'|'account';
type Auto={available:boolean;on:boolean;minMinor:number};
const nothing={visible:null,steamProfile:null,auto:null,autoMin:0,margin:null,discount:null,alerts:null};
/** S26-AF: every control writes in `edits`; the bar at the bottom saves them together or throws them away. */
export default function Settings({api,me,unsaved,onSetupChanged,onExtension}:{api:Api;me:Me|null;/** Tells the page to ask before leaving. */unsaved:React.RefObject<boolean>;onSetupChanged?:()=>void;onExtension?:()=>void}){
 const ext=useExtension(),push=usePush(api);
 const [section,setSection]=useState<Section>('profile'),[badgeAt,setBadgeAt]=useState<string|null>(null);
 const [look,setLook]=useState<Appearance>(()=>loadAppearance()),[heat,setHeat]=useState(()=>answer()==='yes');
 const [server,setServer]=useState<Pick<Saved,'visible'|'steamProfile'|'auto'|'autoMin'|'margin'|'discount'|'alerts'>>(nothing);
 const [edits,setEdits]=useState<Edits>({}),[rates,setRates]=useState<RateTable|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState<{tone:'green'|'red';text:string}|null>(null);
 useEffect(()=>{let live=true;const got=(x:Partial<Saved>)=>{if(live)setServer(s=>({...s,...x}))};
  api<ListingDefaults>('/me/settings').then(d=>got({margin:d.defaultMarginPct,discount:d.defaultMaxDiscountPct}),()=>{});
  api<{visible:boolean;steamProfile:boolean}>('/me/directory').then(r=>got({visible:r.visible,steamProfile:r.steamProfile}),()=>{});
  api<{on:boolean}>('/me/skin-alerts').then(r=>got({alerts:r.on}),()=>{});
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
  if(bad){setSection('listings');setNote({tone:'red',text:bad==='autoMin'?tr('Enter an amount, for example 1.50.'):tr('Margin must be between −90 % and 500 %; discount between 0 % and 95 %, or empty for no minimum.')});setTimeout(()=>document.getElementById('set-'+bad)?.focus());return}
  setBusy(true);setNote(null);
  const has=(...k:Field[])=>k.some(x=>changed.includes(x)),errors:string[]=[];
  // What fails stays as a pending change; the rest is saved.
  const part=async(run:()=>Promise<void>)=>{try{await run()}catch(e){errors.push(e instanceof Error?e.message:tr('Could not save'))}};
  // First: the browser only shows its question right after the press.
  if(has('push')&&!await push.set(edits.push!)){errors.push(edits.push?(inApp()?tr('Notifications are still off. You can allow them in the iPhone\'s settings.'):tr('Notifications are still off: the browser did not allow them.')):tr('Could not save'));setEdits(({push:_,...rest})=>rest)}
  if(has('visible','steamProfile'))await part(async()=>{const x={...(has('visible')?{visible:edits.visible!}:{}),...(has('steamProfile')?{steamProfile:edits.steamProfile!}:{})};await api('/me/directory','PATCH',x);setServer(s=>({...s,...x}))});
  if(has('margin','discount'))await part(async()=>{const x={margin:parsePercent(margin),discount:discountOf(discount)};await api('/me/settings','PATCH',{defaultMarginPct:x.margin,defaultMaxDiscountPct:x.discount});setServer(s=>({...s,...x}))});
  if(has('auto','autoMin'))await part(async()=>{const r=await api<Auto>('/me/auto-list','PUT',{on:edits.auto??server.auto,minMinor:has('autoMin')?toEuroCents(autoMin)??0:server.autoMin});setServer(s=>({...s,auto:r.on,autoMin:r.minMinor}))});
  if(has('alerts'))await part(async()=>{const r=await api<{on:boolean}>('/me/skin-alerts','PUT',{on:edits.alerts});setServer(s=>({...s,alerts:r.on}))});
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
 const ask=100_00*(1+m/100),floor=d===null?null:ask*(1-d/100);
 // Five short places instead of one long page. All of them stay mounted: what was typed in one is there on the way back.
 const SECTIONS:{id:Section;label:string;fields:Field[]}[]=[{id:'profile',label:tr('Profile'),fields:['visible','steamProfile']},{id:'steam',label:'Steam',fields:[]},{id:'listings',label:tr('Listings'),fields:['auto','autoMin','margin','discount']},{id:'device',label:tr('Device'),fields:['mode','accent','locale','currency','push','heatmaps']},{id:'account',label:tr('Account'),fields:['alerts']}];
 const seen=edits.visible??server.visible??false,steamLink=edits.steamProfile??server.steamProfile??true;
 const tile=(mode:'dark'|'light')=>{const t=themeTokens(mode,accent);return <b key={mode} style={{background:t.bg,'--line':t['border-light'],'--accent':t.accent} as React.CSSProperties}/>};
 return <section className="set-page">
  <div className="pagehead"><h1>{tr('Settings')}</h1></div>
  <nav className="set-nav" aria-label={tr('Settings sections')}>{SECTIONS.map(s=><button type="button" key={s.id} aria-current={section===s.id?'true':undefined} onClick={()=>{setSection(s.id);window.scrollTo(0,0)}}>{s.label}{s.fields.some(f=>changed.includes(f))&&<i className="set-dot" role="img" aria-label={tr('Unsaved changes')}/>}</button>)}</nav>
  <div className="set-body">
   <section hidden={section!=='profile'} aria-labelledby="set-t-profile"><h2 id="set-t-profile">{tr('How others see you')}</h2>
    <div className="set-card"><Avatar name={me?.display_name??'?'} hash={me?.avatar_hash}/><div className="set-card-who"><strong>{me?.display_name}</strong><span>{me?.identity_verified?<b className="profile-badge verified">{tr('✓ Steam verified')}</b>:<b className="profile-badge">{tr('Demo account')}</b>}<RepBadge at={badgeAt}/></span></div>
     <ul><li className={steamLink?'on':''}>{steamLink?tr('With a link to your Steam profile'):tr('Without a link to your Steam profile')}</li><li className={seen?'on':''}>{seen?tr('In Traders while you have skins on the Market'):tr('You are not in Traders')}</li></ul></div>
    <div className="set-rows"><div className="set-row"><div><span className="set-name"><label htmlFor="set-directory"><strong>{tr('Show me in Traders')}</strong></label><Info about={tr('Show me in Traders')}>{tr('While you have skins on the Market, anyone signed in sees your name and the estimated value of those skins. The rest of your inventory is not counted.')}</Info></span></div><input id="set-directory" type="checkbox" role="switch" checked={seen} disabled={server.visible===null} onChange={e=>edit({visible:e.target.checked})}/></div>
     <div className="set-row"><div><span className="set-name"><label htmlFor="set-steam-profile"><strong>{tr('Show my Steam profile')}</strong></label><Info about={tr('Show my Steam profile')}>{tr('A link to it on your SkinTandem profile. Whoever trades with you still sees it on Steam.')}</Info></span></div><input id="set-steam-profile" type="checkbox" role="switch" checked={steamLink} disabled={server.steamProfile===null} onChange={e=>edit({steamProfile:e.target.checked})}/></div>
     <RepBadgeRequest api={api} moderator={!!me?.is_moderator} row onGranted={setBadgeAt}/></div></section>
   <section hidden={section!=='steam'} aria-labelledby="steam-title"><h2 id="steam-title">{tr('Steam trading')}</h2><div className="set-rows"><TradingSetupPanel api={api} onChanged={onSetupChanged}/>
    {canHaveExtension()&&<div className="set-row"><div><span className="set-name"><strong>{tr('Browser extension')}</strong><Info about={tr('Browser extension')}>{tr('Optional. It adds the agreed items when you open the offer on Steam.')}</Info></span><small>{ext?installedText(ext):tr('Not installed')}</small></div><div className="set-row-actions"><button type="button" className="btn outline sm" onClick={onExtension}>{ext?tr('How it works'):tr('Set up the extension')}</button></div></div>}</div></section>
   <section hidden={section!=='listings'} aria-labelledby="defaults-title"><h2 id="defaults-title">{tr('Your new listings')}</h2>
    {known&&<PriceLine estimate={100_00} ask={ask} floor={floor}/>}
    <div className="set-rows">
     <div className="set-row"><div><span className="set-name"><label htmlFor="set-margin"><strong>{tr('Asking margin')}</strong></label><Info about={tr('Asking margin')}>{tr('Added to the market estimate to get your asking value.')}</Info></span></div><span className="set-num"><input id="set-margin" inputMode="text" className="input" value={margin} onChange={e=>edit({margin:e.target.value})} onKeyDown={onEnter} disabled={server.margin===null}/>%</span></div>
     <div className="set-row"><div><span className="set-name"><label htmlFor="set-discount"><strong>{tr('Maximum discount')}</strong></label><Info about={tr('Maximum discount')}>{tr('How far below your asking value. Other traders get a warning under it; offers are never blocked.')}</Info></span></div><span className="set-num"><input id="set-discount" inputMode="decimal" className="input" placeholder={tr('None')} value={discount} onChange={e=>edit({discount:e.target.value})} onKeyDown={onEnter} disabled={server.margin===null}/>%</span></div>
     {server.auto!==null&&<AutoListSetting on={edits.auto??server.auto} min={autoMin} onChange={on=>edit({auto:on})} onMin={x=>edit({autoMin:x})} onEnter={onEnter}/>}
    </div></section>
   <section hidden={section!=='device'} aria-labelledby="device-title"><h2 id="device-title">{tr('This device')}<Info about={tr('This device')}>{tr('Only here. Your other devices keep their own.')}</Info></h2><div className="set-rows">
    <div className="set-row"><strong>{tr('Mode')}</strong><div className="set-modes" role="group" aria-label={tr('Mode')}>{(['dark','light','system'] as const).map(x=><button type="button" className="set-mode" key={x} aria-pressed={mode===x} onClick={()=>edit({mode:x})}><i aria-hidden="true">{x==='system'?[tile('dark'),tile('light')]:tile(x)}</i>{x==='system'?tr('System'):x==='dark'?tr('Dark'):tr('Light')}</button>)}</div></div>
    <div className="set-row"><strong>{tr('Accent colour')}</strong><div className="set-accents" role="group" aria-label={tr('Accent colour')}>{ACCENTS.map(a=><button type="button" className="set-accent" key={a.id} aria-pressed={accent===a.id} aria-label={a.name} title={a.name} onClick={()=>edit({accent:a.id})}><i style={{background:themeTokens(preview,a.id).accent}} aria-hidden="true"/></button>)}</div></div>
    <div className="set-row"><div><strong>{tr('Language')}</strong></div><LanguagePicker bare value={edits.locale??locale} onPick={l=>edit({locale:l})}/></div>
    <div className="set-row"><div><span className="set-name"><strong>{tr('Currency')}</strong>{rateNote()&&<Info about={tr('Currency')}>{rateNote()}</Info>}</span></div><CurrencyPicker label={false} value={edits.currency??currency} onPick={(c,table)=>{setRates(table);edit({currency:c})}}/></div>
    <PushSetting push={push} checked={edits.push??saved.push??false} onChange={on=>edit({push:on})}/>{!me?.is_moderator&&<HeatmapsSetting checked={edits.heatmaps??heat} onChange={on=>edit({heatmaps:on})}/>}
   </div></section>
   <div className="set-group" hidden={section!=='account'}><section aria-labelledby="notices-title"><h2 id="notices-title">{tr('Notifications')}</h2><div className="set-rows"><div className="set-row"><div><span className="set-name"><label htmlFor="set-skin-alerts"><strong>{tr('Tell me about skins')}</strong></label><Info about={tr('Tell me about skins')}>{tr('When someone lists a skin you are looking for, or one you saved gets cheaper or goes away.')}</Info></span></div><input id="set-skin-alerts" type="checkbox" role="switch" checked={edits.alerts??server.alerts??true} disabled={server.alerts===null} onChange={e=>edit({alerts:e.target.checked})}/></div></div></section><AccountData api={api}/></div>
   <div className={'set-bar'+(dirty||note?' on':'')} role="region" aria-label={tr('Unsaved changes')}>{(dirty||note)&&<div className="set-bar-in">
     <div className="set-bar-text">{dirty&&<strong role="status">{changed.length===1?tr('1 unsaved change'):tr('{0} unsaved changes',changed.length)}</strong>}{note&&<span className={note.tone} role={note.tone==='red'?'alert':'status'}>{note.text}</span>}</div>
     {dirty&&<><button type="button" className="btn outline" disabled={busy} onClick={()=>{setEdits({});setNote(null)}}>{tr('Discard')}</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void save()}>{busy?tr('Saving…'):tr('Save changes')}</button></>}
    </div>}</div>
  </div>
 </section>;
}

/** The two percentages, drawn on a skin of 100: where it is listed and from where the other trader is warned. */
function PriceLine({estimate,ask,floor}:{estimate:number;ask:number;floor:number|null}){
 const all=[estimate,ask,...(floor===null?[]:[floor])],low=Math.min(...all),high=Math.max(...all),span=Math.max(high-low,estimate*.1),at=(v:number)=>(12+76*(v-low+(span-(high-low))/2)/span).toFixed(2)+'%';
 return <figure className="set-price" style={{['--est' as string]:at(estimate),['--ask' as string]:at(ask),['--floor' as string]:at(floor??low)}}>
  <div className="set-price-line" aria-hidden="true">{floor!==null&&<i className="floor"/>}<i className="est"/><i className="ask"/></div>
  <figcaption aria-live="polite"><span className="est"><small>{tr('A skin estimated at')}</small><b>{money(estimate)}</b></span><span className="ask"><small>{tr('is listed for')}</small><b>{money(Math.round(ask))}</b></span><span className="floor"><small>{floor===null?tr('and never warns'):tr('and warns below')}</small><b>{floor===null?'—':money(Math.round(floor))}</b></span></figcaption></figure>;
}

/** Asked when a press or Back would lose what was not saved. */
export function LeaveSettings({onStay,onLeave}:{onStay:()=>void;onLeave:()=>void}){
 return <LocalModal title={tr('Leave without saving?')} onClose={onStay} footer={<><button type="button" className="btn outline" onClick={onLeave}>{tr('Leave without saving')}</button><button type="button" className="btn primary" onClick={onStay}>{tr('Keep editing')}</button></>}><p>{tr('What you changed in Settings has not been saved.')}</p></LocalModal>;
}
