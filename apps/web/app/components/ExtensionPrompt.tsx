'use client';
// S25-A (Marc): on every agreed trade, whoever does not have the extension sees what it would do for this very trade.
// "Not now" closes it for this trade; the next agreement asks again.
import {useEffect,useState} from 'react';
import {tr} from '../i18n';
import {useExtension,canHaveExtension,EXTENSION_STORE_URL} from '../extension';
import {LocalModal} from './Market';
import {Pic,type Picture} from './Swap';
import './extension-prompt.css';

const KEY='skintandem.extension-prompt';
export const promptSeen=(raw:string|null):string[]=>{try{const v=JSON.parse(raw??'[]');return Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[]}catch{return []}};
const read=()=>{try{return promptSeen(localStorage.getItem(KEY))}catch{return []}};
export default function ExtensionPrompt({tradeId,give,get,onLearn}:{tradeId:string;give:Picture[];get:Picture[];onLearn?:()=>void}){
 const ext=useExtension(),[open,setOpen]=useState(false),[went,setWent]=useState(false);
 // The extension announces itself a moment after the page loads: wait for it before asking.
 useEffect(()=>{if(ext||!canHaveExtension()||read().includes(tradeId)){setOpen(false);return}const t=setTimeout(()=>setOpen(true),1200);return()=>clearTimeout(t)},[ext,tradeId]);
 if(!open)return null;
 const close=()=>{try{localStorage.setItem(KEY,JSON.stringify([...read(),tradeId].slice(-100)))}catch{/* private mode: it asks again */}setOpen(false)};
 const slots=(items:Picture[],from:string)=><div className={'xp-side '+from}>{items.slice(0,3).map((x,i)=><span key={i} style={{animationDelay:`${.25+i*.12}s`}}><Pic size="md" item={x}/></span>)}</div>;
 return <LocalModal title={tr('Agreed!')} onClose={close} footer={went?<><button className="btn" onClick={close}>{tr('Not now')}</button><button className="btn primary" onClick={()=>window.location.reload()}>{tr('I have installed it')}</button></>
   :<><button className="btn" onClick={close}>{tr('Not now')}</button>{EXTENSION_STORE_URL?<a className="btn primary" href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={()=>setWent(true)}>{tr('Add to Chrome')}</a>:<button className="btn primary" onClick={()=>{close();onLearn?.()}}>{tr('Get the extension')}</button>}</>}>
  <div className="xp">
   <div className="xp-stage" aria-hidden="true"><div className="xp-window"><i/><i/><i/><b>Steam</b></div><div className="xp-offer">{slots(give,'left')}<svg viewBox="0 0 24 24" className="icon"><path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/></svg>{slots(get,'right')}</div></div>
   <h3>{tr('Let the offer fill itself in')}</h3>
   <ul><li>{tr('You press its button and it puts exactly these skins in the Steam offer. You check it and press Send.')}</li><li>{tr('Checks on Steam whether it was accepted, when you ask.')}</li><li>{tr('Never sends or accepts anything for you.')}</li></ul>
   <small>{tr('Free, for Chrome, Edge and Brave.')} {tr('Valve has not authorised it and could restrict your Steam account for using it. It is optional.')}</small>
  </div>
 </LocalModal>;
}
