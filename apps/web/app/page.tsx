'use client';
import dynamic from 'next/dynamic';
import Brandmark from './components/Brandmark';
import {tr} from './i18n';
import {useCallback,useEffect,useRef,useState} from 'react';
import SignIn,{type LoginCapabilities} from './components/SignIn';
import {requestJson,NETWORK_ERROR} from './http';
import {applyAppearance,loadAppearance} from './themes';
import {arrival,countVisit,watchErrors} from './arrival';
import {disconnectExtension} from './extension';
import {apiBase} from './api-base';
import {refreshRate} from './currency';
import {readRates} from './components/CurrencyPicker';
import {DEMO_ACCOUNTS,type SessionInfo} from './session-info';
const Splash=()=><main className="splash" role="status"><Brandmark/><span className="sr-only" suppressHydrationWarning>{tr('Checking session…')}</span></main>;
// S26-T: each kind of visit downloads only its own part. The import starts as soon as the address says which one it will be.
const loadWorkspace=()=>import('./components/Workspace'),loadGuestMarket=()=>import('./components/GuestMarket');
const Workspace=dynamic(loadWorkspace,{ssr:false,loading:Splash}),GuestMarket=dynamic(loadGuestMarket,{ssr:false,loading:Splash});
const onMarket=()=>/^\/market\/?$/.test(window.location.pathname);
/** Someone has used the site from this browser: the notes that remember which help was already seen (Welcome.tsx). */
const beenHere=()=>{try{return Object.keys(localStorage).some(k=>k.startsWith('skintandem.welcome.'))}catch{return true}};
const RETURN_KEY='skintandem.return';
const keepReturnPath=()=>{try{sessionStorage.setItem(RETURN_KEY,window.location.pathname+window.location.search)}catch{/* Private mode: the Market is a fine place to land. */}};
const LOGIN_ERRORS:Record<string,string>={STEAM_CHALLENGE_INVALID:tr('The Steam sign-in expired or was opened in another browser. Try again.'),STEAM_ASSERTION_INVALID:tr('Steam could not confirm the sign-in. Try again.'),STEAM_ASSERTION_REPLAY:tr('That Steam sign-in was already used. Try again.'),STEAM_VERIFICATION_UNAVAILABLE:tr('Steam is not answering right now. Try again in a few minutes.'),STEAM_ACCOUNT_CONFLICT:tr('This Steam account needs a manual review. Contact support.'),RATE_LIMITED:tr('Too many attempts. Wait a minute and try again.')};
export default function Page(){
 // S06-A: appearance is applied before anything else renders; 'System' follows the OS setting live.
 useEffect(()=>{const a=loadAppearance();applyAppearance(a);if(typeof matchMedia!=='function')return;const q=matchMedia('(prefers-color-scheme: light)'),on=()=>applyAppearance(loadAppearance());q.addEventListener('change',on);return()=>q.removeEventListener('change',on)},[]);
 useEffect(()=>{void refreshRate(readRates)},[]);
 useEffect(watchErrors,[]);
 // S26-T: the first page and the Market do not wait for the session check when nobody has signed in here before.
 const [fresh,setFresh]=useState(false);
 useEffect(()=>{if(onMarket())void loadGuestMarket();if(beenHere())void loadWorkspace();else if(onMarket()||window.location.pathname==='/')setFresh(true)},[]);
 const [loginError,setLoginError]=useState('');
 // After a failed Steam sign-in the API redirects with ?login=failed&reason=CODE. Show it once, then clean the URL.
 useEffect(()=>{const p=new URLSearchParams(window.location.search);if(p.get('login')!=='failed')return;setLoginError(LOGIN_ERRORS[p.get('reason')??'']??tr('Steam sign-in failed. Try again.'));window.history.replaceState(window.history.state,'',window.location.pathname)},[]);
 const [session,setSession]=useState<SessionInfo|null>(null),[checking,setChecking]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[capabilities,setCapabilities]=useState<LoginCapabilities|null|undefined>(undefined);
 const current=useRef<SessionInfo|null>(null),action=useRef(false);
 const setActive=useCallback((value:SessionInfo|null)=>{current.current=value;setSession(value)},[]);
 const restore=useCallback(async()=>{try{const r=await requestJson(apiBase()+'/auth/session');if(r.status===401){setActive(null);return}if(!r.ok)throw Error(tr('We could not check your session. Try again.'));setActive(r.data as unknown as SessionInfo);setError('')}catch(e){setError(e instanceof Error?e.message:NETWORK_ERROR)}finally{setChecking(false)}},[setActive]);
 const connect=useCallback(()=>{setCapabilities(undefined);setError('');void restore();void requestJson(apiBase()+'/auth/capabilities').then(r=>setCapabilities(r.ok?r.data as unknown as LoginCapabilities:null)).catch(()=>setCapabilities(null))},[restore]);
 useEffect(()=>{connect()},[connect]);
 const invalid=useCallback((csrf:string)=>{if(current.current?.csrfToken!==csrf||action.current)return;setActive(null);setChecking(true);void restore()},[restore,setActive]);
 async function signIn(actor:string){if(action.current)return;action.current=true;setBusy(true);setError('');try{const r=await fetch(apiBase()+'/auth/demo',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({actor}),cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.message||tr('Unable to sign in'));setActive(data as SessionInfo)}catch(e){setError(e instanceof Error?e.message:NETWORK_ERROR)}finally{action.current=false;setBusy(false)}}
 async function signOut(){const active=current.current;if(!active||action.current)return;action.current=true;setBusy(true);setError('');try{const r=await fetch(apiBase()+'/auth/logout',{method:'POST',credentials:'include',headers:{'content-type':'application/json','x-csrf-token':active.csrfToken}});if(!r.ok&&r.status!==401)throw Error(tr('Could not sign out. Try again.'));disconnectExtension();setActive(null)}catch(e){setError(e instanceof Error?e.message:NETWORK_ERROR)}finally{action.current=false;setBusy(false)}}
 // Only people without a session are visitors.
 useEffect(()=>{if(!checking&&!session)countVisit()},[checking,session]);
 if(checking&&!fresh)return <Splash/>;
 if(session)return <>{error&&<div className="safety-notice" role="alert">{error}</div>}<Workspace key={session.csrfToken} session={session} onActor={id=>void signIn(id)} onLogout={()=>void signOut()} authBusy={busy} onInvalid={invalid}/></>;
 const steam=capabilities?.steamSignIn;
 const options={capabilities,error:error||loginError,busy,demoAccounts:DEMO_ACCOUNTS,onDemo:(a:string)=>void signIn(a),onRetry:connect,onSteam:keepReturnPath,
  steamHref:steam?.available&&steam.startPath?apiBase().replace(/\/api\/v1$/,'')+steam.startPath+(arrival==='direct'?'':'?src='+encodeURIComponent(arrival)):null};
 // S20-E: the Market is open to visitors; every other screen is about the person's own account.
 if(onMarket())return <GuestMarket {...options} base={apiBase()}/>;
 return <SignIn {...options} listingsUrl={apiBase()+'/public/listings'}/>;
}
