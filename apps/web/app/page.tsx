'use client';
import Brandmark from './components/Brandmark';
import {tr,trServer,locale,intl} from './i18n';
import {useCallback,useEffect,useRef,useState} from 'react';
import Settings,{LeaveSettings} from './components/Settings';
import ExtensionPage from './components/ExtensionPage';
import {useExtensionSync,useExtensionLink,disconnectExtension,type SteamSightingItem} from './extension';
import UserMenu from './components/UserMenu';
import SiteFooter from './components/SiteFooter';
import {inApp} from './push';
import HeatmapsPrompt from './components/HeatmapsPrompt';
import SignIn,{type LoginCapabilities} from './components/SignIn';
import GuestMarket from './components/GuestMarket';
import './components/guest-market.css';
import {CardSkeleton,RowSkeleton} from './components/Skeleton';
import {requestJson,NETWORK_ERROR} from './http';
import {applyAppearance,loadAppearance} from './themes';
import {friendlyError,precheckMessage} from './trade-view';
import PushPrompt from './components/PushPrompt';
import {arrival,countVisit,watchErrors} from './arrival';
import Welcome,{markWelcome,welcomeSeen} from './components/Welcome';
import TermsGate from './components/TermsGate';
import {renewPush,turnOff} from './push';
import {type Api,type Listing,type Item,type Prefill,type TradeSummary,type Notification,type Me,nameOf,rememberName} from './api-types';
import {ModeContext,type AppMode} from './mode';
import Market,{type MarketMemory} from './components/Market';
import Inventory from './components/Inventory';
import LookingFor from './components/LookingFor';
import TradeRoom,{type Room} from './components/TradeRoom';
import Trades from './components/Trades';
import Traders,{type TradersMemory} from './components/Traders';
import Profile from './components/Profile';
import {apiBase} from './api-base';
import {refreshRate} from './currency';
import {readRates} from './components/CurrencyPicker';
import Moderation from './components/Moderation';
import {AccountNotices} from './components/ModerationDialogs';
import {TradingSetupDialog} from './components/TradingSetup';

import {setOwnItems} from './own-items';
import {parseRoute,routePath,type Route,type Tab,pageTitle} from './routes';
const RETURN_KEY='skintandem.return';
const keepReturnPath=()=>{try{sessionStorage.setItem(RETURN_KEY,window.location.pathname+window.location.search)}catch{/* Private mode: the Market is a fine place to land. */}};
function takeReturnPath(){try{const path=sessionStorage.getItem(RETURN_KEY)||'/';sessionStorage.removeItem(RETURN_KEY);return path}catch{return '/'}}
const baseTabs:Tab[]=['Market','Looking for','Inventory','Trades','Traders'];
const DEMO_ACCOUNTS=['alice','bob','charlie','mod','mod2'];
type SessionInfo={actor:string;csrfToken:string;expiresAt:string;mode:'local-demo'|'steam'};
const LOGIN_ERRORS:Record<string,string>={STEAM_CHALLENGE_INVALID:tr('The Steam sign-in expired or was opened in another browser. Try again.'),STEAM_ASSERTION_INVALID:tr('Steam could not confirm the sign-in. Try again.'),STEAM_ASSERTION_REPLAY:tr('That Steam sign-in was already used. Try again.'),STEAM_VERIFICATION_UNAVAILABLE:tr('Steam is not answering right now. Try again in a few minutes.'),STEAM_ACCOUNT_CONFLICT:tr('This Steam account needs a manual review. Contact support.'),RATE_LIMITED:tr('Too many attempts. Wait a minute and try again.')};
const icons:Record<string,string>={Market:'M3 4h18l-2 15H5L3 4zm4 0 2-2m8 2-2-2M9 10h6', 'Looking for':'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16m6 14 4 4',Inventory:'M3 6l9-4 9 4v13l-9 3-9-3V6zm0 0 9 4 9-4M12 10v12',Trades:'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',Traders:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 10c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 0 1 0 7M18 15.5c2.5 .7 4 2.5 4 5.5',Moderation:'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3zm-3 10 2 2 4-4',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 4h.01'};
function Icon({name}:{name:string}){return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]||icons.help}/></svg>}
function Guide({close}:{close:()=>void}){useEffect(()=>{const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[close]);return <div className="modalback" onClick={close}><section className="modal" role="dialog" aria-modal="true" aria-label={tr('How trading works')} onClick={e=>e.stopPropagation()}><div className="modalhead"><h2>{tr('How trading works')}</h2><button className="iconbtn" aria-label={tr('Close guide')} onClick={close}>×</button></div><div className="modalbody"><div className="guide-step"><span className="guide-icon"><Icon name="Market"/></span><div><h3>{tr('Find a skin')}</h3><p>{tr('Browse listings or post a request for the items you want. Check what the other trader accepts.')}</p></div></div><div className="guide-step"><span className="guide-icon"><Icon name="Trades"/></span><div><h3>{tr('Negotiate together')}</h3><p>{tr('Send a proposal and counter until both traders accept the same revision. You can send multiple offers on the same skin; the first accepted reserves it in SkinTandem.')}</p></div></div><div className="guide-step"><span className="guide-icon"><Icon name="Inventory"/></span><div><h3>{tr('Finish on Steam')}</h3><p>{tr('Review the exact recipient and items on Steam and accept there. SkinTandem never holds skins or money.')}</p></div></div></div><div className="modalfoot"><button className="btn primary" onClick={close}>{tr('Got it')}</button></div></section></div>}
function Workspace({session,onActor,onLogout,authBusy,onInvalid}:{session:SessionInfo;onActor:(id:string)=>void;onLogout:()=>void;authBusy:boolean;onInvalid:(csrf:string)=>void}){
 const actor=session.actor,mode:AppMode=session.mode==='steam'?'steam':'demo';
 const [reloadKey,setReloadKey]=useState(0),[tab,setTab]=useState<Tab>('Market'),[inventory,setInventory]=useState<Item[]>([]),[trades,setTrades]=useState<TradeSummary[]>([]),[notifications,setNotifications]=useState<Notification[]>([]),[room,setRoom]=useState<Room|null>(null),[profile,setProfile]=useState<string|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[showNotes,setShowNotes]=useState(false),[guide,setGuide]=useState(false),[newRequest,setNewRequest]=useState(false),[me,setMe]=useState<Me|null>(null),[notices,setNotices]=useState(false),[setupOpen,setSetupOpen]=useState(false),[welcome,setWelcome]=useState(()=>!welcomeSeen(session.actor));
 useEffect(()=>{setOwnItems(inventory);return()=>setOwnItems(null)},[inventory]);
 const staff=!!(me?.is_moderator||me?.is_reserve_moderator),tabs:Tab[]=staff?[...baseTabs,'Moderation']:baseTabs;
 const api:Api=useCallback(async<T,>(path:string,method='GET',body?:unknown):Promise<T>=>{const {ok,status,data:d}=await requestJson(apiBase()+path,{method,headers:{'content-type':'application/json','x-csrf-token':session.csrfToken},body:body===undefined?undefined:JSON.stringify(body)});if(!ok){if(status===401||d.error==='CSRF_INVALID')onInvalid(session.csrfToken);throw Error(friendlyError(d.error,d.message))}return d as T},[session.csrfToken,onInvalid]);
 const refresh=useCallback(async()=>{try{const [i,t,n,who]=await Promise.all([api<Item[]>('/me/inventory'),api<TradeSummary[]>('/trades'),api<Notification[]>('/notifications'),api<Me>('/me')]);rememberName(who.id,who.display_name,who.avatar_hash);t.forEach(x=>rememberName(x.initiator_id===actor?x.recipient_id:x.initiator_id,x.counterparty_name,x.counterparty_avatar));setReloadKey(k=>k+1);setInventory(i);setTrades(t);setNotifications(n);setMe(who);setError('')}catch(e){setError(e instanceof Error?e.message:NETWORK_ERROR)}finally{setLoading(false)}},[api]);
 // S06-E: the background tick only asks for what changes by itself (trades and notifications), and for the inventory once
 // a minute. It never reloads the Market: doing so threw away the pages loaded while scrolling and cost ~20× more.
 const failures=useRef(0),ticks=useRef(0);
 const poll=useCallback(async()=>{try{
   const heavy=++ticks.current%6===0;
   const [t,n]=await Promise.all([api<TradeSummary[]>('/trades'),api<Notification[]>('/notifications')]);
   t.forEach(x=>rememberName(x.initiator_id===actor?x.recipient_id:x.initiator_id,x.counterparty_name,x.counterparty_avatar));setTrades(t);setNotifications(n);
   if(heavy){const [i,who]=await Promise.all([api<Item[]>('/me/inventory'),api<Me>('/me')]);setInventory(i);setMe(who)}
   failures.current=0;setError('');
  }catch(e){if(++failures.current>=2)setError(e instanceof Error?e.message:NETWORK_ERROR)}},[api,actor]);
 // S16-B: Steam offer states noted by the optional extension, recorded with this session.
 const postSightings=useCallback((items:SteamSightingItem[])=>api<{accepted:unknown[]}>('/me/steam-observations','POST',{items}),[api]);
 // S26-K: a real account does nothing before saying it is 18 and accepting the terms. The demo has no real people.
 const mustAccept=mode==='steam'&&!!me&&!me.terms.accepted,ready=!!me&&!mustAccept;
 useExtensionSync(postSightings,ready,refresh);
 // S16-D: connects the extension, so it can tell when a trade is done and look on Steam when asked.
 const extensionToken=useCallback(()=>api<{token:string}>('/me/extension-token','POST',{}),[api]);
 useExtensionLink(actor,extensionToken,ready);
 useEffect(()=>{void refresh();const t=setInterval(()=>{if(!document.hidden)void poll()},10_000),back=()=>{if(!document.hidden)void poll()};document.addEventListener('visibilitychange',back);return()=>{clearInterval(t);document.removeEventListener('visibilitychange',back)}},[refresh,poll]);
 // S10-O: the screen follows the URL. go() pushes a history entry; Back/Forward (popstate) re-apply the URL.
 const applyRoute=useCallback((r:Route)=>{setTab(r.tab);setProfile(r.profile??null);setRoom(r.trade?{kind:'trade',id:r.trade}:null);setNewRequest(false);setShowNotes(false)},[]);
 // S06-M: Back returns to the same height of the page it came from.
 const scrolls=useRef<Record<string,number>>({}),here=useRef('');const memory=useRef<MarketMemory|null>(null),directory=useRef<TradersMemory|null>(null),toList=useRef(false);
 const pushPath=(path:string,replace=false)=>{if(typeof window==='undefined'||window.location.pathname===path)return;scrolls.current[window.location.pathname]=window.scrollY;here.current=path;const depth=(window.history.state?.depth??0);if(replace)window.history.replaceState({app:true,depth},'',path);else window.history.pushState({app:true,depth:depth+1},'',path)};
 // S26-AF: leaving Settings with changes that were not saved asks first. False: it did not go.
 const unsaved=useRef(false),[leaving,setLeaving]=useState<Route|null>(null);
 const go=(r:Route,replace=false):boolean=>{if(unsaved.current&&(r.tab!=='Settings'||r.profile)){setLeaving(r);return false}applyRoute(r);pushPath(routePath(r),replace);window.scrollTo(0,0);return true};
 const goBack=(fallback:Route)=>{if((window.history.state?.depth??0)>0)window.history.back();else go(fallback,true)};
 useEffect(()=>{
  // S06-J: Steam always comes back to "/"; go on to the page where the person pressed Sign in.
  const [startPath,startSearch='']=(window.location.pathname==='/'?takeReturnPath():window.location.pathname+window.location.search).split('?'),start=parseRoute(startPath!);
  window.history.scrollRestoration='manual';
  // A new-offer draft lives only in memory: after a reload its URL shows the trades list.
  const first=start.draft?{tab:'Trades' as Tab}:start;applyRoute(first);
  const listing=first.tab==='Market'&&!first.profile?new URLSearchParams(startSearch).get('listing'):null;
  window.history.replaceState({app:true,depth:0},'',routePath(first)+(listing?'?listing='+encodeURIComponent(listing):''));here.current=routePath(first);
  if(listing)queueMicrotask(()=>window.dispatchEvent(new PopStateEvent('popstate')));
  const pop=()=>{const r=parseRoute(window.location.pathname);const path=window.location.pathname;if(path===here.current)return;
   if(unsaved.current){window.history.pushState({app:true,depth:(window.history.state?.depth??0)+1},'',here.current);setLeaving(r);return}
   scrolls.current[here.current]=window.scrollY;here.current=path;applyRoute(r.draft?{tab:'Trades'}:r);
   const y=scrolls.current[path]??0,to=()=>window.scrollTo(0,y);to();requestAnimationFrame(()=>requestAnimationFrame(to));setTimeout(()=>{if(y&&Math.abs(window.scrollY-y)>4)to()},150)};
  window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop);
 },[applyRoute]);
 const navigate=(t:Tab)=>{go({tab:t});void refresh()};
 const openDraft=(prefill:Prefill)=>{setProfile(null);setRoom({kind:'draft',prefill});pushPath(routePath({tab:'Trades',draft:true}));window.scrollTo(0,0)};
 // S14-C: before opening an offer, re-read the seller's Steam inventory (at most once a minute); they may have sold the skin elsewhere.
 const [checking,setChecking]=useState<string|null>(null),[gone,setGone]=useState('');
 const makeOffer=async(prefill:Prefill)=>{
  if(!prefill.requestedAssetIds.length){openDraft(prefill);return}
  setChecking(prefill.recipientName);setGone('');
  try{const r=await api<{verified:boolean;missingRequested:string[];missingOffered:string[]}>('/trades/precheck','POST',{recipientId:prefill.recipientId,requestedAssetIds:prefill.requestedAssetIds,offeredAssetIds:prefill.offeredAssetIds});
   const msg=precheckMessage(r,prefill.recipientName);if(msg){setGone(msg);void refresh();return}}
  catch{/* The check is a courtesy: if it cannot run, the offer still opens and sending re-checks on the server. */}
  finally{setChecking(null)}
  openDraft(prefill);
 };
 const openTrade=(id:string,initialSection?:'chat')=>{if(go({tab:'Trades',trade:id}))setRoom({kind:'trade',id,initialSection})};
 const openProfile=(id:string)=>go({tab,profile:id});
 const request=()=>{navigate('Looking for');setNewRequest(true)};
 const unread=notifications.filter(n=>!n.read_at).length,actionCount=trades.filter(t=>t.tab==='Action needed').length,activeTab=room?.kind==='trade'?'Trades':tab;
 // S06-F: the browser tab says where you are and how many trades wait for you.
 const roomTrade=room?.kind==='trade'?trades.find(t=>t.id===room.id):undefined;
 useEffect(()=>{document.documentElement.lang=locale;document.title=pageTitle({tab,profileName:profile?nameOf(profile):undefined,inTrade:!!room,tradeWith:room?.kind==='draft'?room.prefill.recipientName:roomTrade?.counterparty_name},actionCount)},[tab,profile,room,roomTrade?.counterparty_name,actionCount]);
 useEffect(()=>{if(ready)void renewPush(api)},[api,ready]);
 async function readAll(){try{await api('/notifications/read','PATCH');setNotifications(list=>list.map(n=>n.read_at?n:{...n,read_at:new Date().toISOString()}))}catch(e){setError(e instanceof Error?e.message:NETWORK_ERROR)}}
 async function note(n:Notification){try{if(!n.read_at)await api('/notifications/'+n.id+'/read','PATCH');await refresh();if(n.kind==='MODERATION_CASE'){setShowNotes(false);go({tab:'Moderation'})}else if(/^(SANCTION|APPEAL|AGREEMENT_CASE)_/.test(n.kind)){setShowNotes(false);setNotices(true)}else if(n.trade_id)openTrade(n.trade_id,n.kind==='MESSAGE_RECEIVED'?'chat':undefined)}catch(e){setError(e instanceof Error?e.message:tr('Notification unavailable'))}}
 return <ModeContext.Provider value={mode}><a className="skip" href="#content">{tr('Skip to content')}</a><header className="topbar"><button className="brand" onClick={()=>navigate('Market')} aria-label={tr('SkinTandem home')}><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></button><nav className="navlinks" aria-label={tr('Primary')}>{tabs.map(t=><button key={t} className={'navlink '+(activeTab===t?'active':'')} aria-current={activeTab===t?'page':undefined} onClick={()=>navigate(t)}>{tr(t)}{t==='Trades'&&actionCount>0&&<span className="navcount">{actionCount}</span>}</button>)}</nav><div className="topright"><button className="iconbtn" aria-label={tr('How trading works')} onClick={()=>setGuide(true)}><Icon name="help"/></button><button className="iconbtn notification-trigger" aria-label={tr('Notifications ({0} unread)',unread)} aria-expanded={showNotes} onClick={()=>{setShowNotes(x=>!x);void refresh()}}><Icon name="bell"/>{unread>0&&<span className="note-count" aria-hidden="true">{unread>9?'9+':unread}</span>}</button><UserMenu name={nameOf(actor)} avatar={me?.avatar_hash} signedInWith={mode==='demo'?tr('Local demo account'):tr('Signed in with Steam')} busy={authBusy} onAction={a=>{if(a==='profile')openProfile(actor);else if(a==='settings')navigate('Settings');else if(a==='extension')navigate('Extension');else void turnOff(api).then(onLogout,onLogout)}}/></div></header>
 <main id="content" className="main">{leaving&&<LeaveSettings onStay={()=>setLeaving(null)} onLeave={()=>{const r=leaving;unsaved.current=false;setLeaving(null);go(r)}}/>}{checking&&<div className="mod-flash" role="status">{tr('Checking {0}\'s Steam inventory…',checking)}</div>}{gone&&<div className="safety-notice" role="alert">{gone} <button className="btn sm" onClick={()=>setGone('')}>{tr('OK')}</button></div>}{mode==='demo'&&<div className="demo-strip"><small>{tr('Local demo · fictional inventory')}</small><label>{tr('Test account')}{' '}<select className="demo-account" value={actor} disabled={authBusy} onChange={e=>onActor(e.target.value)}>{DEMO_ACCOUNTS.map(a=><option key={a} value={a}>{nameOf(a)}</option>)}</select></label></div>}{me&&!me.is_moderator&&!me.trade_setup.configured&&<div className="restriction-banner setup-banner" role="status"><div><strong>{tr('Add your Steam Trade URL to list skins and trade.')}</strong><p>{tr('Other traders can then send you offers on Steam without being Steam friends.')}</p></div><button className="btn sm primary" onClick={()=>setSetupOpen(true)}>{tr('Set up Steam trading')}</button></div>}{mode==='steam'&&!loading&&me&&!me.is_moderator&&me.trade_setup.configured&&!inventory.length&&tab!=='Inventory'&&!room&&<div className="restriction-banner setup-banner" role="status"><div><strong>{tr('One step left: bring your skins from Steam.')}</strong><p>{tr('With them you can make offers and list what you want to trade.')}</p></div><button className="btn sm primary" onClick={()=>navigate('Inventory')}>{tr('Bring my skins')}</button></div>}{me?.restriction&&<div className="restriction-banner" role="status"><div><strong>{tr('Your account cannot trade until')}{' '}{new Date(me.restriction.ends_at).toLocaleString(intl)}.</strong><p>{trServer(me.restriction.note)} {' '}{tr('You can still read, decline or withdraw offers, and appeal.')}</p></div><button className="btn sm outline" onClick={()=>setNotices(true)}>{tr('Details and appeal')}</button></div>}{error&&<div className="safety-notice root-error" role="alert">{error}{mode==='demo'?tr(' Is the local API running?'):''} <button className="btn sm" onClick={()=>void refresh()}>{tr('Retry')}</button></div>}{loading?(tab==='Trades'?<RowSkeleton label={tr('Loading SkinTandem…')}/>:<CardSkeleton label={tr('Loading SkinTandem…')}/>):room?<TradeRoom key={room.kind==='draft'?'draft-'+actor:room.id} room={room} actor={actor} inventory={inventory} api={api} onBack={()=>goBack({tab:'Trades'})} onSent={openTrade} onRefresh={refresh} onExtension={()=>navigate('Extension')} onProfile={room.kind==='trade'?openProfile:undefined}/>:profile?<Profile key={profile} moderator={!!me?.is_moderator} id={profile} actor={actor} api={api} onOwnInventory={()=>navigate('Inventory')} onMakeOffer={makeOffer} onSettings={()=>navigate('Settings')}/>:tab==='Market'?<>{/* S26-AJ: in the iPhone app, asked once where everybody lands. */}{ready&&inApp()&&<PushPrompt api={api}/>}<Market api={api} reloadKey={reloadKey} onMakeOffer={makeOffer} onProfile={openProfile} onNewRequest={request} onInventory={()=>{toList.current=true;navigate('Inventory')}} memory={memory}/></>:tab==='Inventory'?<Inventory inventory={inventory} api={api} refresh={refresh} onOpenSetup={()=>setSetupOpen(true)} toList={toList}/> :tab==='Settings'?<Settings api={api} me={me} unsaved={unsaved} onSetupChanged={()=>void refresh()} onExtension={()=>navigate('Extension')}/>:tab==='Traders'?<Traders api={api} onProfile={openProfile} onBadge={me&&!me.is_moderator?()=>{go({tab:'Settings'})}:undefined} memory={directory}/>:tab==='Extension'?<ExtensionPage/>:tab==='Moderation'&&staff?<Moderation api={api}/>:tab==='Looking for'?<LookingFor key={actor} actor={actor} inventory={inventory} api={api} onMakeOffer={makeOffer} onRefresh={refresh} initialNewRequest={newRequest}/>:<Trades trades={trades} actor={actor} onOpen={openTrade} onMarket={()=>navigate('Market')}/>}</main><SiteFooter/>
 <nav className="mobile-nav" aria-label={tr('Mobile navigation')}>{tabs.map(t=><button className={activeTab===t?'active':''} key={t} onClick={()=>navigate(t)} aria-current={activeTab===t?'page':undefined}><Icon name={t}/>{tr(t)}{t==='Trades'&&actionCount>0&&<span className="navcount on-icon">{actionCount}</span>}</button>)}</nav>
 {showNotes&&<><div className="drawer-backdrop" onClick={()=>setShowNotes(false)}/><aside className="drawer" aria-label={tr('Notifications')}><div className="panelhead"><h2>{tr('Notifications')}</h2>{unread>0&&<button className="textbtn read-all" onClick={()=>void readAll()}>{tr('Mark all as read')}</button>}<button className="iconbtn" aria-label={tr('Close notifications')} onClick={()=>setShowNotes(false)}>×</button></div><PushPrompt api={api}/><div className="notification-list">{notifications.length?notifications.map(n=><button key={n.id} className={'notification-row '+(!n.read_at?'unread':'')} onClick={()=>void note(n)}><div><strong>{trServer(n.message)}</strong><p>{new Date(n.created_at).toLocaleString(intl)}</p></div>{!n.read_at&&<span className="status accent">{tr('New')}</span>}</button>):<div className="empty compact">{tr('No notifications yet.')}</div>}</div></aside></>}
 {guide&&<Guide close={()=>setGuide(false)}/>}
 {/* S25-C: once per account and device. Never over a trade someone came to see. */}
 {welcome&&!loading&&ready&&me&&!me.is_moderator&&!room&&!setupOpen&&!guide&&<Welcome api={api} name={me.display_name} onTradeUrl={()=>setSetupOpen(true)} onExtension={()=>{markWelcome(actor);setWelcome(false);navigate('Extension')}} onClose={()=>{markWelcome(actor);setWelcome(false)}}/>}
 {setupOpen&&<TradingSetupDialog api={api} onClose={()=>setSetupOpen(false)} onChanged={()=>void refresh()}/>}
 {mustAccept&&me&&<TermsGate api={api} version={me.terms.version} onAccepted={()=>void refresh()} onSignOut={onLogout}/>}
 {ready&&me&&!me.is_moderator&&<HeatmapsPrompt/>}
 {notices&&<AccountNotices api={api} onClose={()=>setNotices(false)} onChanged={()=>void refresh()}/>}</ModeContext.Provider>
}
export default function Page(){
 // S06-A: appearance is applied before anything else renders; 'System' follows the OS setting live.
 useEffect(()=>{const a=loadAppearance();applyAppearance(a);if(typeof matchMedia!=='function')return;const q=matchMedia('(prefers-color-scheme: light)'),on=()=>applyAppearance(loadAppearance());q.addEventListener('change',on);return()=>q.removeEventListener('change',on)},[]);
 useEffect(()=>{void refreshRate(readRates)},[]);
 useEffect(watchErrors,[]);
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
 if(checking)return <main className="splash" role="status"><Brandmark/><span className="sr-only" suppressHydrationWarning>{tr('Checking session…')}</span></main>;
 if(session)return <>{error&&<div className="safety-notice" role="alert">{error}</div>}<Workspace key={session.csrfToken} session={session} onActor={id=>void signIn(id)} onLogout={()=>void signOut()} authBusy={busy} onInvalid={invalid}/></>;
 const steam=capabilities?.steamSignIn;
 const options={capabilities,error:error||loginError,busy,demoAccounts:DEMO_ACCOUNTS,onDemo:(a:string)=>void signIn(a),onRetry:connect,onSteam:keepReturnPath,
  steamHref:steam?.available&&steam.startPath?apiBase().replace(/\/api\/v1$/,'')+steam.startPath+(arrival==='direct'?'':'?src='+encodeURIComponent(arrival)):null};
 // S20-E: the Market is open to visitors; every other screen is about the person's own account.
 if(/^\/market\/?$/.test(window.location.pathname))return <GuestMarket {...options} base={apiBase()}/>;
 return <SignIn {...options} listingsUrl={apiBase()+'/public/listings'}/>;
}
