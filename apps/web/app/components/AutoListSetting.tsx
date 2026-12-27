'use client';
// S25-C (Marc): whoever wants it, new skins go to the Market by themselves. Off by default. Settings saves it.
import {tr} from '../i18n';
import Info from './Info';
import {currencySymbol,toEuroCents} from '../currency';
export default function AutoListSetting({on,min,onChange,onMin,onEnter}:{on:boolean;min:string;onChange:(on:boolean)=>void;onMin:(text:string)=>void;onEnter:(e:React.KeyboardEvent)=>void}){
 return <><div className="set-row"><div><span className="set-name"><label htmlFor="set-auto"><strong>{tr('List my new skins automatically')}</strong></label><Info about={tr('List my new skins automatically')}>{tr('Skins that reach your inventory from now on go to the Market with the margin above. What you take off stays off.')}</Info></span></div><input id="set-auto" type="checkbox" role="switch" checked={on} onChange={e=>onChange(e.target.checked)}/></div>
  {on&&<div className="set-row"><div><label htmlFor="set-autoMin"><strong>{tr('Only if they are worth at least')}</strong></label><small>{toEuroCents(min)===undefined?tr('Enter an amount, for example 1.50.'):tr('Leave it empty to list all of them.')}</small></div><span className="set-num"><input id="set-autoMin" className="input" inputMode="decimal" placeholder="0" value={min} onChange={e=>onMin(e.target.value)} onKeyDown={onEnter}/>{currencySymbol}</span></div>}</>;
}
