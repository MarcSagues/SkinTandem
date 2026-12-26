// S15-B (ADR-014): the optional SkinTandem Helper browser extension, seen from the site.
// The site never needs it: without it the Steam handoff works exactly as before (items added by hand).
import {useEffect,useState} from 'react';
import {tr} from './i18n';

/** Chrome Web Store page, once published (decision pending, ADR-014). Empty → the page shows how to load it by hand. */
export const EXTENSION_STORE_URL=process.env.NEXT_PUBLIC_EXTENSION_URL||'';
export const EXTENSION_ATTR='data-skintandem-extension';

/** S23-F: phones and the iPhone app have no browser extensions, so there the site does not mention it. */
export const canHaveExtension=(agent=typeof navigator==='undefined'?'':navigator.userAgent)=>!/SkinTandemApp|Android|iPhone|iPad|Mobile/i.test(agent);

// S26-H: the mark alone is not enough. When another extension (an ad blocker, dark mode, a price checker) touches the page before
// it starts, React builds the page again and <html> loses its attributes, ours included: the site then asked for an extension that
// was already there and opened Steam without the skins. So the mark is read as soon as this file loads, and any answer from the
// extension counts too.
const mark=()=>typeof document==='undefined'?null:document.documentElement.getAttribute(EXTENSION_ATTR)||null;
let known=mark();
const NO_VERSION='?';
/** What we know after one more clue: the version when the mark is there, or just that it answered. */
export const extensionSeen=(before:string|null,attr:string|null,answered:boolean):string|null=>attr||before||(answered?NO_VERSION:null);
export const installedText=(ext:string)=>ext===NO_VERSION?tr('Installed'):tr('Installed · v{0}',ext);
/** The extension's version when it is installed and active on this page, else null. */
export function useExtension():string|null{
 const [version,setVersion]=useState<string|null>(null);
 useEffect(()=>{
  const read=(answered:boolean)=>{known=extensionSeen(known,mark(),answered);setVersion(known)};
  const onMark=()=>read(false),onMessage=(e:MessageEvent)=>{if(e.source===window&&e.origin===window.location.origin&&(e.data as {source?:unknown}|null)?.source==='skintandem-ext')read(true)};
  read(false);document.addEventListener('skintandem-extension',onMark);window.addEventListener('message',onMessage);
  if(known===null)window.postMessage({source:'skintandem-web',type:'LINK_STATUS'},window.location.origin);
  return()=>{document.removeEventListener('skintandem-extension',onMark);window.removeEventListener('message',onMessage)};
 },[]);
 return version;
}

export type HandoffPrefill={code:string;give:{assetId:string;title:string}[];receive:{assetId:string;title:string}[]};
const b64url=(s:string)=>btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
/**
 * Fragment appended to the recipient's Steam trade link. A fragment never reaches Steam's servers or ours; only the
 * extension reads it. Same format as apps/extension/core.js parseHandoff (v1).
 */
export function handoffFragment(p:HandoffPrefill,tradeId:string,origin:string):string{
 return '#skintandem='+b64url(JSON.stringify({v:1,trade:tradeId,code:p.code,origin,give:p.give.map(x=>x.assetId),receive:p.receive.map(x=>x.assetId)}));
}
/** Offer number the extension passes back in /trades/<id>#steamOffer=<n>. Anything else → null. */
export function readOfferFragment(hash:string):string|null{
 const m=/(?:^#|&)steamOffer=([1-9][0-9]{0,19})(?:&|$)/.exec(hash);
 return m?m[1]!:null;
}

// ── S16-B (ADR-014 phase 3): Steam offer states the extension noted on the user's own Steam trade offers pages ──
export type SteamSightingItem={code:string;offerId:string;state:string;seenAt:string};
const SIGHTING_STATES=['ACTIVE','NEEDS_CONFIRMATION','ACCEPTED','DECLINED','CANCELED','COUNTERED','IN_ESCROW','EXPIRED','INVALID'];
export const validSighting=(x:unknown):x is SteamSightingItem=>{const o=x as SteamSightingItem;return !!o&&typeof o==='object'&&/^ST-[A-Z0-9]{8}$/.test(String(o.code))&&/^[1-9][0-9]{0,19}$/.test(String(o.offerId))&&SIGHTING_STATES.includes(String(o.state))&&typeof o.seenAt==='string'&&!isNaN(Date.parse(o.seenAt))};

/**
 * While signed in, asks the extension (if installed) for pending sightings, records them with the user's own session
 * and tells the extension which ones were processed. (Connected, the extension also does it by itself.)
 */
/** Fired after new sightings are recorded, so an open trade room reloads. */
export const SIGHTINGS_EVENT='skintandem-sightings';
export function useExtensionSync(post:(items:SteamSightingItem[])=>Promise<{accepted:unknown[]}>,enabled:boolean,onRecorded:()=>void){
 useEffect(()=>{
  if(!enabled)return;
  let busy=false;
  const ack=(items:unknown[])=>window.postMessage({source:'skintandem-web',type:'OBSERVATIONS_ACK',items},window.location.origin);
  const onMessage=async(e:MessageEvent)=>{
   const d=e.data;
   if(e.source!==window||e.origin!==window.location.origin||!d||d.source!=='skintandem-ext'||d.type!=='OBSERVATIONS'||!Array.isArray(d.items)||!d.items.length||busy)return;
   const items=(d.items as unknown[]).slice(0,50),valid=items.filter(validSighting),invalid=items.filter(x=>!validSighting(x));
   if(invalid.length)ack(invalid);
   if(!valid.length)return;
   busy=true;
   try{const r=await post(valid);ack(valid);if(r.accepted.length){onRecorded();window.dispatchEvent(new Event(SIGHTINGS_EVENT))}}catch{/* keep them for the next try */}finally{busy=false}
  };
  const ask=()=>window.postMessage({source:'skintandem-web',type:'GET_OBSERVATIONS'},window.location.origin);
  window.addEventListener('message',onMessage);document.addEventListener('skintandem-extension',ask);
  ask();const timer=setInterval(ask,60_000);
  return()=>{window.removeEventListener('message',onMessage);document.removeEventListener('skintandem-extension',ask);clearInterval(timer)};
 },[post,enabled,onRecorded]);
}

// ── S16-D (ADR-016), S26-K (ADR-019): the extension's link to this account, with its own limited token ──
/** `canCheck`: a version that opens Steam only when asked (0.6 or later). `looked`: that check did open it. */
export type ExtensionLink={on:boolean;account:string|null;canCheck:boolean;/** 0.7 and later: it can watch the offers by itself, if the person turned it on. */canAuto:boolean;steamAuto:boolean;lastCheck:{at:number;result:string;looked:boolean}|null};
const LINK_EVENT='skintandem-link';
const tell=(message:Record<string,unknown>)=>window.postMessage({source:'skintandem-web',...message},window.location.origin);
/** Asks the extension to look at the person's own Steam offers now, once. Only from a button. */
export const checkOnSteam=()=>tell({type:'CHECK_NOW'});
export const setBackgroundCheck=(on:boolean)=>tell({type:on?'LINK_ON':'LINK_OFF'});
/** ADR-022: only from the switch that explains it. Off until then. */
export const setSteamAuto=(on:boolean)=>tell({type:on?'STEAM_AUTO_ON':'STEAM_AUTO_OFF'});
/** On signing out, the extension forgets this account too. */
export const disconnectExtension=()=>tell({type:'LINK_SIGN_OUT'});
export const readLink=(d:unknown):ExtensionLink|null=>{const x=d as {source?:string;type?:string;on?:unknown;account?:unknown;canCheck?:unknown;canAuto?:unknown;steamAuto?:unknown;lastCheck?:{at?:unknown;result?:unknown;looked?:unknown}|null};
 if(!x||x.source!=='skintandem-ext'||x.type!=='LINK'||typeof x.on!=='boolean')return null;
 return {on:x.on,account:typeof x.account==='string'?x.account:null,canCheck:x.canCheck===true,canAuto:x.canAuto===true,steamAuto:x.steamAuto===true,lastCheck:x.lastCheck&&typeof x.lastCheck.at==='number'?{at:x.lastCheck.at,result:String(x.lastCheck.result),looked:x.lastCheck.looked===true}:null}};
/** While signed in: if the extension is here, its notices are on and it is not connected to this account, connects it. */
export function useExtensionLink(actor:string,token:()=>Promise<{token:string}>,enabled:boolean){
 useEffect(()=>{
  if(!enabled)return;
  let asked=false;
  const onMessage=async(e:MessageEvent)=>{
   if(e.source!==window||e.origin!==window.location.origin)return;
   const link=readLink(e.data);if(!link)return;
   window.dispatchEvent(new CustomEvent(LINK_EVENT,{detail:link}));
   if(!link.on||link.account===actor){asked=false;return}
   if(asked)return;asked=true;
   try{tell({type:'LINK_CONNECT',account:actor,token:(await token()).token})}catch{/* the next visit tries again */}
  };
  const ask=()=>tell({type:'LINK_STATUS'});
  window.addEventListener('message',onMessage);document.addEventListener('skintandem-extension',ask);ask();const timer=setInterval(ask,120_000);
  return()=>{window.removeEventListener('message',onMessage);document.removeEventListener('skintandem-extension',ask);clearInterval(timer)};
 },[actor,token,enabled]);
}
export function useLinkState():ExtensionLink|null{
 const [link,setLink]=useState<ExtensionLink|null>(null);
 useEffect(()=>{const on=(e:Event)=>setLink((e as CustomEvent<ExtensionLink>).detail);window.addEventListener(LINK_EVENT,on);tell({type:'LINK_STATUS'});return()=>window.removeEventListener(LINK_EVENT,on)},[]);
 return link;
}
