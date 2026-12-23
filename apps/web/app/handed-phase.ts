// S06-O: which single step the room shows after the agreement.
import type {TradeDetail} from './api-types';
import {latestSighting} from './trade-progress';

/** Who pressed "I have my skins" for the revision agreed now. */
export const confirmedBy=(t:Pick<TradeDetail,'events'|'revision'>)=>[...new Set(t.events.filter(e=>e.kind==='EXCHANGE_CONFIRMED'&&Number(e.payload?.revision)===t.revision.number).map(e=>e.actor_id).filter((x):x is string=>!!x))];
/** Closed because the exchange was done, not given up. */
export const isCompleted=(t:Pick<TradeDetail,'status'|'events'>)=>t.status==='CLOSED_UNVERIFIED'&&t.events.some(e=>e.kind==='EXCHANGE_COMPLETED'||e.kind==='STEAM_ACCEPTED_BY_BOTH');

export type Phase='send'|'wait-send'|'their-turn'|'your-turn'|'mobile'|'checking'|'confirm'|'done'|'other';
export function handedPhase(t:TradeDetail,actor:string):Phase{
 if(isCompleted(t))return 'done';
 if(!['AGREED','PENDING_ON_STEAM'].includes(t.status)||t.closureRequest||t.steamVerification==='VERIFIED')return 'other';
 const sight=latestSighting(t.steamObservations??[]),said=new Set([...confirmedBy(t),...(t.steamObservations??[]).filter(o=>o.state==='ACCEPTED').map(o=>o.observerId)]);
 if(said.has(actor))return 'checking';
 if(said.size)return 'confirm';
 const sender=t.initiatorId===actor,failed=!!sight&&['DECLINED','CANCELED','EXPIRED','INVALID','COUNTERED'].includes(sight.state);
 if(!t.steamOfferId&&(!sight||failed))return sender?'send':'wait-send';
 if(failed||sight?.state==='IN_ESCROW')return 'other';
 if(sight?.state==='NEEDS_CONFIRMATION')return sender?'mobile':'your-turn';
 return sender?'their-turn':'your-turn';
}

