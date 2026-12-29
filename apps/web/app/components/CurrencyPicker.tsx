'use client';
import {useEffect,useState} from 'react';
import {tr,intl} from '../i18n';
import {apiBase} from '../api-base';
import {currency,currencyOrder,rateDate,saveCurrency,type RateTable} from '../currency';

export const readRates=async():Promise<RateTable>=>{const r=await fetch(apiBase()+'/public/exchange-rates');if(!r.ok)throw Error('rates');return await r.json() as RateTable};
const names=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames([intl],{type:'currency'}):null;
export const currencyName=(code:string)=>{const n=names?.of(code);return n?n[0]!.toUpperCase()+n.slice(1):code};
/** S25-B: the list of Settings; the top bar has CurrencyMenu. With `onPick` it only says what was chosen (Settings, until Save). */
export default function CurrencyPicker({label=true,value=currency,onPick}:{label?:boolean;value?:string;onPick?:(code:string,table:RateTable)=>void}){
 const [table,setTable]=useState<RateTable|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;readRates().then(t=>{if(live)setTable(t)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[]);
 const codes=currencyOrder([...Object.keys(table?.rates??{}),currency]);
 function choose(code:string){if(onPick){if(table)onPick(code,table);else setFailed(true);return}if(code===currency)return;if(table&&saveCurrency(code,table))window.location.reload();else setFailed(true)}
 return <label className="field language-picker currency-picker">{label&&<span>{tr('Currency')}</span>}<select className="select" aria-label={tr('Currency')} value={value} onChange={e=>choose(e.target.value)}>{codes.map(c=><option key={c} value={c}>{`${c} · ${currencyName(c)}`}</option>)}</select>{failed&&<small role="alert">{tr('Exchange rates are not available right now.')}</small>}</label>;
}
export const rateNote=()=>rateDate?tr('Prices are converted from euros with the European Central Bank rate of {0}.',new Date(rateDate+'T12:00:00Z').toLocaleDateString(intl,{day:'numeric',month:'long'})):tr('Prices are stored in euros. In another currency they are converted with the European Central Bank rate.');
