'use client';
// S25-A (ADR-017): canceling after the agreement. Says what it costs before doing it, and what to do first when Steam has an offer.
import {tr,intl} from '../i18n';
import {cancelCost,senderOf} from '../handed-phase';
import type {TradeDetail} from '../api-types';
import {LocalModal} from './Market';

export default function CancelTrade({trade,actor,name,busy,onSteam,checking,onClose,onCancel}:{trade:TradeDetail;actor:string;name:string;busy:boolean;/** An offer is waiting on Steam. */onSteam:boolean;/** Someone says it is done: both inventories are being checked until then. */checking:Date|null;onClose:()=>void;onCancel:()=>void}){
 const sender=senderOf(trade)===actor,cost=cancelCost(trade,actor);
 if(onSteam)return <LocalModal title={tr('Cancel the trade')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{tr('Close')}</button>}>
  <div className="cancel-trade"><p>{sender?tr('The offer is already on Steam. Cancel it there first; then you can cancel here.'):tr('The offer is already on Steam. Decline it there first; then you can cancel here.')}</p>
   <a className="btn primary" href={'https://steamcommunity.com/my/tradeoffers/'+(sender?'sent/':'')} target="_blank" rel="noopener noreferrer">{tr('See my offers on Steam')}</a>
   <small>{tr('Without the extension SkinTandem may not notice that it is gone. In that case, use Close agreement in Details and help.')}</small></div>
 </LocalModal>;
 if(checking)return <LocalModal title={tr('Cancel the trade')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{tr('Close')}</button>}>
  <div className="cancel-trade"><p>{tr('One of you said the skins are already there, so we are checking both inventories. If it is not true, you can cancel from {0}.',checking.toLocaleTimeString(intl,{hour:'2-digit',minute:'2-digit'}))}</p></div>
 </LocalModal>;
 return <LocalModal title={tr('Cancel the trade?')} onClose={()=>{if(!busy)onClose()}} footer={<><button className="btn danger" disabled={busy} onClick={onCancel}>{busy?tr('Saving…'):tr('Cancel trade')}</button><button className="btn primary" disabled={busy} onClick={onClose}>{tr('Keep the trade')}</button></>}>
  <div className="cancel-trade">
   {cost==='penalty'?<><p>{tr('{0} is counting on this trade. If you cancel now, a moderator will look at it. You can explain what happened. If they confirm that you broke the agreement:',name)}</p>
     <ol className="cancel-ladder"><li><strong>{tr('1st time')}</strong>{tr('Warning')}</li><li><strong>{tr('2nd')}</strong>{tr('2 days without trading')}</li><li><strong>{tr('3rd')}</strong>{tr('7 days')}</li><li><strong>{tr('4th')}</strong>{tr('30 days')}</li></ol><small>{tr('Only what a moderator confirmed in the last 90 days counts. You can appeal.')}</small></>
    :<p>{cost==='grace'?tr('You have just agreed it, so canceling has no penalty.'):cost==='claimed'?tr('{0} said the exchange was done. If the skins have not moved, canceling has no penalty for you.',name):cost==='not-sent'?tr('{0} had a day to send the offer and did not. Canceling has no penalty for you.',name):tr('The offer on Steam did not go through. Canceling has no penalty.')}</p>}
   <p>{tr('The skins of both of you are free again.')}</p>
   {sender&&<small>{tr('If you already sent the offer on Steam, cancel it there too.')}</small>}
  </div>
 </LocalModal>;
}
