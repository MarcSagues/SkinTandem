'use client';
import {useEffect,useState} from 'react';
import {tr} from '../i18n';
import {money} from '../currency';
import {requestJson} from '../http';
import {arrival} from '../arrival';
import {wearNames} from './Market';
import {Pic,type Picture} from './Swap';
const from=arrival==='direct'?'':'?utm_source='+encodeURIComponent(arrival);
type PublicListing=Picture&{listing_id:string;wear:string|null;price_minor:number};
/** S06-J: a visitor sees real skins before signing in. No trader names: those are only for members. */
export default function MarketNow({url}:{url:string}){
 const [data,setData]=useState<{total:number;items:PublicListing[]}|null>(null);
 useEffect(()=>{let live=true;void requestJson(url).then(r=>{if(live&&r.ok)setData(r.data as unknown as {total:number;items:PublicListing[]})}).catch(()=>{});return()=>{live=false}},[url]);
 if(!data||data.items.length<4)return null;
 return <section className="landing-now main" aria-labelledby="now-title"><h2 id="now-title">{tr('On the Market now')}</h2><p>{tr('{0} skins waiting for an offer.',data.total)} <a href={'/market'+from}>{tr('See them all')}</a></p>
  <ul>{data.items.map((x,i)=><li key={i}><Pic size="lg" item={x}/><strong title={x.title}><a href={'/market?listing='+encodeURIComponent(x.listing_id)}>{x.title}</a></strong><small>{[wearNames[x.wear??''],x.phase].filter(Boolean).join(' · ')||'\u00a0'}</small><b>{money(x.price_minor)}</b></li>)}</ul></section>;
}
