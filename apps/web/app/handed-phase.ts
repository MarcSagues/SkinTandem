// S06-O: which single step the room shows after the agreement.
import type {TradeDetail} from './api-types';
import {latestSighting} from './trade-progress';

/** S26-I: who sends it on Steam: whoever took it or, until then, who made the offer. */
export const senderOf=(t:Pick<TradeDetail,'initiatorId'|'senderId'>)=>t.senderId??t.initiatorId;
/** Who pressed "I have my skins" for the revision agreed now. */
export const confirmedBy=(t:Pick<TradeDetail,'events'|'revision'>)=>[...new Set(t.events.filter(e=>e.kind==='EXCHANGE_CONFIRMED'&&Number(e.payload?.revision)===t.revision.number).map(e=>e.actor_id).filter((x):x is string=>!!x))];
/** Closed because the exchange was done, not given up. */
export const isCompleted=(t:Pick<TradeDetail,'status'|'events'>)=>t.status==='CLOSED_UNVERIFIED'&&t.events.some(e=>e.kind==='EXCHANGE_COMPLETED'||e.kind==='STEAM_ACCEPTED_BY_BOTH');

/** S25-A (ADR-017): the trade was called off after the agreement. */
export const canceledEvent=(t:Pick<TradeDetail,'status'|'events'>)=>t.status==='CLOSED_UNVERIFIED'?t.events.find(e=>e.kind==='AGREEMENT_CANCELED'||e.kind==='AGREEMENT_NOT_SENT'):undefined;
/** The same numbers as the API (service.ts cancelAgreement). */
export const CANCEL_GRACE_MINUTES=15,SEND_WITHIN_HOURS=24;
export const sendDeadline=(t:Pick<TradeDetail,'events'>):Date|null=>{const at=t.events.filter(e=>e.kind==='AGREEMENT_REACHED').at(-1)?.created_at;return at?new Date(Date.parse(at)+SEND_WITHIN_HOURS*3_600_000):null};
/** S25-C: how long someone's "I have my skins" holds the trade while both inventories are looked at. */
export const CLAIM_CHECK_MINUTES=60;
/** An agreement can only be changed in the first minutes; later, go ahead or cancel. */
export const canReopen=(t:Pick<TradeDetail,'events'>,now=Date.now())=>{const end=sendDeadline(t)?.getTime();return end!==undefined&&now<end-SEND_WITHIN_HOURS*3_600_000+CANCEL_GRACE_MINUTES*60_000};
/** When the first "I have my skins" of this agreement was said. */
const claimedAt=(t:Pick<TradeDetail,'events'|'revision'>)=>{const e=t.events.filter(e=>e.kind==='EXCHANGE_CONFIRMED'&&Number(e.payload?.revision)===t.revision.number).map(e=>Date.parse(e.created_at));return e.length?Math.min(...e):null};
/** While the claim is being checked: until when. Null when there is nothing to wait for. */
export const claimWait=(t:TradeDetail,now=Date.now()):Date|null=>{const at=claimedAt(t),end=at===null?null:at+CLAIM_CHECK_MINUTES*60_000;return end!==null&&end>now&&!canReopen(t,now)?new Date(end):null};
/** What canceling means for the person who presses it. */
export function cancelCost(t:TradeDetail,actor:string,now=Date.now()):'grace'|'not-sent'|'failed'|'claimed'|'penalty'{
 const end=sendDeadline(t)?.getTime()??now,sight=latestSighting(t.steamObservations??[]),said=confirmedBy(t),sender=senderOf(t),other=sender===t.initiatorId?t.recipientId:t.initiatorId,took=t.senderAt?Date.parse(t.senderAt):null;
 if(now<end-SEND_WITHIN_HOURS*3_600_000+CANCEL_GRACE_MINUTES*60_000)return 'grace';
 // S26-I: an offer seen before this sender took it was the other one's.
 if(sight)return sight.state==='CANCELED'&&actor===(took!==null&&Date.parse(sight.seenAt)<took?other:sender)?'penalty':'failed';
 if(said.length)return actor!==sender&&!said.includes(actor)?'claimed':'penalty';
 // Taking it once the day is over does not move the blame.
 return now>=end&&actor!==(took!==null&&took>=end?other:sender)?'not-sent':'penalty';
}
/** An offer waits on Steam: seen there, or its number was typed by hand less than a day after the agreement. */
export function offerOnSteam(t:TradeDetail,now=Date.now()):boolean{
 const sight=latestSighting(t.steamObservations??[]);
 if(sight)return !['DECLINED','CANCELED','EXPIRED','INVALID','COUNTERED'].includes(sight.state);
 return !!t.steamOfferId&&!confirmedBy(t).length&&now<(sendDeadline(t)?.getTime()??now);
}
export type Phase='send'|'wait-send'|'their-turn'|'your-turn'|'mobile'|'checking'|'confirm'|'moved'|'done'|'canceled'|'other';
export function handedPhase(t:TradeDetail,actor:string):Phase{
 if(isCompleted(t))return 'done';
 if(canceledEvent(t))return 'canceled';
 if(!['AGREED','PENDING_ON_STEAM'].includes(t.status)||t.closureRequest||t.steamVerification==='VERIFIED')return 'other';
 const sight=latestSighting(t.steamObservations??[]),said=new Set([...confirmedBy(t),...(t.steamObservations??[]).filter(o=>o.state==='ACCEPTED').map(o=>o.observerId)]);
 if(said.has(actor))return 'checking';
 if(said.size)return 'confirm';
 // S26-Z: both inventories show the skins gone and nobody has said it yet.
 if(t.events.some(e=>e.kind==='SKINS_MOVED'&&Number(e.payload?.revision)===t.revision.number))return 'moved';
 const sender=senderOf(t)===actor,failed=!!sight&&['DECLINED','CANCELED','EXPIRED','INVALID','COUNTERED'].includes(sight.state);
 if(!t.steamOfferId&&(!sight||failed))return sender?'send':'wait-send';
 if(failed||sight?.state==='IN_ESCROW')return 'other';
 if(sight?.state==='NEEDS_CONFIRMATION')return sender?'mobile':'your-turn';
 return sender?'their-turn':'your-turn';
}

