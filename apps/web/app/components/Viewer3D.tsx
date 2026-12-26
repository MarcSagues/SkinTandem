'use client';
import {useEffect,useRef,useState} from 'react';
import {tr} from '../i18n';
import {VIEWER_ORIGIN,viewerEvent} from '../preview';
/** The viewer says hello as soon as its page runs: past this, it is down or blocked. */
const HELLO_MS=15_000;
/** Models and textures are heavy the first time. The photo is on screen meanwhile. */
const READY_MS=60_000;
/**
 * S26-AL: SkinHub's 3D viewer in a frame. Give it `key={src}`: another view is another page. It only mounts after a
 * click, so the listener is there before its first message. `onFail`: it did not answer or cannot draw this item.
 */
export default function Viewer3D({src,title,poster,onFail}:{src:string;title:string;poster:string|null;onFail:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null),[ready,setReady]=useState(false),fail=useRef(onFail);
 useEffect(()=>{fail.current=onFail},[onFail]);
 useEffect(()=>{
  let timer=setTimeout(()=>fail.current(),HELLO_MS);
  const listen=(e:MessageEvent)=>{
   if(e.origin!==VIEWER_ORIGIN||e.source!==frame.current?.contentWindow)return;
   const event=viewerEvent(e.data);if(!event)return;
   clearTimeout(timer);
   if(event==='failed')fail.current();else if(event==='ready')setReady(true);else timer=setTimeout(()=>fail.current(),READY_MS);
  };
  window.addEventListener('message',listen);
  return()=>{clearTimeout(timer);window.removeEventListener('message',listen)};
 },[]);
 return <>
  {/* The sandbox stops the frame from taking this tab elsewhere; its logo still opens in a new one. */}
  <iframe ref={frame} className={'ld-viewer-frame'+(ready?' ready':'')} src={src} title={title} allow="autoplay; fullscreen"
   sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-pointer-lock"/>
  {!ready&&poster&&<img src={poster} alt="" referrerPolicy="no-referrer"/>}
  {!ready&&<span className="ld-viewer-loading" role="status">{tr('Loading 3D view…')}</span>}
 </>;
}
