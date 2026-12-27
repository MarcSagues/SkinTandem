'use client';
import {tr,trServer,intl} from '../i18n';
import {useCallback,useEffect,useState} from 'react';
import {type AgreementReason,type Api,type Dispute,type MyAgreementCase,type MySanction,nameOf} from '../api-types';

export const REPORT_REASONS:Record<string,string>={SCAM_ATTEMPT:tr('Scam attempt'),PHISHING_LINK:tr('Phishing or suspicious link'),IMPERSONATION:tr('Impersonation'),HARASSMENT:tr('Harassment'),SPAM:tr('Spam'),MISLEADING_LISTING:tr('Misleading listing'),OTHER:tr('Other')};
export const DISPUTE_REASONS:Record<string,string>={ITEMS_NOT_RECEIVED:tr('Items not received'),WRONG_ITEMS:tr('Wrong items in Steam'),TRADE_REVERSED:tr('Trade reversed'),COUNTERPARTY_UNRESPONSIVE:tr('Other trader not responding'),OTHER:tr('Other')};

function useEscape(close:()=>void){useEffect(()=>{const h=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[close])}

function Dialog({label,title,onClose,children,footer}:{label:string;title:string;onClose:()=>void;children:React.ReactNode;footer:React.ReactNode}){
 useEscape(onClose);
 return <div className="modalback" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={e=>e.stopPropagation()}><div className="modalhead"><h2>{title}</h2><button className="iconbtn" aria-label={tr('Close')} onClick={onClose}>×</button></div><div className="modalbody moderation-form">{children}</div><div className="modalfoot">{footer}</div></section></div>;
}

/** Report a trader, a chat message or a listing. Reason is required; a note is required for "Other". */
export function ReportDialog({api,targetKind,targetId,subject,onClose}:{api:Api;targetKind:'USER'|'MESSAGE'|'LISTING';targetId:string;subject:string;onClose:()=>void}){
 const reasons=Object.keys(REPORT_REASONS).filter(r=>targetKind==='LISTING'||r!=='MISLEADING_LISTING');
 const [reason,setReason]=useState(targetKind==='MESSAGE'?'PHISHING_LINK':'SCAM_ATTEMPT'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[done,setDone]=useState(false);
 const needsNote=reason==='OTHER'&&!note.trim();
 async function submit(){setBusy(true);setErr('');try{await api('/reports','POST',{targetKind,targetId,reason,...(note.trim()?{note:note.trim()}:{})});setDone(true)}catch(e){setErr(e instanceof Error?e.message:tr('Report failed'))}finally{setBusy(false)}}
 const what=targetKind==='MESSAGE'?'message':targetKind==='LISTING'?'listing':'trader';
 if(done)return <Dialog label={tr('Report {0}',what)} title={tr('Report sent')} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{tr('Close')}</button>}><p>{tr('A moderator will review it.')}{' '}{subject} {' '}{tr('is not told who reported them.')}</p><p className="small muted">{tr('Reports do not change any trade or Steam status.')}</p></Dialog>;
 return <Dialog label={tr('Report {0}',what)} title={tr('Report {0}',what)} onClose={onClose} footer={<><button className="btn outline" onClick={onClose}>{tr('Cancel')}</button><button className="btn primary" disabled={busy||needsNote} onClick={()=>void submit()}>{tr('Send report')}</button></>}>
  <p className="small">{tr('About')}{' '}<strong>{subject}</strong>{tr('. If you are being asked for a password, API key or a link outside Steam, stop and report it.')}</p>
  <label className="field">{tr('Reason')}<select className="select" value={reason} onChange={e=>setReason(e.target.value)}>{reasons.map(r=><option key={r} value={r}>{REPORT_REASONS[r]}</option>)}</select></label>
  <label className="field">{tr('Details')}{' '}{reason==='OTHER'?tr('(required)'):tr('(optional)')}<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
 </Dialog>;
}

export function DisputeDialog({api,tradeId,onClose,onDone}:{api:Api;tradeId:string;onClose:()=>void;onDone:()=>void}){
 const [reason,setReason]=useState('ITEMS_NOT_RECEIVED'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 async function submit(){setBusy(true);setErr('');try{await api(`/trades/${tradeId}/disputes`,'POST',{reason,note:note.trim()});onDone()}catch(e){setErr(e instanceof Error?e.message:tr('Dispute failed'))}finally{setBusy(false)}}
 return <Dialog label={tr('Open dispute')} title={tr('Open a dispute')} onClose={onClose} footer={<><button className="btn outline" onClick={onClose}>{tr('Cancel')}</button><button className="btn primary" disabled={busy||!note.trim()} onClick={()=>void submit()}>{tr('Open dispute')}</button></>}>
  <p className="small">{tr('A moderator reviews the agreement, the chat and what both of you report. The other trader is notified. The trade status and Steam verification do not change.')}</p>
  <label className="field">{tr('Reason')}<select className="select" value={reason} onChange={e=>setReason(e.target.value)}>{Object.entries(DISPUTE_REASONS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  <label className="field">{tr('What happened? (required)')}<textarea rows={4} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
 </Dialog>;
}

/** Disputes on one trade, visible to both participants. */
export function TradeDisputes({api,tradeId,actor}:{api:Api;tradeId:string;actor:string}){
 const [items,setItems]=useState<Dispute[]>([]),[open,setOpen]=useState(false),[err,setErr]=useState('');
 const load=useCallback(async()=>{try{setItems(await api<Dispute[]>(`/trades/${tradeId}/disputes`));setErr('')}catch(e){setErr(e instanceof Error?e.message:tr('Disputes unavailable'))}},[api,tradeId]);
 useEffect(()=>{void load()},[load]);
 const mineOpen=items.some(d=>d.opened_by===actor&&d.status==='OPEN');
 return <div className="trade-disputes">
  <div className="trade-disputes-head"><p><strong>{tr('Problem with this exchange?')}</strong><span>{tr('Tell a moderator what happened.')}</span></p>{!mineOpen&&<button className="btn sm outline" onClick={()=>setOpen(true)}>{tr('Open dispute')}</button>}</div>
  {err&&<p className="small red">{err}</p>}
  {items.map(d=><div key={d.id} className="dispute-row"><span className={'status '+(d.status==='OPEN'?'warning':'')}>{d.status==='OPEN'?tr('Under review'):d.status==='RESOLVED'?tr('Resolved'):tr('Dismissed')}</span><div><small>{d.opened_by===actor?tr('You'):nameOf(d.opened_by)} · {DISPUTE_REASONS[d.reason]||d.reason} · {new Date(d.created_at).toLocaleDateString(intl)}</small>{d.resolution_note&&<p>{tr('Moderator:')}{' '}{d.resolution_note}</p>}</div></div>)}
  {open&&<DisputeDialog api={api} tradeId={tradeId} onClose={()=>setOpen(false)} onDone={()=>{setOpen(false);void load()}}/>}
 </div>;
}

export const SANCTION_LABELS:Record<string,string>={WARNING:tr('Warning'),LISTING_REMOVED:tr('Listing removed'),RESTRICTED:tr('Trading restricted')};

/** Moderator issues a sanction. The moderator chooses; restrictions are 1–90 days. */
export function SanctionDialog({api,userId,userName,reportId,disputeId,listingId,listingTitle,onClose,onDone}:{api:Api;userId:string;userName:string;reportId?:string;disputeId?:string;listingId?:string;listingTitle?:string|null;onClose:()=>void;onDone:(message:string)=>void}){
 const [kind,setKind]=useState<'WARNING'|'LISTING_REMOVED'|'RESTRICTED'>('WARNING'),[days,setDays]=useState(7),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const validDays=Number.isInteger(days)&&days>=1&&days<=90;
 async function submit(){setBusy(true);setErr('');try{await api('/admin/sanctions','POST',{userId,kind,note:note.trim(),...(kind==='RESTRICTED'?{days}:{}),...(kind==='LISTING_REMOVED'?{listingId}:{}),...(reportId?{reportId}:{}),...(disputeId?{disputeId}:{})});onDone(tr('{0} issued to {1}.',SANCTION_LABELS[kind],userName))}catch(e){setErr(e instanceof Error?e.message:tr('Sanction failed'))}finally{setBusy(false)}}
 return <Dialog label={tr('Sanction {0}',userName)} title={tr('Sanction {0}',userName)} onClose={onClose} footer={<><button className="btn outline" onClick={onClose}>{tr('Cancel')}</button><button className="btn primary" disabled={busy||!note.trim()||(kind==='RESTRICTED'&&!validDays)} onClick={()=>void submit()}>{tr('Issue sanction')}</button></>}>
  <p className="small">{tr('You decide what fits this case. The trader is notified with your note and can appeal once. Sanctions are not shown on public profiles.')}</p>
  <fieldset className="sanction-kinds"><legend className="sr-only">{tr('Sanction type')}</legend>
   <label className="switchrow"><input type="radio" name="kind" checked={kind==='WARNING'} onChange={()=>setKind('WARNING')}/> {' '}{tr('Warning: notice only, no restriction')}</label>
   {listingId&&<label className="switchrow"><input type="radio" name="kind" checked={kind==='LISTING_REMOVED'} onChange={()=>setKind('LISTING_REMOVED')}/> {' '}{tr('Remove listing')}{listingTitle?`: ${listingTitle}`:''}</label>}
   <label className="switchrow"><input type="radio" name="kind" checked={kind==='RESTRICTED'} onChange={()=>setKind('RESTRICTED')}/> {' '}{tr('Restrict trading temporarily')}</label>
  </fieldset>
  {kind==='RESTRICTED'&&<label className="field">{tr('Days (1–90)')}<input className="input" type="number" min={1} max={90} value={days} onChange={e=>setDays(Number(e.target.value))}/><small>{tr('Blocks new offers, counters, acceptances, listings, requests and chat. Declining, withdrawing and appealing stay available.')}</small></label>}
  <label className="field">{tr('Reason shown to the trader (required)')}<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
 </Dialog>;
}

/** S26-K (ADR-019): said to the trader the case is about. None of them is a decision yet. */
const CASE_REASONS:Record<AgreementReason,string>={CANCELED:tr('You canceled a trade you had agreed.'),NOT_SENT:tr('The offer of a trade you had agreed was not sent on Steam in time.'),WITHDRAWN:tr('An offer you had sent was canceled on Steam.'),FALSE_CLAIM:tr('You said the exchange was done and the skins had not moved.'),CLOSED_ALONE:tr('You closed a trade you had agreed on your own.')};
const CASE_STATUS:Record<MyAgreementCase['status'],string>={OPEN:tr('Under review'),CONFIRMED:tr('Confirmed'),DISMISSED:tr('Closed · no consequences'),EXPIRED:tr('Closed · no consequences')};
function MyCase({api,c,onSaved}:{api:Api;c:MyAgreementCase;onSaved:()=>void}){
 const [text,setText]=useState(c.statement??''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[err,setErr]=useState('');
 async function send(){setBusy(true);setErr('');try{await api(`/me/agreement-cases/${c.id}/statement`,'POST',{note:text.trim()});setSaved(true);onSaved()}catch(e){setErr(e instanceof Error?e.message:tr('Could not save'))}finally{setBusy(false)}}
 return <article className="notice-item"><div className="mod-card-head"><span className={'status '+(c.status==='OPEN'?'warning':'')}>{CASE_STATUS[c.status]}</span><small>{new Date(c.created_at).toLocaleDateString(intl)}</small></div>
  <p>{CASE_REASONS[c.reason]}</p>
  {c.status==='OPEN'?<div className="decision"><p className="small">{tr('A moderator will look at it. Nothing changes in your account until they decide. You have at least 24 hours to explain what happened.')}</p>
    <label className="field">{tr('What happened?')}<textarea rows={3} maxLength={1000} value={text} onChange={e=>{setText(e.target.value);setSaved(false)}}/></label>
    <div className="decision-actions"><button className="btn sm primary" disabled={busy||!text.trim()||text.trim()===c.statement} onClick={()=>void send()}>{busy?tr('Saving…'):tr('Send to the moderator')}</button>{(saved||c.statement===text.trim()&&!!c.statement)&&<small role="status">{tr('Sent. You can change it until they decide.')}</small>}</div>{err&&<small className="red" role="alert">{err}</small>}</div>
   :c.statement&&<p className="small">{tr('You said:')} “{c.statement}”</p>}
 </article>;
}

/** The signed-in trader's own cases and sanctions, with the single appeal each sanction allows. */
export function AccountNotices({api,onClose,onChanged}:{api:Api;onClose:()=>void;onChanged:()=>void}){
 const [items,setItems]=useState<MySanction[]|null>(null),[cases,setCases]=useState<MyAgreementCase[]>([]),[err,setErr]=useState(''),[appealing,setAppealing]=useState<string|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{const [s,c]=await Promise.all([api<MySanction[]>('/me/sanctions'),api<MyAgreementCase[]>('/me/agreement-cases')]);setItems(s);setCases(c);setErr('')}catch(e){setErr(e instanceof Error?e.message:'Unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 async function appeal(id:string){setBusy(true);setErr('');try{await api(`/me/sanctions/${id}/appeal`,'POST',{note:note.trim()});setAppealing(null);setNote('');await load();onChanged()}catch(e){setErr(e instanceof Error?e.message:tr('Appeal failed'))}finally{setBusy(false)}}
 return <Dialog label={tr('Account notices')} title={tr('Account notices')} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{tr('Close')}</button>}>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {/* A confirmed case is shown by its sanction, where it can be appealed. */}
  {items&&cases.filter(c=>c.status!=='CONFIRMED').map(c=><MyCase key={c.id} api={api} c={c} onSaved={()=>void load()}/>)}
  {!items?<p>{tr('Loading…')}</p>:!items.length?!cases.length&&<p>{tr('No moderation notices on your account.')}</p>:items.map(s=><article key={s.id} className="notice-item">
   <div className="mod-card-head"><span className={'status '+(s.active?'warning':'')}>{SANCTION_LABELS[s.kind]}{s.revoked_at?tr(' · lifted'):s.active?'':tr(' · ended')}</span><small>{new Date(s.created_at).toLocaleDateString(intl)}{s.ends_at?` → ${new Date(s.ends_at).toLocaleString(intl)}`:''}</small></div>
   {s.listing_title&&<p className="small">{tr('Listing:')}{' '}{s.listing_title}</p>}
   <p>{trServer(s.note)}</p>
   {s.revoked_at&&<p className="small">{tr('Lifted:')}{' '}{s.revoke_note}</p>}
   {s.appeal_status?<p className="small">{tr('Appeal:')}{' '}{s.appeal_status==='OPEN'?tr('under review'):s.appeal_status==='REVOKED'?tr('accepted'):tr('reviewed, sanction kept')}{s.appeal_resolution?` · ${s.appeal_resolution}`:''}</p>
    :!s.revoked_at&&(appealing===s.id?<div className="decision"><label className="field">{tr('Why should this be reconsidered? (required)')}<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label><div className="decision-actions"><button className="btn sm primary" disabled={busy||!note.trim()} onClick={()=>void appeal(s.id)}>{tr('Send appeal')}</button><button className="btn sm outline" onClick={()=>setAppealing(null)}>{tr('Cancel')}</button></div><small>{tr('You can appeal each sanction once.')}</small></div>
    :<button className="btn sm outline" onClick={()=>{setAppealing(s.id);setNote('')}}>{tr('Appeal')}</button>)}
  </article>)}
 </Dialog>;
}
