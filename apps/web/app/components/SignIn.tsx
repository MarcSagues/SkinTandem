'use client';
// S06-E: what a visitor sees before signing in. Says what SkinTandem is in one screen; the demo keeps its account list.
import Brandmark from './Brandmark';
import LanguagePicker from './LanguagePicker';
import CurrencyPicker from './CurrencyPicker';
import {inApp} from '../push';
import {locale,tr} from '../i18n';
import Info from './Info';
import {nameOf} from '../api-types';
import {useEffect,useState} from 'react';
import dynamic from 'next/dynamic';
import {requestJson} from '../http';
import type {Now} from './SwapStage';
import SiteFooter from './SiteFooter';
import HeatmapsPrompt from './HeatmapsPrompt';
import {arrival} from '../arrival';
import './terms-gate.css';

export type LoginCapabilities={mode:'local-demo'|'steam';demoSignIn:boolean;steamSignIn:{available:boolean;reason:string;startPath?:string}};
const STEPS=[[tr('Find a trader'),tr('List your skins or say what you want. Matches show who has it and what they accept.')],
 [tr('Agree the exact items'),tr('Offer, counter and chat until you both accept the same items, with reference prices on both sides.')],
 [tr('Swap on Steam'),tr('Send the offer from your own Steam account. SkinTandem never holds skins or money.')]] as const;

// S26-T: the skins under the fold and what draws them come after the first page.
const MarketNow=dynamic(()=>import('./MarketNow'),{ssr:false});
const SwapStage=dynamic(()=>import('./SwapStage'),{ssr:false,loading:()=><section className="stage" aria-hidden="true"/>});
export type SignInProps={onSteam:()=>void;capabilities:LoginCapabilities|null|undefined;error:string;busy:boolean;demoAccounts:readonly string[];steamHref:string|null;onDemo:(actor:string)=>void;onRetry:()=>void};
// The next page is a full load: the link carries where the visit came from, and nothing is saved on the device.
const from=arrival==='direct'?'':'?utm_source='+encodeURIComponent(arrival);
export default function SignIn({capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry,onSteam,listingsUrl}:SignInProps&{listingsUrl:string}){
 const now=useMarketNow(listingsUrl);
 return <><header className="topbar"><span className="brand"><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></span><div className="topright"><CurrencyPicker short/><LanguagePicker/></div></header>
  <main className="main landing" data-clarity-unmask="true">
   <section className="landing-copy"><h1>{tr('Trade CS2 skins, skin for skin')}</h1>
    <p>{tr('Agree a swap directly with another player and complete it on Steam. No deposits, no balance, no fees.')}</p>
    <p className="landing-browse"><a className="btn" href={'/market'+from}>{tr('Browse the whole Market')}</a> <a className="landing-how" href={'/how-it-works?lang='+locale}>{tr('How it works and how to stay safe')}</a></p>
   </section>
   <SwapStage items={now?.items??[]}/>
   <section className="landing-card" aria-labelledby="signin-title">
    <h2 id="signin-title">{tr('Sign in')}</h2>
    <SignInOptions {...{capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry,onSteam}}/>
   </section>
   <ol className="landing-steps">{STEPS.map(([t,d])=><li key={t}><h2>{t}</h2><p>{d}</p></li>)}</ol>
  </main><MarketNow data={now}/><SiteFooter/><HeatmapsPrompt/></>;
}
/** S20-E: the same ways to sign in, on the landing and in the dialog a visitor gets when making an offer. */
export function SignInOptions({capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry,onSteam}:SignInProps){
 const demo=capabilities?.demoSignIn===true,[remember,setRemember]=useState(false);
 // S26-AJ (Marc): the phone is one person's, so the app starts with it ticked. In a browser it stays their choice.
 useEffect(()=>{if(inApp())setRemember(true)},[]);
 return <>
    {error&&<div role="alert" className="safety-notice">{error}</div>}
    {capabilities===null?<><p className="muted">{tr('SkinTandem is not answering right now.')}</p><button className="btn outline full" onClick={onRetry}>{tr('Try again')}</button></>
     :<>{demo&&<><p className="muted">{tr('Local demo with fictional accounts and items.')}</p><div className="auth-accounts">{demoAccounts.map(actor=><button key={actor} className="btn outline auth-account" disabled={busy} onClick={()=>onDemo(actor)}><span className="avatar" aria-hidden="true">{nameOf(actor).slice(0,2).toUpperCase()}</span><strong>{nameOf(actor)}</strong><span>›</span></button>)}</div></>}
      {(steamHref||capabilities===undefined)&&<>{/* While it connects, the same card with the button off: nothing moves when the answer arrives. */}
       {!steamHref?<button className="btn primary full" disabled aria-busy="true"><span role="status">{tr('Connecting…')}</span></button>:<a className="btn primary full" href={steamHref+(remember?(steamHref.includes('?')?'&':'?')+'remember=1':'')} onClick={onSteam}>{tr('Sign in with Steam')}</a>}
       <div className="signin-keep"><label className="signin-remember"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/><span>{tr('Remember me on this device')}</span></label><Info about={tr('Remember me on this device')}>{tr('For 180 days. Otherwise you are signed out when you close the browser.')}</Info></div>
       <ul className="landing-trust"><li>{tr('You sign in on Steam\'s own page. We never see your password or Steam Guard codes.')}</li><li>{tr('Check that the address starts with')}{' '}<span className="mono">{tr('https://steamcommunity.com')}</span>.</li></ul>
       <p className="small muted">{tr('Only for people aged 18 or over. The first time, we ask you to accept the')}{' '}<a href="/terms">{tr('Terms')}</a>. {tr('What data we use and why:')} <a href="/privacy">{tr('Privacy')}</a>.</p></>}</>}
 </>;
}

/** S06-J: a visitor sees real skins before signing in. No trader names: those are only for members. */
function useMarketNow(url:string){
 const [data,setData]=useState<Now|null>(null);
 useEffect(()=>{let live=true;void requestJson(url).then(r=>{if(live&&r.ok)setData(r.data as unknown as Now)}).catch(()=>{});return()=>{live=false}},[url]);
 return data;
}
