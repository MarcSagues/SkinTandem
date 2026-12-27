'use client';
// S06-O (Marc, 2026-12-23: "too much information; once sent or accepted, do not offer to open the trade again"). After the
// agreement the room says one thing: what happens now, with at most one main action, and the skins. The rest is folded.
import {useState,type ReactNode} from 'react';
import {tr,intl} from '../i18n';
import type {TradeDetail} from '../api-types';
import CancelTrade from './CancelTrade';
import {LocalModal} from './Market';
import {eventText} from '../history-events';
import {claimWait,confirmedBy,handedPhase,canceledEvent,offerOnSteam,sendDeadline,type Phase} from '../handed-phase';
import {statusNotice} from '../trade-view';
import {tradeProgress,type ProgressInput} from '../trade-progress';
import TradeProgress from './TradeProgress';
import SteamCheck from './SteamCheck';

export default function HandedPanel({trade,actor,name,nameOf,busy,onConfirm,onCancel,send,items,report,details}:{onCancel:()=>Promise<void>;trade:TradeDetail;actor:string;name:string;nameOf:(id:string)=>string;busy:boolean;onConfirm:()=>void;/** Opens the Steam window; only shown while there is something to send. */send:ReactNode;items:ReactNode;/** Offer number just brought back from Steam. */report:ReactNode;details:ReactNode}){
 const input:ProgressInput={status:trade.status,initiatorId:trade.initiatorId,senderId:trade.senderId,recipientId:trade.recipientId,proposerId:trade.revision.proposerId,steamOfferId:trade.steamOfferId,steamVerification:trade.steamVerification,protectedUntil:trade.protectedUntil,closureRequested:!!trade.closureRequest,sightings:trade.steamObservations??[],saidDone:confirmedBy(trade),events:trade.events};
 const {steps,next}=tradeProgress(input,actor,nameOf),phase=handedPhase(trade,actor);
 const [canceling,setCanceling]=useState(false),[claiming,setClaiming]=useState(false),deadline=sendDeadline(trade),late=!!deadline&&deadline.getTime()<Date.now(),until=deadline?.toLocaleString(intl,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})??'',canceled=canceledEvent(trade),taken=!!trade.senderId;
 const TEXT:Record<Phase,[string,string]>={
  send:[tr('Send the offer on Steam'),late?tr('The time to send it has passed. Send it now or {0} can cancel.',name):(until?tr('You have until {0}.',until):'')+(taken?'':' '+tr('{0} can send it too: whoever gets there first.',name))],
  'wait-send':[taken?tr('{0} is sending you the offer',name):tr('Send it yourself or wait for {0}',name),late?tr('{0} has not sent it in time. You can keep waiting or cancel without penalty.',name):(until?tr('They have until {0}.',until)+' ':'')+(taken?tr('Accept it there only if it has exactly these skins.'):tr('Whoever gets there first. If you open it, it is up to you to send it.'))],
  canceled:[tr('Trade canceled'),canceled?eventText(canceled,actor,nameOf)+'. '+tr('The skins of both of you are free again.'):''],
  mobile:[tr('Confirm the offer in the Steam app'),tr('Until you confirm it, {0} does not receive it.',name)],
  'their-turn':[tr('Waiting for {0} to accept',name),tr('The offer is on Steam. When they accept it, it is marked as done here by itself in a few minutes.')],
  'your-turn':[tr('Accept the offer on Steam'),tr('Accept it there only if it has exactly these skins.')],
  checking:[tr('Offer accepted'),tr('We are checking both inventories. It finishes by itself in a few minutes.')],
  confirm:[tr('Do you have your skins?'),tr('{0} says the exchange is done.',name)],
  done:[tr('Exchange completed'),tr('The agreed skins left both inventories or you both confirmed it. If you did not get yours, report it from Details and help. Steam may still reverse it for 7 days.')],
  other:[next,statusNotice(trade,false)],
 };
 const [title,text]=TEXT[phase],atSteam=['mobile','their-turn','your-turn'].includes(phase),onSteam=offerOnSteam(trade),accepted=(trade.steamObservations??[]).some(o=>o.state==='ACCEPTED');
 return <section className={'panel steam-panel handed '+phase}>
  <TradeProgress actor={actor} name={nameOf} input={input} compact/>
  <div className="handed-now" aria-live="polite"><h2>{title}</h2>{text&&<p>{text}</p>}
   {report??(phase==='send'||phase==='wait-send'&&!taken?send:phase==='your-turn'||phase==='wait-send'?<a className="btn primary" href="https://steamcommunity.com/my/tradeoffers/" target="_blank" rel="noopener noreferrer">{tr('See my offers on Steam')}</a>:phase==='confirm'?<button type="button" className="btn primary" disabled={busy} onClick={onConfirm}>{tr('I have my skins')}</button>:null)}
   {phase==='wait-send'&&taken&&!report&&send}
   {!report&&(atSteam||phase==='wait-send'||phase==='send')&&<SteamCheck/>}
   {(atSteam||phase==='wait-send')&&!report&&<button type="button" className="textbtn" disabled={busy} onClick={()=>setClaiming(true)}>{tr('I already have my skins')}</button>}
   {(atSteam||phase==='send'||phase==='wait-send'||(['confirm','checking'].includes(phase)&&!accepted))&&<button type="button" className="textbtn handed-cancel" disabled={busy} onClick={()=>setCanceling(true)}>{tr('Cancel trade')}</button>}
  </div>
  {/* Outside the centred block, or the dialogs would inherit its centring. */}
  {/* S26-W: one tap here told the other person it was done, stopped the trade from being canceled for an hour and could end with a moderator. */}
  {claiming&&<LocalModal title={tr('Do you already have your skins?')} onClose={()=>setClaiming(false)} footer={<><button type="button" className="btn" onClick={()=>setClaiming(false)}>{tr('Not yet')}</button><button type="button" className="btn primary" disabled={busy} onClick={()=>{setClaiming(false);onConfirm()}}>{tr('Yes, I have them')}</button></>}><p>{tr('Say yes only if they are already in your Steam inventory. We tell {0} and check both inventories.',name)}</p><p>{tr('If it is not true, a moderator may look at it.')}</p></LocalModal>}
  {canceling&&<CancelTrade trade={trade} actor={actor} name={name} busy={busy} onSteam={onSteam} checking={claimWait(trade)} onClose={()=>setCanceling(false)} onCancel={()=>void onCancel().then(()=>setCanceling(false))}/>}
  {items}
  <details className="handed-more"><summary>{tr('Details and help')}</summary><div>
   <section><h3>{tr('How it is going')}</h3><ol className="handed-steps">{steps.map(s=><li key={s.id} className={s.state}><strong>{s.label}</strong><span>{s.detail}</span></li>)}</ol></section>
   <section><h3>{tr('If something does not add up')}</h3>
    {phase==='send'&&<div className="help-row"><p><strong>{tr('Have you already swapped?')}</strong><span>{tr('Say so and we check both inventories.')}</span></p><button type="button" className="btn outline sm" disabled={busy} onClick={()=>setClaiming(true)}>{tr('I already have my skins')}</button></div>}
    {details}</section>
  </div></details>
 </section>;
}
