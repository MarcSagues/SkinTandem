'use client';
// S25-C (Marc): whoever wants it, new skins go to the Market by themselves. Off by default.
import {useEffect,useState} from 'react';
import {tr} from '../i18n';
import {currencySymbol,fromEuroCents,toEuroCents} from '../currency';
import type {Api} from '../api-types';
type Auto={available:boolean;on:boolean;minMinor:number};
export default function AutoListSetting({api}:{api:Api}){
 const [auto,setAuto]=useState<Auto|null>(null),[min,setMin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const show=(a:Auto)=>{setAuto(a);setMin(a.minMinor?fromEuroCents(a.minMinor):'')};
 useEffect(()=>{let live=true;api<Auto>('/me/auto-list').then(a=>{if(live)show(a)}).catch(()=>{});return()=>{live=false}},[api]);
 if(!auto?.available)return null;
 const cents=toEuroCents(min),same=(cents??0)===auto.minMinor;
 async function save(on:boolean,minMinor:number){const before=auto!;setAuto({...before,on});setBusy(true);setError('');try{show(await api<Auto>('/me/auto-list','PUT',{on,minMinor}))}catch(e){setAuto(before);setError(e instanceof Error?e.message:tr('Could not save'))}finally{setBusy(false)}}
 return <div className="set-rows"><div className="set-row"><div><label htmlFor="set-auto"><strong>{tr('List my new skins automatically')}</strong></label><small role={error?'alert':undefined}>{error||tr('Skins that reach your inventory from now on go to the Market with the margin below. What you take off stays off.')}</small></div><input id="set-auto" type="checkbox" checked={auto.on} disabled={busy} onChange={e=>void save(e.target.checked,auto.minMinor)}/></div>
  {auto.on&&<form className="set-row" onSubmit={e=>{e.preventDefault();if(cents!==undefined)void save(true,cents??0)}}><div><label htmlFor="set-auto-min"><strong>{tr('Only if they are worth at least')}</strong></label><small>{cents===undefined?tr('Enter an amount, for example 1.50.'):tr('Leave it empty to list all of them.')}</small></div><span className="set-num"><input id="set-auto-min" className="input" inputMode="decimal" placeholder="0" value={min} onChange={e=>setMin(e.target.value)}/>{currencySymbol}{!same&&<button className="btn sm primary" disabled={busy||cents===undefined}>{tr('Save')}</button>}</span></form>}</div>;
}
