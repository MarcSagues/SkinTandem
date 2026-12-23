'use client';
// S16-D (ADR-016): how an exchange finishes. One trader's word plus both public inventories, or both words.
import {tr} from '../i18n';
import {useExtension,canHaveExtension} from '../extension';
import type {TradeDetail} from '../api-types';

/** Who pressed "I have my skins" for the revision agreed now. */
export const confirmedBy=(t:Pick<TradeDetail,'events'|'revision'>)=>[...new Set(t.events.filter(e=>e.kind==='EXCHANGE_CONFIRMED'&&Number(e.payload?.revision)===t.revision.number).map(e=>e.actor_id).filter((x):x is string=>!!x))];

/** Closed because the exchange was done, not given up. */
export const isCompleted=(t:Pick<TradeDetail,'status'|'events'>)=>t.status==='CLOSED_UNVERIFIED'&&t.events.some(e=>e.kind==='EXCHANGE_COMPLETED'||e.kind==='STEAM_ACCEPTED_BY_BOTH');

export default function ReceivedPanel({trade,actor,name,busy,onConfirm}:{trade:TradeDetail;actor:string;name:string;busy:boolean;onConfirm:()=>void}){
 const ext=useExtension();
 if(!['AGREED','PENDING_ON_STEAM'].includes(trade.status)||trade.steamVerification==='VERIFIED')return null;
 const pressed=confirmedBy(trade),seen=(trade.steamObservations??[]).filter(o=>o.state==='ACCEPTED').map(o=>o.observerId),said=new Set([...pressed,...seen]);
 const mine=said.has(actor),other=[...said].some(x=>x!==actor);
 return <section className={'received-panel'+(other&&!mine?' ask':'')} aria-live="polite">
  <div><strong>{mine?tr('SkinTandem is checking both Steam inventories'):other?tr('{0} says the exchange is done',name):tr('Already swapped on Steam?')}</strong>
   <p>{mine?tr('When the skins have changed hands, the trade finishes by itself. It usually takes a few minutes. {0} can also confirm it.',name):other?tr('If you have your skins, confirm it and the trade is finished.'):ext?tr('The extension notices it by itself with Chrome open. You can also confirm it here.'):tr('Confirm it here and SkinTandem checks both inventories.')+(canHaveExtension()?' '+tr('With the extension it is automatic.'):'')}</p></div>
  {!mine&&<button type="button" className={'btn '+(other||trade.status==='PENDING_ON_STEAM'?'primary':'outline')} disabled={busy} onClick={onConfirm}>{tr('I have my skins')}</button>}
 </section>;
}
