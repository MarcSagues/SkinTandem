// S25-C (ADR-018): notices from the browser even with SkinTandem closed. Only after the person presses the button.
import {useCallback,useEffect,useState} from 'react';
import {apiBase} from './api-base';
import {locale,tr} from './i18n';
import type {Api} from './api-types';

export type PushState='unsupported'|'blocked'|'off'|'on';
const supported=()=>typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&!/SkinTandemApp/.test(navigator.userAgent);
const script=()=>'/sw.js?lang='+(locale==='es'?'es':'en')+'&api='+encodeURIComponent(apiBase());
export const keyBytes=(k:string)=>Uint8Array.from(atob(k.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const current=async()=>(await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()??null;
const CHANGED='skintandem-push';

export async function turnOn(api:Api):Promise<PushState>{
 if(await Notification.requestPermission()!=='granted')return Notification.permission==='denied'?'blocked':'off';
 const {publicKey}=await api<{publicKey:string}>('/me/push'),key=keyBytes(publicKey);
 await navigator.serviceWorker.register(script(),{updateViaCache:'none'});
 const reg=await navigator.serviceWorker.ready;
 let sub=await reg.pushManager.getSubscription();
 // Made with another key (the site changed it): it would never work.
 if(sub){const old=new Uint8Array(sub.options.applicationServerKey??new ArrayBuffer(0));if(old.length!==key.length||old.some((b,i)=>b!==key[i])){await sub.unsubscribe();sub=null}}
 sub??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 await api('/me/push','POST',{endpoint:sub.endpoint});
 return 'on';
}
/** Also before signing out: the next person at this computer must not get these notices. */
export async function turnOff(api:Api):Promise<void>{
 if(!supported())return;
 const sub=await current().catch(()=>null);if(!sub)return;
 await api('/me/push','DELETE',{endpoint:sub.endpoint}).catch(()=>{});
 await sub.unsubscribe().catch(()=>{});
 window.dispatchEvent(new Event(CHANGED));
}
export function usePush(api:Api){
 const [state,setState]=useState<PushState|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let live=true;
  const read=async()=>{const s:PushState=!supported()?'unsupported':Notification.permission==='denied'?'blocked':await current().catch(()=>null)?'on':'off';if(live)setState(s)};
  void read();window.addEventListener(CHANGED,read);return()=>{live=false;window.removeEventListener(CHANGED,read)};
 },[]);
 const set=useCallback(async(on:boolean)=>{setBusy(true);setError('');
  try{if(on)setState(await turnOn(api));else{await turnOff(api);setState('off')}window.dispatchEvent(new Event(CHANGED))}
  catch{setError(tr('This browser could not turn them on. Try again.'))}finally{setBusy(false)}},[api]);
 return {state,busy,error,set};
}
/** Once per visit to the site: the same browser, now with this account and language. */
export async function renewPush(api:Api){try{if(supported()&&Notification.permission==='granted'&&await current())await turnOn(api)}catch{/* next visit */}}
