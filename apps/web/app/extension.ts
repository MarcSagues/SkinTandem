// S15-B (ADR-014): the optional SkinTandem Helper browser extension, seen from the site.
// The site never needs it: without it the Steam handoff works exactly as before (items added by hand).
import {useEffect,useState} from 'react';

/** Chrome Web Store page, once published (decision pending, ADR-014). Empty → the page shows how to load it by hand. */
export const EXTENSION_STORE_URL=process.env.NEXT_PUBLIC_EXTENSION_URL||'';
export const EXTENSION_ATTR='data-skintandem-extension';

/** S23-F: phones and the iPhone app have no browser extensions, so there the site does not mention it. */
export const canHaveExtension=(agent=typeof navigator==='undefined'?'':navigator.userAgent)=>!/SkinTandemApp|Android|iPhone|iPad|Mobile/i.test(agent);

/** The extension's version when it is installed and active on this page, else null. It marks <html> and fires an event. */
export function useExtension():string|null{
 const [version,setVersion]=useState<string|null>(null);
 useEffect(()=>{
  const read=()=>setVersion(document.documentElement.getAttribute(EXTENSION_ATTR)||null);
  read();document.addEventListener('skintandem-extension',read);
  return()=>document.removeEventListener('skintandem-extension',read);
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
 * and tells the extension which ones were processed. The extension never calls the API itself.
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
