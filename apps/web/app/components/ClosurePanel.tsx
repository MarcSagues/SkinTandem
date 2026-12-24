'use client';
import {isCompleted,canceledEvent} from '../handed-phase';
import {tr,intl} from '../i18n';
import {useState} from 'react';
import {type TradeDetail} from '../api-types';
import {tradeActions} from '../trade-view';

type Action='request'|'withdraw'|'confirm';
export function ClosurePanel({trade,actor,busy,onAction}:{trade:TradeDetail;actor:string;busy:boolean;onAction:(action:Action,attested:boolean)=>void}){
 const [checked,setChecked]=useState(false);
 const actions=tradeActions(trade,actor);
 if(isCompleted(trade)||canceledEvent(trade))return null; // the notice above already says it
 if(trade.status==='CLOSED_UNVERIFIED')return <div className="safety-notice"><strong>{tr('Closed in SkinTandem only')}</strong><p>{tr('Steam outcome unknown. This does not cancel an offer or count as a rejection or reversal. Sync your inventory before trading again.')}</p></div>;
 if(!actions.canRequestClosure&&!trade.closureRequest)return null;
 const request=trade.closureRequest,mine=request?.requestedBy===actor;
 return <section className="closure-panel" aria-label={tr('Close agreement without Steam verification')}>
  <h3>{request?tr('Closure requested'):tr('Close agreement')}</h3>
  <p>{request?(mine?(actions.canConfirmClosure?tr('The 48-hour wait has ended. You can close the agreement after confirming again.'):tr('Waiting for the other trader. You can close it yourself from {0}.',new Date(request.canFinishAt).toLocaleString(intl))):tr('The other trader has requested closure. Confirm only after checking Steam.')):tr('If the Steam offer is finished or never sent, request closure here. The other trader can confirm immediately; if they do not respond, you can confirm after 48 hours.')}</p>
  <p className="small">{tr('Cancel or decline any open offer in Steam first. SkinTandem cannot do this for you. Closing releases the platform reservation; it does not prove a Steam result or affect reputation.')}</p>
  {(actions.canRequestClosure||actions.canConfirmClosure)&&<label className="closure-check"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/><span>{tr('I checked Steam and no offer for this agreement remains open (finished, canceled or never sent). The Steam outcome will stay unverified.')}</span></label>}
  <div className="closure-buttons">
   {actions.canRequestClosure&&<button className="btn outline" disabled={busy||!checked} onClick={()=>onAction('request',checked)}>{tr('Request closure')}</button>}
   {actions.canConfirmClosure&&<button className="btn danger" disabled={busy||!checked} onClick={()=>onAction('confirm',checked)}>{tr('Close without verification')}</button>}
   {actions.canWithdrawClosure&&<button className="btn outline" disabled={busy} onClick={()=>onAction('withdraw',false)}>{tr('Withdraw closure request')}</button>}
  </div>
 </section>;
}
