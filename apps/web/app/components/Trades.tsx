'use client';
import {tr,intl} from '../i18n';
import Avatar from './Avatar';
import {useState} from 'react';
import {type TradeSummary,type TradePreview,type TradeTab,statusLabel,nameOf} from '../api-types';
import {balance,estimateText} from '../trade-view';
import {tradeProgress} from '../trade-progress';
import './trade-progress.css';
import {EmptySwap,Pic,Seam} from './Swap';
import './trades-list.css';
/** S06-F: pictures of what changes hands (up to four), then how many more. S26-AF: large, with its name. */
function Side({label,items,count}:{label:string;items:TradePreview[];count:number}){
 const names=items.map(x=>x.title.replace('★ ','')+(x.phase?` (${x.phase})`:'')),more=count-items.length;
 return <span className={'tc-side n'+Math.min(count,4)} role="img" aria-label={label+': '+names.join(', ')+(more>0?tr(' and {0} more',more):'')}>
  <span className="tc-pics">{items.map((x,i)=><Pic key={i} item={x}/>)}{more>0&&<b className="tc-more">+{more}</b>}</span>
  <span className="tc-name">{names[0]?.split(' | ').map((x,i)=><span key={i}>{x}</span>)}{count>1&&<small>{count===2?tr('and 1 more'):tr('and {0} more',count-1)}</small>}</span></span>;
}
const amount=(value:string|number|null)=>value===null?null:Number(value);
const tabs:TradeTab[]=['Action needed','Waiting','On Steam','Completed'];
function badge(t:TradeSummary){return t.tab==='Action needed'?'accent':t.status==='FINAL'||t.status==='AGREED'?'success':t.status==='MISMATCH'||t.status==='REVERSED'?'danger':t.tab==='On Steam'?'pending':''}
export default function Trades({trades,actor,onOpen,onMarket}:{trades:TradeSummary[];actor:string;onOpen:(id:string)=>void;onMarket:()=>void}){
 // Opens on the first tab that has something, so an exchange waiting on Steam is never hidden behind an empty list.
 const [picked,setTab]=useState<TradeTab|null>(null),tab=picked??tabs.find(x=>trades.some(t=>t.tab===x))??'Action needed';
 const filtered=trades.filter(x=>x.tab===tab);
 if(!trades.length)return <><div className="pagehead"><h1>{tr('Trades')}</h1></div><EmptySwap title={tr('No trades yet')}><p>{tr('Pick a skin in the Market and offer yours for it. The other trader can accept or make a counteroffer, and you follow every step here.')}</p><button className="btn primary" onClick={onMarket}>{tr('Browse market')}</button></EmptySwap></>;
 return <><div className="pagehead"><div><h1>{tr('Trades')}</h1><p>{tr('Negotiate, agree and track your exchanges.')}</p></div><button className="btn outline" onClick={onMarket}>{tr('Browse market')}</button></div><div className="segment trade-tabs" role="tablist" aria-label={tr('Trade status')}>{tabs.map(x=><button key={x} role="tab" aria-selected={tab===x} className={tab===x?'active':''} onClick={()=>setTab(x)}>{tr(x==='Completed'?'Closed trades':x)} <span>{trades.filter(t=>t.tab===x).length}</span></button>)}</div><section className={'trades-list'+(filtered.length?'':' panel')}>{filtered.length?filtered.map(t=>{const initiator=t.initiator_id===actor,other=t.counterparty_name||nameOf(initiator?t.recipient_id:t.initiator_id),mine=amount(initiator?t.offered_minor:t.requested_minor),theirs=amount(initiator?t.requested_minor:t.offered_minor),b=balance(mine,theirs),mineCount=initiator?t.offered_count:t.requested_count,theirCount=initiator?t.requested_count:t.offered_count;const p=tradeProgress({status:t.status,initiatorId:t.initiator_id,senderId:t.steam_sender_id,recipientId:t.recipient_id,proposerId:t.proposer_id,steamOfferId:t.steam_offer_id,steamVerification:t.steam_verification,protectedUntil:t.protected_until,closureRequested:!!t.closure_requested_by,acceptedBoth:!!t.steam_accepted_both,saidDone:t.said_done??[],sightings:t.steam_seen?[t.steam_seen]:[]},actor,id=>id===actor?'you':other),r=p.steps[3]!;const seen=!!t.steam_seen&&['AGREED','PENDING_ON_STEAM'].includes(t.status)&&r.state!=='current';
   const label=t.closure_requested_by?tr('Closure requested'):t.canceled?tr('Trade canceled'):t.steam_accepted_both?tr('Finished'):seen?r.label+tr(' · unverified'):statusLabel(t.status,t.steam_outcome);
   // Not the same words twice: "Canceled on Steam" and then "Canceled on Steam · seen by…".
   const rest=p.next.startsWith(r.label+' · ')&&label.startsWith(r.label)?p.next.slice(r.label.length+3):p.next===label?'':p.next,next=rest&&rest[0]!.toUpperCase()+rest.slice(1);
   return <button key={t.id} className={'trade-list-row'+(t.tab==='Action needed'?' yours':'')} onClick={()=>onOpen(t.id)}>
    <span className="tc-head"><Avatar name={other} hash={t.counterparty_avatar}/><span className="tc-who"><strong>{other}</strong><small>{new Date(t.updated_at).toLocaleDateString(intl,{day:'numeric',month:'short'})}{t.current_revision>1&&' · '+tr('Revision')+' '+t.current_revision}</small></span>
     <span className={'status '+(t.steam_accepted_both?'success':seen?(r.state==='failed'?'danger':'success'):badge(t))}>{label}</span></span>
    <span className="tc-swap"><Side label={tr('You give')} items={(initiator?t.offered_preview:t.requested_preview)??[]} count={mineCount}/><Side label={tr('You get')} items={(initiator?t.requested_preview:t.offered_preview)??[]} count={theirCount}/></span>
    <Seam give={mine} get={theirs} giveText={estimateText(mine)} getText={estimateText(theirs)}/>
    <span className="tc-foot"><strong className={b.tone}>{b.label}</strong>{next&&<span>{next}</span>}</span>
   </button>}):<div className="empty"><h2>{tab==='Action needed'?tr('Nothing needs your action'):tab==='Waiting'?tr('You are not waiting for anyone'):tab==='On Steam'?tr('No exchanges on Steam'):tr('No completed trades yet')}</h2><p>{tab==='Action needed'?tr('New offers and counteroffers that require your decision will appear here.'):tab==='Waiting'?tr('Offers you send appear here while you wait for a response.'):tab==='On Steam'?tr('Agreed exchanges appear here for manual Steam handoff.'):tr('Your closed exchanges will appear here.')}</p></div>}</section></>
}
