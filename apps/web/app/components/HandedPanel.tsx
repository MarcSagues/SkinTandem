'use client';
// S06-O (Marc, 2026-12-23: "too much information; once sent or accepted, do not offer to open the trade again"). After the
// agreement the room says one thing: what happens now, with at most one main action, and the skins. The rest is folded.
import type {ReactNode} from 'react';
import {tr} from '../i18n';
import type {TradeDetail} from '../api-types';
import {confirmedBy,handedPhase,type Phase} from '../handed-phase';
import {statusNotice} from '../trade-view';
import {tradeProgress,type ProgressInput} from '../trade-progress';
import TradeProgress from './TradeProgress';

export default function HandedPanel({trade,actor,name,nameOf,busy,onConfirm,send,items,report,details}:{trade:TradeDetail;actor:string;name:string;nameOf:(id:string)=>string;busy:boolean;onConfirm:()=>void;/** Opens the Steam window; only shown while there is something to send. */send:ReactNode;items:ReactNode;/** Offer number just brought back from Steam. */report:ReactNode;details:ReactNode}){
 const input:ProgressInput={status:trade.status,initiatorId:trade.initiatorId,recipientId:trade.recipientId,proposerId:trade.revision.proposerId,steamOfferId:trade.steamOfferId,steamVerification:trade.steamVerification,protectedUntil:trade.protectedUntil,closureRequested:!!trade.closureRequest,sightings:trade.steamObservations??[],saidDone:confirmedBy(trade),events:trade.events};
 const {steps,next}=tradeProgress(input,actor,nameOf),phase=handedPhase(trade,actor);
 const TEXT:Record<Phase,[string,string]>={
  send:[tr('Send the offer on Steam'),''],
  'wait-send':[tr('{0} sends you the offer on Steam',name),tr('Accept it there only if it has exactly these skins.')],
  mobile:[tr('Confirm the offer in the Steam app'),tr('Until you confirm it, {0} does not receive it.',name)],
  'their-turn':[tr('Waiting for {0} to accept',name),tr('The offer is on Steam. When it is accepted, this finishes by itself.')],
  'your-turn':[tr('Accept the offer on Steam'),tr('Accept it there only if it has exactly these skins.')],
  checking:[tr('Offer accepted'),tr('We are checking both inventories. It finishes by itself in a few minutes.')],
  confirm:[tr('Do you have your skins?'),tr('{0} says the exchange is done.',name)],
  done:[tr('Exchange completed'),tr('Steam may still reverse it for 7 days. Sync your inventory before trading again.')],
  other:[next,statusNotice(trade,false)],
 };
 const [title,text]=TEXT[phase],onSteam=['mobile','their-turn','your-turn'].includes(phase);
 return <section className={'panel steam-panel handed '+phase}>
  <TradeProgress actor={actor} name={nameOf} input={input} compact/>
  <div className="handed-now" aria-live="polite"><h2>{title}</h2>{text&&<p>{text}</p>}
   {report??(phase==='send'?send:phase==='your-turn'||phase==='wait-send'?<a className={'btn '+(phase==='your-turn'?'primary':'outline')} href="https://steamcommunity.com/my/tradeoffers/" target="_blank" rel="noopener noreferrer">{tr('See my offers on Steam')}</a>:phase==='confirm'?<button type="button" className="btn primary" disabled={busy} onClick={onConfirm}>{tr('I have my skins')}</button>:null)}
   {(onSteam||phase==='wait-send')&&!report&&<button type="button" className="textbtn" disabled={busy} onClick={onConfirm}>{tr('I already have my skins')}</button>}
  </div>
  {items}
  <details className="handed-more"><summary>{tr('Details and help')}</summary><div>
   <ul className="handed-steps">{steps.map(s=><li key={s.id}><strong>{s.label}</strong><span>{s.detail}</span></li>)}</ul>
   {phase==='send'&&<button type="button" className="btn outline sm" disabled={busy} onClick={onConfirm}>{tr('I already have my skins')}</button>}
   {details}
  </div></details>
 </section>;
}
