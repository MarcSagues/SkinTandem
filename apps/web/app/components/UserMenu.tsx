'use client';
// S10-L: the account menu behind the user button (Marc, 2026-12-21). Replaces the "Signed in with Steam · Refresh ·
// Sign out" strip. Keyboard: Enter/Space/ArrowDown opens, arrows move, Escape closes and returns focus.
import {tr} from '../i18n';
import {canHaveExtension} from '../extension';
import Avatar from './Avatar';
import {useEffect,useRef,useState,type KeyboardEvent} from 'react';
import './user-menu.css';

export type UserMenuAction='profile'|'inventory'|'trades'|'requests'|'settings'|'extension'|'refresh'|'signout';
export const USER_MENU:{id:UserMenuAction;label:string;separated?:boolean}[]=[
 {id:'profile',label:tr('My profile')},{id:'inventory',label:tr('Inventory')},{id:'trades',label:tr('My trades')},{id:'requests',label:tr('My requests')},
 {id:'settings',label:tr('Settings')},...(canHaveExtension()?[{id:'extension' as const,label:tr('Browser extension')}]:[]),{id:'refresh',label:tr('Refresh data'),separated:true},{id:'signout',label:tr('Sign out')}];

export default function UserMenu({name,avatar,signedInWith,busy,onAction}:{name:string;avatar?:string|null;signedInWith:string;busy?:boolean;onAction:(a:UserMenuAction)=>void}){
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement|null>(null),button=useRef<HTMLButtonElement|null>(null);
 const items=()=>[...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')??[])];
 useEffect(()=>{
  if(!open)return;
  items()[0]?.focus();
  const outside=(e:MouseEvent)=>{if(root.current&&!root.current.contains(e.target as Node))setOpen(false)};
  document.addEventListener('mousedown',outside);return()=>document.removeEventListener('mousedown',outside);
 },[open]);
 function close(focus=true){setOpen(false);if(focus)button.current?.focus()}
 function onMenuKey(e:KeyboardEvent){
  const list=items(),i=list.indexOf(document.activeElement as HTMLButtonElement);
  if(e.key==='Escape'){e.preventDefault();close()}
  else if(e.key==='ArrowDown'){e.preventDefault();list[(i+1)%list.length]?.focus()}
  else if(e.key==='ArrowUp'){e.preventDefault();list[(i-1+list.length)%list.length]?.focus()}
  else if(e.key==='Home'){e.preventDefault();list[0]?.focus()}
  else if(e.key==='End'){e.preventDefault();list[list.length-1]?.focus()}
  else if(e.key==='Tab')setOpen(false);
 }
 return <div className="user-menu" ref={root}>
  <button ref={button} type="button" className="userbutton" aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(x=>!x)}
   onKeyDown={e=>{if(e.key==='ArrowDown'&&!open){e.preventDefault();setOpen(true)}}}>
   <Avatar name={name} hash={avatar}/><span className="handle" aria-hidden="true">{name}</span>
   <svg className="user-menu-caret" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
   <span className="sr-only">{name}{tr(', account menu')}</span>
  </button>
  {open&&<div className="user-menu-pop" role="menu" aria-label={tr('Account')} onKeyDown={onMenuKey}>
   <div className="user-menu-head" role="presentation"><Avatar name={name} hash={avatar}/><div><strong>{name}</strong><small>{signedInWith}</small></div></div>
   {USER_MENU.map(m=><button key={m.id} type="button" role="menuitem" className={`user-menu-item${m.separated?' separated':''}${m.id==='signout'?' danger':''}`}
    disabled={busy&&m.id==='signout'} onClick={()=>{close(m.id!=='signout');onAction(m.id)}}>{m.label}</button>)}
  </div>}
 </div>;
}
