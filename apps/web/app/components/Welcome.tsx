'use client';
// S25-C (Marc): the first time someone comes in, one list with what to set up. Each step can be done right there or later.
import {useEffect,useState} from 'react';
import {tr} from '../i18n';
import {usePush} from '../push';
import {canHaveExtension,useExtension,EXTENSION_STORE_URL} from '../extension';
import type {Api,TradingSetupStatus} from '../api-types';
import {LocalModal} from './Market';
import './welcome.css';

const key=(actor:string)=>'skintandem.welcome.'+actor;
export const welcomeSeen=(actor:string)=>{try{return localStorage.getItem(key(actor))==='1'}catch{return true}};
export const markWelcome=(actor:string)=>{try{localStorage.setItem(key(actor),'1')}catch{/* private mode */}};
type Auto={available:boolean;on:boolean;minMinor:number};

export default function Welcome({api,name,onTradeUrl,onExtension,onClose}:{api:Api;name:string;onTradeUrl:()=>void;onExtension:()=>void;onClose:()=>void}){
 const [setup,setSetup]=useState<TradingSetupStatus|null>(null),[auto,setAuto]=useState<Auto|null>(null),[error,setError]=useState('');
 const push=usePush(api),ext=useExtension();
 useEffect(()=>{let live=true;const read=()=>{api<TradingSetupStatus>('/me/trading-setup').then(s=>{if(live)setSetup(s)}).catch(()=>{})};read();window.addEventListener('focus',read);
  return()=>{live=false;window.removeEventListener('focus',read)}},[api]);
 useEffect(()=>{let live=true;api<Auto>('/me/auto-list').then(a=>{if(live)setAuto(a)}).catch(()=>{});return()=>{live=false}},[api]);
 async function turnAuto(){setError('');try{setAuto(await api<Auto>('/me/auto-list','PUT',{on:true,minMinor:auto?.minMinor??0}))}catch(e){setError(e instanceof Error?e.message:tr('Could not save'))}}
 const isPublic=setup?.inventory.visibility==='PUBLIC';
 const steps=[
  {id:'url',need:true,done:!!setup?.tradeUrl.configured,title:tr('Add your Trade URL'),text:tr('Without it nobody can send you offers and you cannot list skins.'),action:<button type="button" className="btn sm primary" onClick={onTradeUrl}>{tr('Add')}</button>},
  {id:'public',need:true,done:isPublic,title:tr('Make your Steam inventory public'),text:tr('That is how your skins get here. We check it when your inventory is synced.'),action:<a className="btn sm outline" href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener noreferrer">{tr('Open Steam')}</a>},
  ...(auto?.available?[{id:'auto',need:false,done:auto.on,title:tr('List new skins automatically'),text:tr('Your inventory updates by itself. With this, what is new also goes to the Market.'),action:<button type="button" className="btn sm outline" onClick={()=>void turnAuto()}>{tr('Turn on')}</button>}]:[]),
  ...(push.state==='off'||push.state==='on'?[{id:'push',need:false,done:push.state==='on',title:tr('Turn on notifications'),text:push.error||tr('You have 24 hours to send an agreed offer: do not miss it.'),action:<button type="button" className="btn sm outline" disabled={push.busy} onClick={()=>void push.set(true)}>{tr('Turn on')}</button>}]:[]),
  ...(canHaveExtension()?[{id:'ext',need:false,done:!!ext,title:tr('Install the Chrome extension'),text:tr('It adds the agreed skins to the Steam offer when you press its button. Valve has not authorised it.'),action:EXTENSION_STORE_URL?<a className="btn sm outline" href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer">{tr('Install')}</a>:<button type="button" className="btn sm outline" onClick={onExtension}>{tr('Install')}</button>}]:[]),
 ];
 const done=steps.filter(s=>s.done).length;
 return <LocalModal title={tr('Welcome, {0}',name)} onClose={onClose} footer={<button type="button" className="btn primary" onClick={onClose}>{done===steps.length?tr('Start trading'):tr('Continue')}</button>}>
  <div className="welcome">
   <p>{tr('Get ready in a couple of minutes. {0} of {1} done.',done,steps.length)}</p>
   {error&&<div className="mi-feedback red" role="alert">{error}</div>}
   <ol>{steps.map(s=><li key={s.id} className={s.done?'done':''}><span className="welcome-mark" aria-hidden="true">{s.done?'✓':''}</span><div><strong>{s.title}{s.need&&!s.done&&<em>{tr('Needed')}</em>}</strong><small>{s.text}</small></div>{s.done?<span className="welcome-ok">{tr('Done')}</span>:s.action}</li>)}</ol>
   <p className="welcome-safe"><strong>{tr('Stay safe:')}</strong> {tr('you always accept on Steam. We never ask for your Steam password, codes or API key. Whoever does, is trying to scam you.')}</p>
   <small className="welcome-later">{tr('Everything can be changed later in Settings.')}</small>
  </div>
 </LocalModal>;
}
