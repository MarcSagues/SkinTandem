// S15-B (ADR-014): the optional SkinTandem Helper browser extension, seen from the site.
// The site never needs it: without it the Steam handoff works exactly as before (items added by hand).
import {useEffect,useState} from 'react';

/** Chrome Web Store page, once published (decision pending, ADR-014). Empty → the page shows how to load it by hand. */
export const EXTENSION_STORE_URL=process.env.NEXT_PUBLIC_EXTENSION_URL||'';
export const EXTENSION_ATTR='data-skintandem-extension';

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
