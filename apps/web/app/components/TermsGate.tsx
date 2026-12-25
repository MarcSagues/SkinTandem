'use client';
// S26-K (ADR-019): the first time a real account comes in, and again when the terms change. Two boxes, empty, one for each thing, and
// no way around them: the API refuses to trade until both are accepted. Whoever does not want to can sign out or delete the account.
import {useRef,useState} from 'react';
import {tr,locale} from '../i18n';
import type {Api} from '../api-types';
import {useFocusTrap} from '../focus-trap';
import './terms-gate.css';

export default function TermsGate({api,version,onAccepted,onSignOut}:{api:Api;version:string;onAccepted:()=>void;onSignOut:()=>void}){
 const box=useRef<HTMLElement>(null);useFocusTrap(box,true);
 const [adult,setAdult]=useState(false),[terms,setTerms]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[leaving,setLeaving]=useState(false);
 async function run(task:()=>Promise<unknown>,done:()=>void,failed:string){setBusy(true);setError('');try{await task();done()}catch(e){setError(e instanceof Error?e.message:failed);setBusy(false)}}
 const accept=()=>run(()=>api('/me/terms','POST',{version,adult:true,terms:true}),onAccepted,tr('Could not save'));
 const remove=()=>run(()=>api('/me','DELETE',{confirm:'DELETE'}),()=>window.location.assign('/'),tr('Could not delete your account'));
 const page=(path:string,label:string)=><a href={path+'?lang='+locale} target="_blank" rel="noopener">{label}</a>;
 return <div className="modalback" data-top-dialog=""><section ref={box} tabIndex={-1} className="modal terms-gate" role="dialog" aria-modal="true" aria-labelledby="terms-gate-title">
  <header className="modalhead"><h2 id="terms-gate-title">{tr('Before you trade')}</h2></header>
  <div className="modalbody">
   <p>{tr('SkinTandem is only for adults. Tick both boxes to continue.')}</p>
   <label className="terms-check"><input type="checkbox" checked={adult} onChange={e=>setAdult(e.target.checked)}/><span>{tr('I am at least 18 and legally able to accept these terms in my country.')}</span></label>
   <label className="terms-check"><input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)}/><span>{tr('I accept the')} {page('/terms',tr('Terms of use'))}.</span></label>
   <p className="small muted">{tr('What data we use and why:')} {page('/privacy',tr('Privacy'))}.</p>
   {error&&<div className="safety-notice" role="alert">{error}</div>}
   {leaving&&<div className="terms-leave"><p>{tr('This deletes your SkinTandem account and its data. It cannot be undone.')}</p><button type="button" className="btn danger sm" disabled={busy} onClick={()=>void remove()}>{tr('Delete account')}</button> <button type="button" className="btn sm" disabled={busy} onClick={()=>setLeaving(false)}>{tr('Cancel')}</button></div>}
  </div>
  <footer className="modalfoot terms-foot"><span><button type="button" className="textbtn" disabled={busy} onClick={onSignOut}>{tr('Sign out')}</button>{!leaving&&<button type="button" className="textbtn" disabled={busy} onClick={()=>setLeaving(true)}>{tr('Delete my account')}</button>}</span>
   <button type="button" className="btn primary" disabled={busy||!adult||!terms} onClick={()=>void accept()}>{busy?tr('Saving…'):tr('Continue')}</button></footer>
 </section></div>;
}
