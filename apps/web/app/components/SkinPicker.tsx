'use client';
// S26-AW: the search with pictures of Looking for, also used by the listing window.
import {useEffect,useMemo,useState} from 'react';
import {tr} from '../i18n';
import type {Api} from '../api-types';
import {skinOptions,type SkinOption} from '../request-target';
import {Pic} from './Swap';
import './looking-for.css';

/** `wears`: the conditions it exists in; [] has none and null is not known. */
export type CatalogItem={catalog_key:string;title:string;category:string;phases?:string[];wears?:string[]|null;icons?:Record<string,string>|null};
export const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const closeWord=(a:string,b:string)=>{
 if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<4)return false;
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}
 return row[b.length]<=1;
};
export const fuzzy=(q:string,t:string)=>{const a=norm(q),b=norm(t);return !a||b.includes(a)||a.split(' ').every(w=>b.split(' ').some(x=>x.startsWith(w)||closeWord(w,x)))};
/** Catalogue suggestions for a typed skin name: local rows first, then every CS2 item from the API (S24-D, S24-H). */
export function useSkinSuggestions(api:Api|undefined,catalog:CatalogItem[],query:string){
 const [remote,setRemote]=useState<CatalogItem[]>([]);
 useEffect(()=>{const q=query.trim();if(!api||q.length<2){setRemote([]);return}let current=true;const t=setTimeout(()=>{api<CatalogItem[]>('/catalog?q='+encodeURIComponent(q.slice(0,100))).then(rows=>{if(current)setRemote(rows)}).catch(()=>{})},250);return()=>{current=false;clearTimeout(t)}},[api,query]);
 // S24-H: the API already searched every CS2 item (and knows nicknames), so its answer and order are kept.
 return useMemo(()=>{
  const found=new Set(remote.map(x=>x.title.toLowerCase())),local=skinOptions(catalog.filter(x=>!found.has(x.title.toLowerCase()))).filter(x=>fuzzy(query,x.label));
  const options=remote.flatMap(x=>{const rows=skinOptions([x]),exact=rows.length>1?rows.filter(o=>fuzzy(query,o.label)):rows;return exact.length?exact:rows});
  return [...options,...local].slice(0,60);
 },[catalog,remote,query]);
}
/** S24-B/D: the catalogue search shared by the main skin and the extra ones. */
export function SkinOptions({options,onPick,label,empty}:{options:SkinOption[];onPick:(x:SkinOption)=>void;label:string;empty:string}){
 return <div className="lf-autocomplete" aria-label={label}>{options.length?options.map(x=><button type="button" className="lf-suggestion" key={x.key} onClick={()=>onPick(x)}><Pic size="sm" item={{title:x.title,phase:x.phase,icon_path:x.icon,category:x.category}}/><span>{x.label}</span></button>):<p className="lf-hint">{empty}</p>}</div>;
}

/** One exact skin by its name: search, pick it, and it stays with its picture until it is removed. */
export function SkinField({api,value,onChange}:{api:Api;value:string;onChange:(title:string)=>void}){
 const [query,setQuery]=useState(''),[picture,setPicture]=useState<{icon?:string|null;category?:string|null}>({});
 const all=useSkinSuggestions(api,NONE,query),options=useMemo(()=>all.filter(x=>!x.phase).map(x=>({...x,label:x.title})),[all]);
 // A listing that already wanted a skin only knows its name.
 useEffect(()=>{if(!value||picture.icon)return;let live=true;api<CatalogItem[]>('/catalog?q='+encodeURIComponent(value.slice(0,100))).then(rows=>{const x=rows.find(r=>r.title.toLowerCase()===value.toLowerCase());if(live&&x)setPicture({icon:Object.values(x.icons??{})[0]??null,category:x.category})}).catch(()=>{});return()=>{live=false}},[api,value,picture.icon]);
 if(value)return <div className="lf-wanted skin-field"><Pic size="md" item={{title:value,icon_path:picture.icon,category:picture.category}}/><strong>{value}</strong><button type="button" className="iconbtn" aria-label={tr('Remove ')+value} onClick={()=>{setPicture({});onChange('')}}>×</button></div>;
 return <div className="skin-field"><input className="input full" type="search" autoComplete="off" autoFocus aria-label={tr('Exact skin name')} placeholder={tr('Search skin name…')} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();if(e.key==='Escape'&&query){e.stopPropagation();setQuery('')}}}/>
  {query.trim().length>1&&<SkinOptions options={options} label={tr('Skin suggestions')} empty={tr('No skins found. Check the spelling.')} onPick={x=>{setPicture({icon:x.icon,category:x.category});setQuery('');onChange(x.title)}}/>}</div>;
}
const NONE:CatalogItem[]=[];
