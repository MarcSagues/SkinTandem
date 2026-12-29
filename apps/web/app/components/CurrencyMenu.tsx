'use client';
// S26-BF (Marc, like CSFloat): the currency in the top bar, next to the account. Same keys as the account menu, and a letter
// jumps to its currency, as in a native list.
import {useEffect,useRef,useState,type KeyboardEvent} from 'react';
import {tr} from '../i18n';
import {currency,currencyOrder,saveCurrency,symbolOf,type RateTable} from '../currency';
import {currencyName,readRates} from './CurrencyPicker';
import './currency-menu.css';

export default function CurrencyMenu(){
 const [open,setOpen]=useState(false),[table,setTable]=useState<RateTable|null>(null),[failed,setFailed]=useState(false);
 const root=useRef<HTMLDivElement|null>(null),button=useRef<HTMLButtonElement|null>(null);
 const items=()=>[...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')??[])];
 const codes=currencyOrder([...Object.keys(table?.rates??{}),currency]);
 useEffect(()=>{
  if(!open)return;
  root.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  const outside=(e:MouseEvent)=>{if(root.current&&!root.current.contains(e.target as Node))setOpen(false)};
  document.addEventListener('mousedown',outside);return()=>document.removeEventListener('mousedown',outside);
 },[open]);
 function show(){setOpen(true);if(table)return;setFailed(false);readRates().then(setTable).catch(()=>setFailed(true))}
 function close(){setOpen(false);button.current?.focus()}
 function choose(code:string){if(code===currency)return close();if(saveCurrency(code,table??{date:null,rates:{}}))window.location.reload();else setFailed(true)}
 function onKey(e:KeyboardEvent){
  const list=items(),i=list.indexOf(document.activeElement as HTMLButtonElement);
  const go=(n:number)=>{e.preventDefault();list[(n+list.length)%list.length]?.focus()};
  if(e.key==='Escape'){e.preventDefault();close()}
  else if(e.key==='ArrowDown')go(i+1);
  else if(e.key==='ArrowUp')go(i-1);
  else if(e.key==='Home')go(0);
  else if(e.key==='End')go(-1);
  else if(e.key==='Tab')setOpen(false);
  else if(/^[a-z]$/i.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const n=list.findIndex((_,k)=>list[(i+1+k)%list.length]!.value.startsWith(e.key.toUpperCase()));if(n>=0)go((i+1+n)%list.length);
  }
 }
 return <div className="currency-menu" ref={root}>
  <button ref={button} type="button" className="currency-button" aria-haspopup="menu" aria-expanded={open} aria-label={`${tr('Currency')}: ${currency}`}
   onClick={()=>open?setOpen(false):show()} onKeyDown={e=>{if(e.key==='ArrowDown'&&!open){e.preventDefault();show()}}}>
   <span className="currency-sign">{symbolOf(currency)}</span><span className="currency-code">{currency}</span>
   <svg className="user-menu-caret" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
  </button>
  {open&&<div className="currency-pop">
   {failed&&<p role="alert">{tr('Exchange rates are not available right now.')}</p>}
   <div role="menu" aria-label={tr('Currency')} aria-busy={!table&&!failed} onKeyDown={onKey}>
    {codes.map(c=><button key={c} type="button" role="menuitemradio" aria-checked={c===currency} value={c} tabIndex={-1} onClick={()=>choose(c)}>
     <span className="currency-sign">{symbolOf(c)}</span><strong>{c}</strong><small>{currencyName(c)}</small></button>)}
   </div>
  </div>}
 </div>;
}
