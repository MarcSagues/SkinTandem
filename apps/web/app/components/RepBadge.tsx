'use client';
// S26-AC (Marc): "Confirmed trader". The trader asks and a moderator decides by hand; the badge says when, and that it is no guarantee.
import {useEffect,useState} from 'react';
import {tr,intl} from '../i18n';
import Info from './Info';
import type {Api} from '../api-types';

const day=(v:string)=>new Date(v).toLocaleDateString(intl,{day:'numeric',month:'short',year:'numeric'});
export const repBadgeText=(at:string)=>tr('SkinTandem looked at this trader\'s public reputation on {0}. It does not guarantee any trade: always check the offer on Steam.',day(at));
export function RepBadge({at}:{at?:string|null}){return at?<span className="profile-badge rep-badge" title={repBadgeText(at)}>{tr('✓ Confirmed trader')}</span>:null}

type Mine={status:'NONE'|'PENDING'|'GRANTED'|'DECLINED';checkedAt:string|null;askAgainAt:string|null};
/** On your own profile and in Settings (`row`): ask for it, take the request back, or take the badge off. */
export function RepBadgeRequest({api,moderator,row=false,onChanged,onGranted}:{api:Api;/** Since when this account has it, for the preview in Settings. */onGranted?:(at:string|null)=>void;/** Whoever decides cannot ask: the button would only give an error. */moderator:boolean;row?:boolean;onChanged?:()=>void}){
 const [mine,setMine]=useState<Mine|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 useEffect(()=>{let live=true;api<Mine>('/me/rep-badge').then(m=>{if(live)setMine(m)}).catch(()=>{});return()=>{live=false}},[api]);
 useEffect(()=>{if(mine)onGranted?.(mine.status==='GRANTED'?mine.checkedAt:null)},[mine,onGranted]);
 if(!mine)return null;
 async function send(method:'POST'|'DELETE'){setBusy(true);setErr('');try{setMine(await api<Mine>('/me/rep-badge',method));onChanged?.()}catch(e){setErr(e instanceof Error?e.message:tr('Could not save'))}finally{setBusy(false)}}
 const wait=mine.status==='DECLINED'&&mine.askAgainAt&&new Date(mine.askAgainAt).getTime()>Date.now()?mine.askAgainAt:null;
 const can=!moderator&&(mine.status==='NONE'||(mine.status==='DECLINED'&&!wait));
 const body=<><div><span className="set-name"><strong>{tr('Confirmed trader')}</strong><Info about={tr('Confirmed trader')}>{moderator?tr('You decide who gets this badge, so your own account cannot ask for it. The requests are in Moderation.'):tr('Ask for the badge that tells others you are a trader with a good reputation. A person at SkinTandem looks at your public reputation as a trader, with your SteamID, and decides.')}</Info></span>
   {(mine.status==='PENDING'||mine.status==='GRANTED'||wait)&&<p>{mine.status==='PENDING'?tr('Requested. We will look at it and let you know.')
    :mine.status==='GRANTED'?tr('You are one since {0}. It shows on your profile and your listings, and in Traders.',day(mine.checkedAt!))
    :tr('Not for now. You can ask again from {0}.',day(wait!))}</p>}
   {err&&<p role="alert" className="rep-error">{err}</p>}</div>
  {can?<button className="btn sm" disabled={busy} onClick={()=>void send('POST')}>{tr('Ask for the badge')}</button>
   :mine.status!=='DECLINED'&&mine.status!=='NONE'&&<button className="btn sm outline" disabled={busy} onClick={()=>void send('DELETE')}>{mine.status==='PENDING'?tr('Withdraw the request'):tr('Remove the badge')}</button>}
 </>;
 return row?<div className="set-row">{body}</div>:<section className="panel rep-ask" aria-label={tr('Confirmed trader')}>{body}</section>;
}
/** In Traders, next to the filter, for whoever could ask and has not. */
export function RepBadgeHint({api,onOpen}:{api:Api;onOpen:()=>void}){
 const [ask,setAsk]=useState(false);
 useEffect(()=>{let live=true;api<Mine>('/me/rep-badge').then(m=>{if(live)setAsk(m.status==='NONE')}).catch(()=>{});return()=>{live=false}},[api]);
 return ask?<button type="button" className="textbtn" onClick={onOpen}>{tr('Ask for the badge')}</button>:null;
}
