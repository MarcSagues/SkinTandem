'use client';
// S20-E (Marc, 2026-12-23): the whole Market without signing in. Same screen as for traders, read from the public
// endpoints: no owner, no SteamID. Making an offer, listing or asking for a skin opens the sign-in dialog, and Steam
// brings the person back to the same skin.
import Brandmark from './Brandmark';
import {tr,locale} from '../i18n';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {requestJson} from '../http';
import {friendlyError} from '../trade-view';
import {type Api} from '../api-types';
import {pageTitle} from '../routes';
import {useFocusTrap} from '../focus-trap';
import Market,{type MarketMemory} from './Market';
import LanguagePicker from './LanguagePicker';
import CurrencyPicker from './CurrencyPicker';
import SiteFooter from './SiteFooter';
import HeatmapsPrompt from './HeatmapsPrompt';
import {SignInOptions,type SignInProps} from './SignIn';
import './guest-market.css';

/** The visitor's API: the Market's own requests, sent to the public endpoints. */
export const publicPath=(path:string)=>'/public'+path;
function SignInDialog({onClose,...options}:SignInProps&{onClose:()=>void}){
 const box=useRef<HTMLElement>(null);useFocusTrap(box,true);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();onClose()}};window.addEventListener('keydown',key,true);
  return()=>window.removeEventListener('keydown',key,true)},[onClose]);
 return <div className="modalback guest-signin" data-top-dialog="" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <section ref={box} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-labelledby="guest-signin-title">
   <header className="modalhead"><h2 id="guest-signin-title">{tr('Sign in to trade')}</h2><button className="iconbtn" aria-label={tr('Close dialog')} onClick={onClose}>×</button></header>
   <div className="modalbody landing-card"><p>{tr('You need your Steam account to see who has a skin, make offers and list yours. You come back to this page.')}</p><SignInOptions {...options}/></div>
  </section></div>;
}
export default function GuestMarket({base,...options}:SignInProps&{base:string}){
 const [asking,setAsking]=useState(false),memory=useRef<MarketMemory|null>(null);
 const ask=useCallback(()=>setAsking(true),[]),close=useCallback(()=>setAsking(false),[]);
 const api:Api=useMemo(()=>async<T,>(path:string)=>{const {ok,data}=await requestJson(base+publicPath(path),{credentials:'omit'});if(!ok)throw Error(friendlyError(data.error,data.message));return data as T},[base]);
 useEffect(()=>{document.documentElement.lang=locale;document.title=pageTitle({tab:'Market'},0)},[]);
 return <><a className="skip" href="#content">{tr('Skip to content')}</a>
  <header className="topbar"><a className="brand" href="/" aria-label={tr('SkinTandem home')}><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></a><div className="topright"><CurrencyPicker short/><LanguagePicker/><button className="btn primary" onClick={ask}>{tr('Sign in')}</button></div></header>
  <main id="content" className="main" data-clarity-unmask="true">
   <Market api={api} onSignIn={ask} onMakeOffer={ask} onProfile={ask} onNewRequest={ask} onInventory={ask} memory={memory}/>
  </main><SiteFooter/><HeatmapsPrompt/>
  {asking&&<SignInDialog {...options} onClose={close}/>}</>;
}
