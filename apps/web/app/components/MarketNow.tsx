'use client';
import {tr} from '../i18n';
import {money} from '../currency';
import {arrival} from '../arrival';
import {wearNames} from './Market';
import {Pic} from './Swap';
import type {Now} from './SwapStage';
const from=arrival==='direct'?'':'?utm_source='+encodeURIComponent(arrival);
export default function MarketNow({data}:{data:Now|null}){
 if(!data||data.items.length<4)return null;
 return <section className="landing-now main" aria-labelledby="now-title"><h2 id="now-title">{tr('On the Market now')}</h2><p>{tr('{0} skins waiting for an offer.',data.total)} <a href={'/market'+from}>{tr('See them all')}</a></p>
  <ul>{data.items.map((x,i)=><li key={i}><Pic size="lg" item={x}/><strong title={x.title}><a href={'/market?listing='+encodeURIComponent(x.listing_id)}>{x.title}</a></strong><small>{[wearNames[x.wear??''],x.phase].filter(Boolean).join(' · ')||'\u00a0'}</small><b>{money(x.price_minor)}</b></li>)}</ul></section>;
}
