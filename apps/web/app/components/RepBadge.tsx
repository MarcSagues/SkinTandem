'use client';
// S26-AC (Marc): "+100 on CSGO-Rep". A moderator looked at the trader's page there by hand; the badge says what and when, not "safe".
import {useEffect,useState} from 'react';
import {tr,intl} from '../i18n';
import type {Api} from '../api-types';

const day=(v:string)=>new Date(v).toLocaleDateString(intl,{day:'numeric',month:'short',year:'numeric'});
export const repBadgeText=(at:string)=>tr('Checked by SkinTandem on {0}: over 100 ratings on csgo-rep.com, at least 95 % positive. Those ratings are about money trades, and they guarantee nothing.',day(at));
export function RepBadge({at}:{at?:string|null}){return at?<span className="profile-badge rep-badge" title={repBadgeText(at)}>{tr('+100 on CSGO-Rep')}</span>:null}

type Mine={status:'NONE'|'PENDING'|'GRANTED'|'DECLINED';checkedAt:string|null;askAgainAt:string|null};
/** On your own profile: ask for it, take the request back, or take the badge off. */
export function RepBadgeRequest({api,onChanged}:{api:Api;onChanged:()=>void}){
 const [mine,setMine]=useState<Mine|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 useEffect(()=>{let live=true;api<Mine>('/me/rep-badge').then(m=>{if(live)setMine(m)}).catch(()=>{});return()=>{live=false}},[api]);
 if(!mine)return null;
 async function send(method:'POST'|'DELETE'){setBusy(true);setErr('');try{setMine(await api<Mine>('/me/rep-badge',method));onChanged()}catch(e){setErr(e instanceof Error?e.message:tr('Could not save'))}finally{setBusy(false)}}
 const wait=mine.status==='DECLINED'&&mine.askAgainAt&&new Date(mine.askAgainAt).getTime()>Date.now()?mine.askAgainAt:null;
 return <section className="panel rep-ask" aria-label={tr('CSGO-Rep badge')}><div><strong>{tr('CSGO-Rep badge')}</strong>
   <p>{mine.status==='PENDING'?tr('Requested. We will look at your page on csgo-rep.com and let you know.')
    :mine.status==='GRANTED'?tr('You have it since {0}. It shows on your profile and your listings.',day(mine.checkedAt!))
    :wait?tr('Your page did not meet the conditions. You can ask again from {0}.',day(wait))
    :tr('Do you have over 100 ratings on csgo-rep.com, at least 95 % positive, and no ban there? Ask for the badge: we look at your public page, by hand, using your SteamID.')}</p>
   {err&&<p role="alert" className="rep-error">{err}</p>}</div>
  {mine.status==='NONE'||(mine.status==='DECLINED'&&!wait)?<button className="btn sm" disabled={busy} onClick={()=>void send('POST')}>{tr('Ask for the badge')}</button>
   :mine.status!=='DECLINED'&&<button className="btn sm outline" disabled={busy} onClick={()=>void send('DELETE')}>{mine.status==='PENDING'?tr('Withdraw the request'):tr('Remove the badge')}</button>}
 </section>;
}
