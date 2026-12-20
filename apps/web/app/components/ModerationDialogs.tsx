'use client';
import {useCallback,useEffect,useState} from 'react';
import {type Api,type Dispute,type MySanction,nameOf} from '../api-types';

export const REPORT_REASONS:Record<string,string>={SCAM_ATTEMPT:'Scam attempt',PHISHING_LINK:'Phishing or suspicious link',IMPERSONATION:'Impersonation',HARASSMENT:'Harassment',SPAM:'Spam',MISLEADING_LISTING:'Misleading listing',OTHER:'Other'};
export const DISPUTE_REASONS:Record<string,string>={ITEMS_NOT_RECEIVED:'Items not received',WRONG_ITEMS:'Wrong items in Steam',TRADE_REVERSED:'Trade reversed',COUNTERPARTY_UNRESPONSIVE:'Other trader not responding',OTHER:'Other'};

function useEscape(close:()=>void){useEffect(()=>{const h=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[close])}

function Dialog({label,title,onClose,children,footer}:{label:string;title:string;onClose:()=>void;children:React.ReactNode;footer:React.ReactNode}){
 useEscape(onClose);
 return <div className="modalback" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={e=>e.stopPropagation()}><div className="modalhead"><h2>{title}</h2><button className="iconbtn" aria-label="Close" onClick={onClose}>×</button></div><div className="modalbody moderation-form">{children}</div><div className="modalfoot">{footer}</div></section></div>;
}

/** Report a trader, a chat message or a listing. Reason is required; a note is required for "Other". */
export function ReportDialog({api,targetKind,targetId,subject,onClose}:{api:Api;targetKind:'USER'|'MESSAGE'|'LISTING';targetId:string;subject:string;onClose:()=>void}){
 const reasons=Object.keys(REPORT_REASONS).filter(r=>targetKind==='LISTING'||r!=='MISLEADING_LISTING');
 const [reason,setReason]=useState(targetKind==='MESSAGE'?'PHISHING_LINK':'SCAM_ATTEMPT'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[done,setDone]=useState(false);
 const needsNote=reason==='OTHER'&&!note.trim();
 async function submit(){setBusy(true);setErr('');try{await api('/reports','POST',{targetKind,targetId,reason,...(note.trim()?{note:note.trim()}:{})});setDone(true)}catch(e){setErr(e instanceof Error?e.message:'Report failed')}finally{setBusy(false)}}
 const what=targetKind==='MESSAGE'?'message':targetKind==='LISTING'?'listing':'trader';
 if(done)return <Dialog label={`Report ${what}`} title="Report sent" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Close</button>}><p>A moderator will review it. {subject} is not told who reported them.</p><p className="small muted">Reports do not change any trade or Steam status.</p></Dialog>;
 return <Dialog label={`Report ${what}`} title={`Report ${what}`} onClose={onClose} footer={<><button className="btn outline" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy||needsNote} onClick={()=>void submit()}>Send report</button></>}>
  <p className="small">About <strong>{subject}</strong>. If you are being asked for a password, API key or a link outside Steam, stop and report it.</p>
  <label className="field">Reason<select className="select" value={reason} onChange={e=>setReason(e.target.value)}>{reasons.map(r=><option key={r} value={r}>{REPORT_REASONS[r]}</option>)}</select></label>
  <label className="field">Details {reason==='OTHER'?'(required)':'(optional)'}<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
 </Dialog>;
}

export function DisputeDialog({api,tradeId,onClose,onDone}:{api:Api;tradeId:string;onClose:()=>void;onDone:()=>void}){
 const [reason,setReason]=useState('ITEMS_NOT_RECEIVED'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 async function submit(){setBusy(true);setErr('');try{await api(`/trades/${tradeId}/disputes`,'POST',{reason,note:note.trim()});onDone()}catch(e){setErr(e instanceof Error?e.message:'Dispute failed')}finally{setBusy(false)}}
 return <Dialog label="Open dispute" title="Open a dispute" onClose={onClose} footer={<><button className="btn outline" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy||!note.trim()} onClick={()=>void submit()}>Open dispute</button></>}>
  <p className="small">A moderator reviews the agreement, the chat and what both of you report. The other trader is notified. The trade status and Steam verification do not change.</p>
  <label className="field">Reason<select className="select" value={reason} onChange={e=>setReason(e.target.value)}>{Object.entries(DISPUTE_REASONS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  <label className="field">What happened? (required)<textarea rows={4} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
 </Dialog>;
}

/** Disputes on one trade, visible to both participants. */
export function TradeDisputes({api,tradeId,actor}:{api:Api;tradeId:string;actor:string}){
 const [items,setItems]=useState<Dispute[]>([]),[open,setOpen]=useState(false),[err,setErr]=useState('');
 const load=useCallback(async()=>{try{setItems(await api<Dispute[]>(`/trades/${tradeId}/disputes`));setErr('')}catch(e){setErr(e instanceof Error?e.message:'Disputes unavailable')}},[api,tradeId]);
 useEffect(()=>{void load()},[load]);
 const mineOpen=items.some(d=>d.opened_by===actor&&d.status==='OPEN');
 return <div className="trade-disputes">
  <div className="trade-disputes-head"><strong>Problem with this exchange?</strong>{!mineOpen&&<button className="btn sm outline" onClick={()=>setOpen(true)}>Open dispute</button>}</div>
  {err&&<p className="small red">{err}</p>}
  {items.map(d=><div key={d.id} className="dispute-row"><span className={'status '+(d.status==='OPEN'?'warning':'')}>{d.status==='OPEN'?'Under review':d.status==='RESOLVED'?'Resolved':'Dismissed'}</span><div><small>{d.opened_by===actor?'You':nameOf(d.opened_by)} · {DISPUTE_REASONS[d.reason]||d.reason} · {new Date(d.created_at).toLocaleDateString('en-GB')}</small>{d.resolution_note&&<p>Moderator: {d.resolution_note}</p>}</div></div>)}
  {open&&<DisputeDialog api={api} tradeId={tradeId} onClose={()=>setOpen(false)} onDone={()=>{setOpen(false);void load()}}/>}
 </div>;
}

export const SANCTION_LABELS:Record<string,string>={WARNING:'Warning',LISTING_REMOVED:'Listing removed',RESTRICTED:'Trading restricted'};

/** Moderator issues a sanction. The moderator chooses; restrictions are 1–90 days. */
export function SanctionDialog({api,userId,userName,reportId,disputeId,listingId,listingTitle,onClose,onDone}:{api:Api;userId:string;userName:string;reportId?:string;disputeId?:string;listingId?:string;listingTitle?:string|null;onClose:()=>void;onDone:(message:string)=>void}){
 const [kind,setKind]=useState<'WARNING'|'LISTING_REMOVED'|'RESTRICTED'>('WARNING'),[days,setDays]=useState(7),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const validDays=Number.isInteger(days)&&days>=1&&days<=90;
 async function submit(){setBusy(true);setErr('');try{await api('/admin/sanctions','POST',{userId,kind,note:note.trim(),...(kind==='RESTRICTED'?{days}:{}),...(kind==='LISTING_REMOVED'?{listingId}:{}),...(reportId?{reportId}:{}),...(disputeId?{disputeId}:{})});onDone(`${SANCTION_LABELS[kind]} issued to ${userName}.`)}catch(e){setErr(e instanceof Error?e.message:'Sanction failed')}finally{setBusy(false)}}
 return <Dialog label={`Sanction ${userName}`} title={`Sanction ${userName}`} onClose={onClose} footer={<><button className="btn outline" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy||!note.trim()||(kind==='RESTRICTED'&&!validDays)} onClick={()=>void submit()}>Issue sanction</button></>}>
  <p className="small">You decide what fits this case. The trader is notified with your note and can appeal; another moderator decides the appeal. Sanctions are not shown on public profiles.</p>
  <fieldset className="sanction-kinds"><legend className="sr-only">Sanction type</legend>
   <label className="switchrow"><input type="radio" name="kind" checked={kind==='WARNING'} onChange={()=>setKind('WARNING')}/> Warning: notice only, no restriction</label>
   {listingId&&<label className="switchrow"><input type="radio" name="kind" checked={kind==='LISTING_REMOVED'} onChange={()=>setKind('LISTING_REMOVED')}/> Remove listing{listingTitle?`: ${listingTitle}`:''}</label>}
   <label className="switchrow"><input type="radio" name="kind" checked={kind==='RESTRICTED'} onChange={()=>setKind('RESTRICTED')}/> Restrict trading temporarily</label>
  </fieldset>
  {kind==='RESTRICTED'&&<label className="field">Days (1–90)<input className="input" type="number" min={1} max={90} value={days} onChange={e=>setDays(Number(e.target.value))}/><small>Blocks new offers, counters, acceptances, listings, requests and chat. Declining, withdrawing and appealing stay available.</small></label>}
  <label className="field">Reason shown to the trader (required)<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
 </Dialog>;
}

/** The signed-in trader's own sanctions, with the single appeal each one allows. */
export function AccountNotices({api,onClose,onChanged}:{api:Api;onClose:()=>void;onChanged:()=>void}){
 const [items,setItems]=useState<MySanction[]|null>(null),[err,setErr]=useState(''),[appealing,setAppealing]=useState<string|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setItems(await api<MySanction[]>('/me/sanctions'));setErr('')}catch(e){setErr(e instanceof Error?e.message:'Unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 async function appeal(id:string){setBusy(true);setErr('');try{await api(`/me/sanctions/${id}/appeal`,'POST',{note:note.trim()});setAppealing(null);setNote('');await load();onChanged()}catch(e){setErr(e instanceof Error?e.message:'Appeal failed')}finally{setBusy(false)}}
 return <Dialog label="Account notices" title="Account notices" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Close</button>}>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {!items?<p>Loading…</p>:!items.length?<p>No moderation notices on your account.</p>:items.map(s=><article key={s.id} className="notice-item">
   <div className="mod-card-head"><span className={'status '+(s.active?'warning':'')}>{SANCTION_LABELS[s.kind]}{s.revoked_at?' · lifted':s.active?'':' · ended'}</span><small>{new Date(s.created_at).toLocaleDateString('en-GB')}{s.ends_at?` → ${new Date(s.ends_at).toLocaleString('en-GB')}`:''}</small></div>
   {s.listing_title&&<p className="small">Listing: {s.listing_title}</p>}
   <p>{s.note}</p>
   {s.revoked_at&&<p className="small">Lifted: {s.revoke_note}</p>}
   {s.appeal_status?<p className="small">Appeal: {s.appeal_status==='OPEN'?'under review by another moderator':s.appeal_status==='REVOKED'?'accepted':'reviewed, sanction kept'}{s.appeal_resolution?` · ${s.appeal_resolution}`:''}</p>
    :!s.revoked_at&&(appealing===s.id?<div className="decision"><label className="field">Why should this be reconsidered? (required)<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label><div className="decision-actions"><button className="btn sm primary" disabled={busy||!note.trim()} onClick={()=>void appeal(s.id)}>Send appeal</button><button className="btn sm outline" onClick={()=>setAppealing(null)}>Cancel</button></div><small>You can appeal each sanction once.</small></div>
    :<button className="btn sm outline" onClick={()=>{setAppealing(s.id);setNote('')}}>Appeal</button>)}
  </article>)}
 </Dialog>;
}
