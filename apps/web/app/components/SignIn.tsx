'use client';
// S06-E: what a visitor sees before signing in. Says what SkinTandem is in one screen; the demo keeps its account list.
import Brandmark from './Brandmark';
import LanguagePicker from './LanguagePicker';
import CurrencyPicker from './CurrencyPicker';
import {locale,tr} from '../i18n';
import {nameOf} from '../api-types';
import {useEffect,useState} from 'react';
import {requestJson} from '../http';
import {money,wearNames} from './Market';
import {Pic,type Picture} from './Swap';
import SiteFooter from './SiteFooter';
import HeatmapsPrompt from './HeatmapsPrompt';
import {arrival} from '../arrival';
import './terms-gate.css';

export type LoginCapabilities={mode:'local-demo'|'steam';demoSignIn:boolean;steamSignIn:{available:boolean;reason:string;startPath?:string}};
const STEPS=[[tr('Find a trader'),tr('List your skins or say what you want. Matches show who has it and what they accept.')],
 [tr('Agree the exact items'),tr('Offer, counter and chat until you both accept the same items, with reference prices on both sides.')],
 [tr('Swap on Steam'),tr('Send the offer from your own Steam account. SkinTandem never holds skins or money.')]] as const;

export type SignInProps={onSteam:()=>void;capabilities:LoginCapabilities|null|undefined;error:string;busy:boolean;demoAccounts:readonly string[];steamHref:string|null;onDemo:(actor:string)=>void;onRetry:()=>void};
// The next page is a full load: the link carries where the visit came from, and nothing is saved on the device.
const from=arrival==='direct'?'':'?utm_source='+encodeURIComponent(arrival);
export default function SignIn({capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry,onSteam,listingsUrl}:SignInProps&{listingsUrl:string}){
 return <><header className="topbar"><span className="brand"><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></span><div className="topright"><CurrencyPicker short/><LanguagePicker/></div></header>
  <main className="main landing" data-clarity-unmask="true">
   <section className="landing-copy"><h1>{tr('Trade CS2 skins, skin for skin')}</h1>
    <p>{tr('Agree a swap directly with another player and complete it on Steam. No deposits, no balance, no fees.')}</p>
    <p className="landing-browse"><a className="btn" href={'/market'+from}>{tr('Browse the whole Market')}</a> <a className="landing-how" href={'/how-it-works?lang='+locale}>{tr('How it works and how to stay safe')}</a></p>
    <ol>{STEPS.map(([t,d],i)=><li key={t}><span aria-hidden="true">{i+1}</span><div><h2>{t}</h2><p>{d}</p></div></li>)}</ol></section>
   <section className="panel landing-card" aria-labelledby="signin-title">
    <h2 id="signin-title">{tr('Sign in')}</h2>
    <SignInOptions {...{capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry,onSteam}}/>
   </section>
  </main><MarketNow url={listingsUrl}/><SiteFooter/><HeatmapsPrompt/></>;
}
/** S20-E: the same ways to sign in, on the landing and in the dialog a visitor gets when making an offer. */
export function SignInOptions({capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry,onSteam}:SignInProps){
 const demo=capabilities?.demoSignIn===true,[remember,setRemember]=useState(false);
 return <>
    {error&&<div role="alert" className="safety-notice">{error}</div>}
    {capabilities===undefined?<p className="muted" role="status">{tr('Connecting…')}</p>
     :capabilities===null?<><p className="muted">{tr('SkinTandem is not answering right now.')}</p><button className="btn outline full" onClick={onRetry}>{tr('Try again')}</button></>
     :<>{demo&&<><p className="muted">{tr('Local demo with fictional accounts and items.')}</p><div className="auth-accounts">{demoAccounts.map(actor=><button key={actor} className="btn outline auth-account" disabled={busy} onClick={()=>onDemo(actor)}><span className="avatar" aria-hidden="true">{nameOf(actor).slice(0,2).toUpperCase()}</span><strong>{nameOf(actor)}</strong><span>›</span></button>)}</div></>}
      {steamHref&&<><a className="btn primary full" href={steamHref+(remember?(steamHref.includes('?')?'&':'?')+'remember=1':'')} onClick={onSteam}>{tr('Sign in with Steam')}</a>
       <label className="signin-remember"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/><span>{tr('Remember me on this device')}<small>{tr('For 30 days. Otherwise you are signed out when you close the browser.')}</small></span></label>
       <ul className="landing-trust"><li>{tr('You sign in on Steam\'s own page. We never see your password or Steam Guard codes.')}</li><li>{tr('We only receive your SteamID and your public Steam name and avatar.')}</li><li>{tr('Check that the address starts with')}{' '}<span className="mono">{tr('https://steamcommunity.com')}</span>.</li></ul>
       <p className="small muted">{tr('Only for people aged 18 or over. The first time, we ask you to accept the')}{' '}<a href="/terms">{tr('Terms')}</a>. {tr('What data we use and why:')} <a href="/privacy">{tr('Privacy')}</a>.</p></>}</>}
 </>;
}

type PublicListing=Picture&{listing_id:string;wear:string|null;price_minor:number};
/** S06-J: a visitor sees real skins before signing in. No trader names: those are only for members. */
function MarketNow({url}:{url:string}){
 const [data,setData]=useState<{total:number;items:PublicListing[]}|null>(null);
 useEffect(()=>{let live=true;void requestJson(url).then(r=>{if(live&&r.ok)setData(r.data as unknown as {total:number;items:PublicListing[]})}).catch(()=>{});return()=>{live=false}},[url]);
 if(!data||data.items.length<4)return null;
 return <section className="landing-now main" aria-labelledby="now-title"><h2 id="now-title">{tr('On the Market now')}</h2><p>{tr('{0} skins waiting for an offer.',data.total)} <a href={'/market'+from}>{tr('See them all')}</a></p>
  <ul>{data.items.map((x,i)=><li key={i}><Pic size="lg" item={x}/><strong title={x.title}><a href={'/market?listing='+encodeURIComponent(x.listing_id)}>{x.title}</a></strong><small>{[wearNames[x.wear??''],x.phase].filter(Boolean).join(' · ')||'\u00a0'}</small><b>{money(x.price_minor)}</b></li>)}</ul></section>;
}
