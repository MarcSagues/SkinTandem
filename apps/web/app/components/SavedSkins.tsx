'use client';
// S26-Q (Marc): listings someone saves, to come back to them. Only they see the list.
import {useCallback,useEffect,useState} from 'react';
import {tr} from '../i18n';
import {type Api,type Item,money} from '../api-types';
import {LocalModal,SkinImage,rarityStyle,wearNames} from './Market';
import './saved-skins.css';

type SavedSkin=Pick<Item,'title'|'category'|'wear'|'phase'|'float'|'icon_path'|'catalog_key'>&{listing_id:string;rarity_color?:string|null;saved_ask_minor:number|null;ask_minor:number|null;state:'listed'|'reserved'|'gone'};
export type Saved={list:SavedSkin[]|null;has:(id:string)=>boolean;toggle:(id:string)=>void;error:string;clear:()=>void;load:()=>Promise<void>};
/** `off` for a visitor: nothing is asked and there is nothing to press. */
export function useSaved(api:Api,off:boolean):Saved{
 const [list,setList]=useState<SavedSkin[]|null>(null),[error,setError]=useState(''),[pending,setPending]=useState<Record<string,boolean>>({});
 const load=useCallback(async()=>{try{setList(await api<SavedSkin[]>('/me/favourites'))}catch{/* the hearts stay empty; saving still works */}},[api]);
 useEffect(()=>{if(!off)void load()},[off,load]);
 const has=(id:string)=>pending[id]??!!list?.some(x=>x.listing_id===id);
 const toggle=(id:string)=>{const on=!has(id);if(pending[id]!==undefined)return;setPending(p=>({...p,[id]:on}));setError('');
  void (async()=>{try{await api('/me/favourites/'+encodeURIComponent(id),on?'PUT':'DELETE');await load()}catch(e){setError(e instanceof Error?e.message:tr('Could not save'))}finally{setPending(({[id]:_,...rest})=>rest)}})()};
 return {list,has,toggle,error,clear:()=>setError(''),load};
}
export const Heart=({on=false}:{on?:boolean})=><svg className="icon heart" viewBox="0 0 24 24" aria-hidden="true"><path fill={on?'currentColor':'none'} d="M12 20.5 4.6 13.2a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7.1 0l.3.4.3-.4a5 5 0 0 1 7.1 0 4.9 4.9 0 0 1 0 7Z"/></svg>;
export function SaveButton({title,on,onToggle,className=''}:{title:string;on:boolean;onToggle:()=>void;className?:string}){
 return <button type="button" className={'save-skin '+className+(on?' on':'')} aria-pressed={on} aria-label={tr('Save {0} for later',title)} title={on?tr('Saved. Press to remove it.'):tr('Save this skin')} onClick={onToggle}><Heart on={on}/></button>;
}
export default function SavedSkins({saved,onOpen,onClose}:{saved:Saved;onOpen:(id:string)=>void;onClose:()=>void}){
 const list=saved.list,{load}=saved;
 // Read again on opening, not with every refresh of the page: prices and what is gone change slowly.
 useEffect(()=>{void load()},[load]);
 return <LocalModal title={tr('Saved skins')} onClose={onClose}>
  {saved.error&&<p className="mi-feedback red" role="alert">{saved.error}</p>}
  {!list?<p role="status">{tr('Loading…')}</p>:!list.length?<div className="empty compact"><p>{tr('Press the heart on a skin to keep it here. We tell you if it gets cheaper or goes away.')}</p></div>:
  <ul className="saved-list">{list.map(x=>{const open=x.state!=='gone',before=x.saved_ask_minor,now=x.ask_minor;
   const text=<><strong>{x.title}</strong><small>{[wearNames[x.wear],x.phase].filter(Boolean).join(' · ')||' '}</small></>;
   return <li key={x.listing_id} style={rarityStyle(x)} className={open?undefined:'gone'}><span className="saved-img"><SkinImage item={x as unknown as Item}/></span>
    {open?<button type="button" className="saved-text" onClick={()=>onOpen(x.listing_id)}>{text}</button>:<span className="saved-text">{text}</span>}
    <span className="saved-price">{x.state==='listed'?now===null?tr('No price yet'):<>{money(now)}{before!==null&&before!==now&&<s>{money(before)}</s>}</>:x.state==='reserved'?tr('Reserved'):tr('No longer available')}</span>
    <SaveButton title={x.title} on={saved.has(x.listing_id)} onToggle={()=>saved.toggle(x.listing_id)}/></li>})}</ul>}
 </LocalModal>;
}
