// S26-E: Microsoft Clarity, only for whoever says yes. Until then nothing of Microsoft is loaded. All text is hidden before it leaves the
// browser (layout.tsx), except the public pages. Moderators and the iPhone app never load it.
import {CLARITY_ID} from './site';
const KEY='skintandem.heatmaps';
type Clarity=((...a:unknown[])=>void)&{q?:unknown[][]};
type W=Window&{clarity?:Clarity};
export type Answer='yes'|'no'|null;
export const heatmapsAvailable=()=>!!CLARITY_ID&&typeof window!=='undefined'&&!/SkinTandemApp/.test(navigator.userAgent);
export const answer=():Answer=>{try{const v=localStorage.getItem(KEY);return v==='yes'||v==='no'?v:null}catch{return 'no'}};
export function startHeatmaps(){
 const w=window as W;if(!heatmapsAvailable()||answer()!=='yes'||w.clarity)return;
 const c:Clarity=(...a)=>{(c.q=c.q??[]).push(a)};w.clarity=c;
 c('consentv2',{ad_Storage:'denied',analytics_Storage:'granted'});
 const s=document.createElement('script');s.async=true;s.src='https://www.clarity.ms/tag/'+CLARITY_ID;document.head.append(s);
}
/** Saying no after a yes also removes its cookies; the page reloads so that nothing of it keeps running. */
export function setAnswer(on:boolean){
 try{localStorage.setItem(KEY,on?'yes':'no')}catch{/* private mode: asked again next time */}
 const w=window as W;
 if(on)startHeatmaps();else if(w.clarity){w.clarity('consentv2',{ad_Storage:'denied',analytics_Storage:'denied'});setTimeout(()=>window.location.reload(),400)}
}
