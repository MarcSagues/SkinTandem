'use client';
// S06-E: download your data and delete your account (API: S23-E).
import {tr} from '../i18n';
import Info from './Info';
import {useEffect,useState} from 'react';
import Avatar from './Avatar';
import type {Api} from '../api-types';
import {useMode} from '../mode';
import {LocalModal} from './Market';

type Blocked={id:string;display_name:string;avatar_hash?:string|null};
/** S20-B: shown only when there is somebody to unblock. */
function BlockedTraders({api}:{api:Api}){
 const [list,setList]=useState<Blocked[]>([]),[error,setError]=useState('');
 useEffect(()=>{let live=true;api<Blocked[]>('/me/blocks').then(x=>{if(live)setList(x)}).catch(()=>{});return()=>{live=false}},[api]);
 async function lift(id:string){setError('');try{await api('/me/blocks/'+encodeURIComponent(id),'DELETE');setList(l=>l.filter(x=>x.id!==id))}catch(e){setError(e instanceof Error?e.message:tr('Could not save'))}}
 if(!list.length)return null;
 return <section aria-labelledby="blocked-title"><h2 id="blocked-title">{tr('Blocked traders')}</h2>{error&&<div className="mi-feedback red" role="alert">{error}</div>}
  <div className="set-rows">{list.map(x=><div className="set-row set-person" key={x.id}><div><Avatar name={x.display_name} hash={x.avatar_hash}/><strong>{x.display_name}</strong></div><div className="set-row-actions"><button type="button" className="btn outline sm" onClick={()=>void lift(x.id)}>{tr('Unblock')}</button></div></div>)}</div></section>;
}

export default function AccountData({api}:{api:Api}){
 const mode=useMode(),[busy,setBusy]=useState(false),[open,setOpen]=useState(false),[word,setWord]=useState(''),[error,setError]=useState('');
 async function download(){setBusy(true);setError('');
  try{const data=await api<unknown>('/me/export'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='skintandem-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10_000)}
  catch(e){setError(e instanceof Error?e.message:tr('Could not prepare your data'))}finally{setBusy(false)}}
 async function closeAll(){setBusy(true);setError('');
  try{await api('/auth/logout-all','POST');window.location.assign('/')}
  catch(e){setError(e instanceof Error?e.message:tr('Could not sign out. Try again.'));setBusy(false)}}
 async function remove(){setBusy(true);setError('');
  try{await api('/me','DELETE',{confirm:'DELETE'});window.location.assign('/')}
  catch(e){setError(e instanceof Error?e.message:tr('Could not delete your account'));setBusy(false)}}
 return <><BlockedTraders api={api}/><section id="data" aria-labelledby="data-title">
  <h2 id="data-title">{tr('Your data')}</h2>
  {error&&!open&&<div className="mi-feedback red" role="alert">{error}</div>}
  <div className="set-rows">
   <div className="set-row"><div><span className="set-name"><strong>{tr('Your sessions')}</strong><Info about={tr('Your sessions')}>{tr('You stay signed in for 180 days on the devices where you asked for it. If you lost one, close them all.')}</Info></span></div><div className="set-row-actions"><button type="button" className="btn outline sm" disabled={busy} onClick={()=>void closeAll()}>{tr('Sign out everywhere')}</button></div></div>
   <div className="set-row"><div><span className="set-name"><strong>{tr('Download your data')}</strong><Info about={tr('Download your data')}><span>{tr('Everything SkinTandem stores about you, in one file. See')}{' '}<a href="/privacy">{tr('Privacy')}</a>.</span></Info></span></div><div className="set-row-actions"><button type="button" className="btn outline sm" disabled={busy} onClick={()=>void download()}>{tr('Download my data')}</button></div></div>
   <div className="set-row"><div><strong>{tr('Delete your account')}</strong><small>{mode==='steam'?tr('It cannot be undone.'):tr('Demo accounts cannot be deleted.')}</small></div>{mode==='steam'&&<div className="set-row-actions"><button type="button" className="btn danger sm" disabled={busy} onClick={()=>{setWord('');setError('');setOpen(true)}}>{tr('Delete account')}</button></div>}</div>
  </div>
  {open&&<LocalModal title={tr('Delete your account')} onClose={()=>!busy&&setOpen(false)} footer={<><button type="button" className="btn outline" disabled={busy} onClick={()=>setOpen(false)}>{tr('Cancel')}</button><button type="button" className="btn danger" disabled={busy||word!=='DELETE'} onClick={()=>void remove()}>{busy?tr('Deleting…'):tr('Delete for good')}</button></>}>
   <p>{tr('This removes your Trade URL, inventory, listings, requests, settings and the text of your messages, and closes your open offers. The other trader keeps the history of past trades, without your name.')}{' '}<strong>{tr('It cannot be undone.')}</strong></p>
   <p>{tr('Finish or close your agreed trades first.')}</p>
   <label className="field">{tr('Type DELETE to confirm')}<input className="input" value={word} autoComplete="off" onChange={e=>setWord(e.target.value)}/></label>
   {error&&<div className="mi-feedback red" role="alert">{error}</div>}
  </LocalModal>}
 </section></>;
}
