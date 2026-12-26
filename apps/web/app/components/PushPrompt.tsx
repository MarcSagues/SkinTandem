'use client';
// S25-C (Marc): "add Chrome notifications if people accept them". Asked where it helps, and never again once dismissed.
import {useState} from 'react';
import {tr} from '../i18n';
import {inApp,noticeHelp,openAppSettings,usePush} from '../push';
import type {Api} from '../api-types';
import './push-prompt.css';

const KEY='skintandem.push-asked';
const dismissed=()=>{try{return localStorage.getItem(KEY)==='1'}catch{return false}};
export default function PushPrompt({api}:{api:Api}){
 const push=usePush(api),[gone,setGone]=useState(dismissed);
 // Just turned on here: say what to do when the first one is not seen.
 if(push.tested&&push.state==='on')return <div className="push-prompt" role="status"><div><strong>{tr('We have sent you a test notification')}</strong><small>{noticeHelp(navigator.userAgent)}</small></div></div>;
 if(gone||push.state!=='off')return null;
 return <div className="push-prompt"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>
  <div><strong>{inApp()?tr('Get notified on this iPhone'):tr('Get notified in this browser')}</strong><small>{push.error||tr('Offers, messages and deadlines, even with SkinTandem closed.')}</small></div>
  <button type="button" className="btn sm primary" disabled={push.busy} onClick={()=>void push.set(true)}>{tr('Turn on')}</button>
  <button type="button" className="iconbtn" aria-label={tr('Do not ask again')} title={tr('Do not ask again')} onClick={()=>{try{localStorage.setItem(KEY,'1')}catch{/* private mode */}setGone(true)}}>×</button></div>;
}
/** Settings: always there, on or off. The tick is only a wish until Save. */
export function PushSetting({push:{state,busy,error,tested,test},checked,onChange}:{push:ReturnType<typeof usePush>;checked:boolean;onChange:(on:boolean)=>void}){
 if(!state)return null;
 return <div className="set-row"><div><label htmlFor="set-push"><strong>{inApp()?tr('Notifications on this iPhone'):tr('Notifications in this browser')}</strong></label><small role={error?'alert':undefined}>{error||(state==='blocked'?(inApp()?tr('You turned them off for SkinTandem in the iPhone.'):tr('You blocked them for this site. Allow them in the browser, next to the address.')):state==='unsupported'?(inApp()?tr('Update the app to receive them.'):tr('This browser cannot show them. On iPhone, add SkinTandem to the home screen first.')):tr('Offers, messages and deadlines, even with SkinTandem closed.'))}</small>
   {state==='blocked'&&inApp()&&<small><button type="button" className="textbtn" onClick={openAppSettings}>{tr('Open the iPhone\'s settings')}</button></small>}
   {state==='on'&&<small className="push-test"><button type="button" className="textbtn" disabled={busy} onClick={()=>void test()}>{tr('Send me a test')}</button>{tested&&<span role="status"> {noticeHelp(navigator.userAgent)}</span>}</small>}</div>
  <input id="set-push" type="checkbox" role="switch" checked={checked} disabled={busy||state==='blocked'||state==='unsupported'} onChange={e=>onChange(e.target.checked)}/></div>;
}
