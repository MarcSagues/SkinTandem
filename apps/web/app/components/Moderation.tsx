'use client';
import {useCallback,useEffect,useState} from 'react';
import {type Api,type ModerationQueue,type QueueReport,type QueueDispute,type DisputeCase,type SanctionsOverview,type AgreementReason,type OpenAgreementCase,type AgreementCaseFile,money,nameOf,rememberName} from '../api-types';
import {tr} from '../i18n';
import LaunchView from './LaunchView';
import {REPORT_REASONS,DISPUTE_REASONS,SANCTION_LABELS,SanctionDialog} from './ModerationDialogs';

const when=(v:string)=>new Date(v).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
const kindLabel:Record<string,string>={USER:'Trader',MESSAGE:'Chat message',LISTING:'Listing'};

function Decision({options,allowHide,canResolve,busy,onSubmit,blockedReason='This case involves you. Another moderator must review it.',noteLabel='Decision note (kept in the audit log; for disputes it is sent to both traders)'}:{options:[string,string][];allowHide?:boolean;canResolve:boolean;busy:boolean;onSubmit:(decision:string,note:string,hide:boolean)=>void;blockedReason?:string;noteLabel?:string}){
 const [note,setNote]=useState(''),[hide,setHide]=useState(false);
 if(!canResolve)return <p className="small muted conflict-note">{blockedReason}</p>;
 return <div className="decision">
  <label className="field">{noteLabel}<textarea rows={2} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {allowHide&&<label className="switchrow"><input type="checkbox" checked={hide} onChange={e=>setHide(e.target.checked)}/> Hide this message from the chat</label>}
  <div className="decision-actions">{options.map(([value,label],i)=><button key={value} className={'btn sm '+(i===0?'primary':'outline')} disabled={busy||!note.trim()||(hide&&i!==0)} onClick={()=>onSubmit(value,note.trim(),hide&&i===0)}>{label}</button>)}</div>
 </div>;
}

function ReportCard({r,busy,onResolve,onSanction}:{r:QueueReport;busy:boolean;onResolve:(id:string,decision:string,note:string,hide:boolean)=>void;onSanction:(r:QueueReport)=>void}){
 return <article className="panel mod-card"><div className="mod-card-head"><span className="status warning">{REPORT_REASONS[r.reason]||r.reason}</span><small>{kindLabel[r.target_kind]} · {when(r.created_at)}{r.open_reports_on_target>1?` · ${r.open_reports_on_target} open reports on this`:''}</small></div>
  <p><strong>{r.subject_name}</strong> reported by {r.reporter_name}</p>
  {r.target_kind==='MESSAGE'&&<blockquote className={'mod-quote'+(r.message_status==='HIDDEN'?' hidden':'')}>{r.message_body}{r.message_status==='HIDDEN'&&<small> (already hidden)</small>}</blockquote>}
  {r.target_kind==='LISTING'&&<p className="small">Listing: {r.listing_title||'no longer active'}</p>}
  {r.note&&<p className="small">Reporter: “{r.note}”</p>}
  {r.canResolve&&<div><button className="btn sm outline" onClick={()=>onSanction(r)}>Sanction {r.subject_name}</button></div>}
  <Decision options={[['ACTIONED','Take action'],['DISMISSED','Dismiss']]} allowHide={r.target_kind==='MESSAGE'&&r.message_status!=='HIDDEN'} canResolve={r.canResolve} busy={busy} onSubmit={(d,n,h)=>onResolve(r.id,d,n,h)}/>
 </article>;
}

function DisputeCaseView({api,id,onBack,onDone,onFlash}:{api:Api;id:string;onBack:()=>void;onDone:()=>void;onFlash:(m:string)=>void}){
 const [sanctioning,setSanctioning]=useState<string|null>(null),[c,setC]=useState<DisputeCase|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;api<DisputeCase>('/admin/disputes/'+id).then(x=>{rememberName(x.trade.initiator_id,x.trade.initiator_name);rememberName(x.trade.recipient_id,x.trade.recipient_name);if(live)setC(x)}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Case unavailable')});return()=>{live=false}},[api,id]);
 async function resolve(decision:string,note:string){setBusy(true);setErr('');try{await api(`/admin/disputes/${id}/resolve`,'POST',{decision,note});onDone()}catch(e){setErr(e instanceof Error?e.message:'Resolution failed')}finally{setBusy(false)}}
 if(!c)return <>{err?<div className="safety-notice" role="alert">{err}</div>:<div className="empty">Loading case…</div>}</>;
 const side=(owner:string)=>c.items.filter(i=>i.snapshot_owner_id===owner);
 return <><div className="breadcrumb"><button onClick={onBack}>← Moderation</button><span> / Dispute</span></div>
  <div className="pagehead"><div><h1>Dispute</h1><p>{nameOf(c.trade.initiator_id)} ↔ {nameOf(c.trade.recipient_id)} · opened by {nameOf(c.dispute.opened_by)} · {DISPUTE_REASONS[c.dispute.reason]||c.dispute.reason}</p></div></div>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  <section className="panel panelbody mod-case">
   <p>“{c.dispute.note}”</p>
   <p className="small">Trade status <strong>{c.trade.status}</strong> · Steam {c.trade.steam_verification==='VERIFIED'?'verified by an authorized source':c.trade.steam_verification==='REPORTED'?'offer ID reported by a user (unverified)':'not linked'}{c.trade.steam_offer_id?` · offer ${c.trade.steam_offer_id}`:''}</p>
   <div className="mod-sides">{[c.trade.initiator_id,c.trade.recipient_id].map(owner=><div key={owner}><h3>{nameOf(owner)} gives</h3>{side(owner).map(i=><p key={i.asset_id} className="small">{i.snapshot_title} · {money(i.snapshot_price_minor)} est.</p>)}</div>)}</div>
   <h3>Chat ({c.messages.length})</h3>
   <div className="mod-chat">{c.messages.length?c.messages.map(m=><p key={m.id} className={m.moderation_status==='HIDDEN'?'hidden':''}><small>{nameOf(m.sender_id)} · {when(m.created_at)}{m.moderation_status==='HIDDEN'?' · hidden':''}</small>{m.body}</p>):<p className="small muted">No messages.</p>}</div>
   {c.canResolve&&<div className="decision-actions">{[c.trade.initiator_id,c.trade.recipient_id].map(u=><button key={u} className="btn sm outline" onClick={()=>setSanctioning(u)}>Sanction {nameOf(u)}</button>)}</div>}
   {sanctioning&&<SanctionDialog api={api} userId={sanctioning} userName={nameOf(sanctioning)} disputeId={id} onClose={()=>setSanctioning(null)} onDone={msg=>{setSanctioning(null);onFlash(msg)}}/>}
   {c.dispute.status==='OPEN'?<Decision options={[['RESOLVED','Resolve'],['DISMISSED','Dismiss']]} canResolve={c.canResolve} busy={busy} onSubmit={(d,n)=>void resolve(d,n)}/>:<p className="small">Closed: {c.dispute.resolution_note}</p>}
   <p className="small muted">Closing a dispute never changes the trade, Steam verification or reputation. Both traders receive the decision note.</p>
  </section></>;
}

// S26-K (ADR-019): broken agreements. The system opens the case; the person here decides, and the ladder sets what it costs.
const AGREEMENT_REASONS:Record<AgreementReason,string>={CANCELED:'Canceled after agreeing',NOT_SENT:'Offer not sent in time',WITHDRAWN:'Offer canceled on Steam',FALSE_CLAIM:'Said it was done and it was not',CLOSED_ALONE:'Closed the agreement alone'};
const penalty=(days:number)=>days?`${days} days without trading`:'a warning';
const plain=(kind:string)=>kind.replace(/_/g,' ').toLowerCase();
function AgreementCaseView({api,item,onBack,onDone}:{api:Api;item:OpenAgreementCase;onBack:()=>void;onDone:(message:string)=>void}){
 const [f,setF]=useState<AgreementCaseFile|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;api<AgreementCaseFile>('/admin/agreement-cases/'+item.id).then(x=>{rememberName(x.trade.initiator_id,x.trade.initiator_name);rememberName(x.trade.recipient_id,x.trade.recipient_name);if(live)setF(x)}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Case unavailable')});return()=>{live=false}},[api,item.id]);
 async function resolve(decision:string,note:string){setBusy(true);setErr('');try{await api(`/admin/agreement-cases/${item.id}/resolve`,'POST',{decision,note});onDone(decision==='CONFIRMED'?`Confirmed: ${item.user_name} gets ${penalty(item.penalty_days)}.`:'Closed. Nothing changes for the trader.')}catch(e){setErr(e instanceof Error?e.message:'Resolution failed');setBusy(false)}}
 return <><div className="breadcrumb"><button onClick={onBack}>← Moderation</button><span> / Broken agreement</span></div>
  <div className="pagehead"><div><h1>{AGREEMENT_REASONS[item.reason]}</h1><p>About {item.user_name}, in a trade with {item.other_name}. Confirmed in the last 90 days: {item.confirmed_breaches}.</p></div></div>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {!f?!err&&<div className="empty">Loading case…</div>:<section className="panel panelbody mod-case">
   <h3>What {item.user_name} says</h3><p>{f.case.statement?`“${f.case.statement}”`:'Nothing yet.'}</p>
   <div className="mod-sides">{[f.trade.initiator_id,f.trade.recipient_id].map(owner=><div key={owner}><h3>{nameOf(owner)} gives</h3>{f.items.filter(i=>i.snapshot_owner_id===owner).map(i=><p key={i.asset_id} className="small">{i.snapshot_title} · {money(i.snapshot_price_minor)} est.</p>)}</div>)}</div>
   <h3>What happened</h3><p className="small">It was up to {nameOf(f.trade.sender_id)} to send it on Steam.</p>
   <div className="mod-chat">{f.events.map(e=><p key={e.id}><small>{when(e.created_at)}</small>{plain(e.kind)}{e.actor_id?` · ${nameOf(e.actor_id)}`:''}</p>)}</div>
   <h3>Seen on Steam by their browsers</h3><p className="small">{f.sightings.length?f.sightings.map(s=>`${nameOf(s.observer_id)}: offer ${s.steam_offer_id} ${plain(s.state)} (${when(s.seen_at)})`).join(' · '):'Nothing. That does not prove that no offer was sent.'}</p>
   <h3>Chat ({f.messages.length})</h3>
   <div className="mod-chat">{f.messages.length?f.messages.map(m=><p key={m.id} className={m.moderation_status==='HIDDEN'?'hidden':''}><small>{nameOf(m.sender_id)} · {when(m.created_at)}{m.moderation_status==='HIDDEN'?' · hidden':''}</small>{m.body}</p>):<p className="small muted">No messages.</p>}</div>
   {!item.explained&&<p className="small">They have until {when(item.explain_until)} to explain. Until then you can only close it without consequences.</p>}
   <Decision options={[['DISMISSED','Close without consequences'],...(item.explained?[['CONFIRMED',`Confirm: ${penalty(item.penalty_days)}`] as [string,string]]:[])]} canResolve={item.canResolve} busy={busy} noteLabel="Reason. If you confirm it, the trader reads it: say what happened and which rule it breaks" onSubmit={(d,n)=>void resolve(d,n)}/>
   <p className="small muted">If the evidence is not enough, close it. If you confirm it, the trader can appeal once.</p>
  </section>}</>;
}
function AgreementsView({api,onFlash,onChanged}:{api:Api;onFlash:(m:string)=>void;onChanged:()=>void}){
 const [list,setList]=useState<OpenAgreementCase[]|null>(null),[err,setErr]=useState(''),[open,setOpen]=useState<OpenAgreementCase|null>(null);
 const load=useCallback(async()=>{try{setList(await api<OpenAgreementCase[]>('/admin/agreement-cases'));setErr('')}catch(e){setErr(e instanceof Error?e.message:'Unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 if(open)return <AgreementCaseView api={api} item={open} onBack={()=>setOpen(null)} onDone={m=>{setOpen(null);onFlash(m);void load();onChanged()}}/>;
 if(!list)return <>{err?<div className="safety-notice" role="alert">{err}</div>:<div className="empty">Loading…</div>}</>;
 return list.length?<div className="mod-list">{list.map(c=><button key={c.id} className="panel mod-card mod-dispute-row" disabled={!c.canResolve} onClick={()=>setOpen(c)}><div className="mod-card-head"><span className="status warning">{AGREEMENT_REASONS[c.reason]}</span><small>{when(c.created_at)}</small></div><p><strong>{c.user_name}</strong> · trade with {c.other_name} · {c.confirmed_breaches} confirmed in 90 days</p><p className="small">{!c.canResolve?'This case involves you. Another moderator must review it.':c.statement?`“${c.statement}”`:c.explained?'They did not explain.':`Waiting for their explanation until ${when(c.explain_until)}`}</p>{c.canResolve&&<span className="textbtn">Open case ›</span>}</button>)}</div>
  :<div className="empty"><h2>No agreements to review</h2></div>;
}

function SanctionsView({api,onFlash}:{api:Api;onFlash:(m:string)=>void}){
 const [o,setO]=useState<SanctionsOverview|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setO(await api<SanctionsOverview>('/admin/sanctions'));setErr('')}catch(e){setErr(e instanceof Error?e.message:'Unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 async function act(path:string,body:unknown,msg:string){setBusy(true);setErr('');try{await api(path,'POST',body);onFlash(msg);await load()}catch(e){setErr(e instanceof Error?e.message:'Action failed')}finally{setBusy(false)}}
 if(!o)return <>{err?<div className="safety-notice" role="alert">{err}</div>:<div className="empty">Loading…</div>}</>;
 return <>{err&&<div className="safety-notice" role="alert">{err}</div>}
  <h2 className="mod-section">Open appeals ({o.appeals.length})</h2>
  {o.appeals.length?<div className="mod-list">{o.appeals.map(a=><article key={a.id} className="panel mod-card"><div className="mod-card-head"><span className="status warning">{SANCTION_LABELS[a.kind]}</span><small>appealed {when(a.created_at)}</small></div>
   <p><strong>{a.user_name}</strong> · issued by {a.issued_by_name}{a.ends_at?` · until ${when(a.ends_at)}`:''}</p><p className="small">Sanction: “{a.sanction_note}”</p><p className="small">Appeal: “{a.note}”</p>
   {a.onlyModerator&&<p className="small safety-notice" role="note">You issued this sanction and there is nobody else to decide this appeal. Read it again with what the trader says, as if it were the first time.</p>}
   <Decision options={[['REVOKED','Lift sanction'],['UPHELD','Keep sanction']]} canResolve={a.canResolve} busy={busy} blockedReason="You issued this sanction. Another moderator must decide the appeal." noteLabel="Decision note (sent to the trader; kept in the audit log)" onSubmit={(d,n)=>void act(`/admin/appeals/${a.id}/resolve`,{decision:d,note:n},d==='REVOKED'?'Appeal accepted. Sanction lifted.':'Appeal reviewed. Sanction kept.')}/>
  </article>)}</div>:<div className="empty compact">No open appeals.</div>}
  <h2 className="mod-section">Active sanctions ({o.sanctions.length})</h2>
  {o.sanctions.length?<div className="mod-list">{o.sanctions.map(s=><article key={s.id} className="panel mod-card"><div className="mod-card-head"><span className="status warning">{SANCTION_LABELS[s.kind]}</span><small>{when(s.created_at)}{s.ends_at?` → ${when(s.ends_at)}`:''}</small></div>
   <p><strong>{s.user_name}</strong> · issued by {s.issued_by_name}</p><p className="small">“{s.note}”</p>
   <Decision options={[['REVOKE','Revoke']]} canResolve={s.canRevoke} busy={busy} blockedReason={s.appeal_open?'An appeal is open. Decide the appeal instead.':'This sanction comes from a case that involves you. Another moderator must review it.'} noteLabel="Reason for revoking (sent to the trader)" onSubmit={(_d,n)=>void act(`/admin/sanctions/${s.id}/revoke`,{note:n},'Sanction revoked.')}/>
  </article>)}</div>:<div className="empty compact">No active sanctions.</div>}
 </>;
}

type BadgeRow={user_id:string;user_name:string;status:'PENDING'|'GRANTED';requested_at:string;decided_at:string|null;rep_url:string|null;steam_url:string|null;own:boolean};
/** S26-AC: the moderator opens the page and looks. Nothing is read from that site by SkinTandem. */
function BadgesView({api,onFlash}:{api:Api;onFlash:(m:string)=>void}){
 const [rows,setRows]=useState<BadgeRow[]|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setRows(await api<BadgeRow[]>('/admin/rep-badges'))}catch(e){setErr(e instanceof Error?e.message:'Unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 async function decide(r:BadgeRow,granted:boolean){setBusy(true);setErr('');try{await api('/admin/rep-badges/'+encodeURIComponent(r.user_id),'POST',{granted});onFlash(granted?`${r.user_name} has the badge.`:`${r.user_name} does not have the badge.`)}catch(e){setErr(e instanceof Error?e.message:'Action failed')}finally{await load();setBusy(false)}}
 return <>{err&&<div className="safety-notice" role="alert">{err}</div>}
  <p className="small rep-check">{tr('Look at their public reputation and decide. The trader only learns yes or no.')}</p>
  {!rows?!err&&<div className="empty">Loading…</div>:rows.length?<div className="mod-list">{rows.map(r=><article key={r.user_id} className="panel mod-card"><div className="mod-card-head"><span className={'status '+(r.status==='PENDING'?'warning':'')}>{r.status==='PENDING'?tr('To check'):tr('Has the badge')}</span><small>{when(r.decided_at??r.requested_at)}</small></div>
   <p><strong>{r.user_name}</strong></p>
   <div className="decision-actions">{r.rep_url&&<a className="btn sm outline" href={r.rep_url} target="_blank" rel="noopener noreferrer">CSGO-Rep ↗</a>}{r.steam_url&&<a className="btn sm outline" href={r.steam_url} target="_blank" rel="noopener noreferrer">{tr('Steam profile ↗')}</a>}{!r.own&&(r.status==='PENDING'?<><button className="btn sm primary" disabled={busy} onClick={()=>void decide(r,true)}>{tr('Yes, give it')}</button><button className="btn sm outline" disabled={busy} onClick={()=>void decide(r,false)}>{tr('No')}</button></>:<button className="btn sm outline" disabled={busy} onClick={()=>void decide(r,false)}>{tr('Remove the badge')}</button>)}</div>
  </article>)}</div>:<div className="empty"><h2>{tr('No requests')}</h2></div>}</>;
}

export default function Moderation({api}:{api:Api}){
 const [q,setQ]=useState<ModerationQueue|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[view,setView]=useState<'reports'|'disputes'|'agreements'|'sanctions'|'badges'|'launch'>('reports'),[sanctioning,setSanctioning]=useState<QueueReport|null>(null),[caseId,setCaseId]=useState<string|null>(null),[flash,setFlash]=useState('');
 const load=useCallback(async()=>{try{const queue=await api<ModerationQueue>('/admin/queue');queue.reports.forEach(r=>{rememberName(r.reporter_id,r.reporter_name);rememberName(r.subject_user_id,r.subject_name)});queue.disputes.forEach(d=>{rememberName(d.initiator_id,d.initiator_name);rememberName(d.recipient_id,d.recipient_name);rememberName(d.opened_by,d.opened_by_name)});setQ(queue);setErr('')}catch(e){setErr(e instanceof Error?e.message:'Queue unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 async function resolveReport(id:string,decision:string,note:string,hideMessage:boolean){setBusy(true);setErr('');try{const r=await api<{resolvedReports:number;messageHidden:boolean}>(`/admin/reports/${id}/resolve`,'POST',{decision,note,hideMessage});setFlash(`${r.resolvedReports} ${r.resolvedReports===1?'report':'reports'} closed${r.messageHidden?' · message hidden':''}.`);await load()}catch(e){setErr(e instanceof Error?e.message:'Resolution failed')}finally{setBusy(false)}}
 if(caseId)return <DisputeCaseView api={api} id={caseId} onBack={()=>setCaseId(null)} onFlash={setFlash} onDone={()=>{setCaseId(null);setFlash('Dispute closed. Both traders were notified.');void load()}}/>;
 return <><div className="pagehead"><div><h1>Moderation</h1><p>Reports and disputes are claims to review, not Steam evidence. Decisions are logged.</p></div><button className="btn outline" onClick={()=>void load()}>Refresh</button></div>
  {q?.reserve&&<div className="safety-notice" role="note">{tr('You review only the cases that involve the main moderator. Use what you see here only to decide them: do not share it, and do not keep copies.')}</div>}
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {flash&&<div className="mod-flash" role="status">{flash}</div>}
  <div className="segment trade-tabs" role="tablist" aria-label="Moderation queue"><button role="tab" aria-selected={view==='reports'} className={view==='reports'?'active':''} onClick={()=>setView('reports')}>Reports <span>{q?.reports.length??0}</span></button><button role="tab" aria-selected={view==='disputes'} className={view==='disputes'?'active':''} onClick={()=>setView('disputes')}>Disputes <span>{q?.disputes.length??0}</span></button><button role="tab" aria-selected={view==='agreements'} className={view==='agreements'?'active':''} onClick={()=>setView('agreements')}>Agreements <span>{q?.agreementCases??0}</span></button><button role="tab" aria-selected={view==='sanctions'} className={view==='sanctions'?'active':''} onClick={()=>setView('sanctions')}>Sanctions</button>{q&&!q.reserve&&<button role="tab" aria-selected={view==='badges'} className={view==='badges'?'active':''} onClick={()=>setView('badges')}>{tr('Confirmed traders')}</button>}{q&&!q.reserve&&<button role="tab" aria-selected={view==='launch'} className={view==='launch'?'active':''} onClick={()=>setView('launch')}>Launch</button>}</div>
  {sanctioning&&<SanctionDialog api={api} userId={sanctioning.subject_user_id} userName={sanctioning.subject_name} reportId={sanctioning.id} listingId={sanctioning.target_kind==='LISTING'&&sanctioning.listing_title?sanctioning.target_id:undefined} listingTitle={sanctioning.listing_title} onClose={()=>setSanctioning(null)} onDone={msg=>{setSanctioning(null);setFlash(msg+' The report was closed as actioned.');void load()}}/>}
  {view==='launch'?<LaunchView api={api}/>:view==='badges'?<BadgesView api={api} onFlash={setFlash}/>:view==='agreements'?<AgreementsView api={api} onFlash={setFlash} onChanged={()=>void load()}/>:view==='sanctions'?<SanctionsView api={api} onFlash={setFlash}/>:!q?<div className="empty">Loading queue…</div>:view==='reports'?(q.reports.length?<div className="mod-list">{q.reports.map(r=><ReportCard key={r.id} r={r} busy={busy} onResolve={(id,d,n,h)=>void resolveReport(id,d,n,h)} onSanction={setSanctioning}/>)}</div>:<div className="empty"><h2>No open reports</h2></div>)
   :(q.disputes.length?<div className="mod-list">{q.disputes.map((d:QueueDispute)=><button key={d.id} className="panel mod-card mod-dispute-row" onClick={()=>setCaseId(d.id)}><div className="mod-card-head"><span className="status warning">{DISPUTE_REASONS[d.reason]||d.reason}</span><small>{when(d.created_at)}</small></div><p><strong>{nameOf(d.initiator_id)} ↔ {nameOf(d.recipient_id)}</strong> · opened by {d.opened_by_name} · trade {d.trade_status}</p><p className="small">“{d.note}”</p><span className="textbtn">Open case ›</span></button>)}</div>:<div className="empty"><h2>No open disputes</h2></div>)}
 </>;
}
