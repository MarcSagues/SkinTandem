// S16-B (Marc, 2026-12-21): "the web must say where each trade stands — sent by the user or not, accepted…".
// One model for the trade room's progress bar and the Trades list line. Steam results come only from participant
// sightings relayed by the optional extension (never verified) or from an authorized source (verified).
import type {TradeStatus} from './api-types';

export type SteamSighting={observerId:string;offerId:string;state:string;seenAt:string};
export type StepState='done'|'current'|'todo'|'failed';
export type Step={id:'offer'|'agreed'|'sent'|'result'|'done';label:string;state:StepState;detail:string};
export type ProgressInput={status:TradeStatus;initiatorId:string;recipientId:string;proposerId:string;steamOfferId?:string|null;steamVerification?:string|null;protectedUntil?:string|null;closureRequested?:boolean;acceptedBoth?:boolean;sightings:SteamSighting[];events?:{kind:string;actor_id:string|null;created_at:string}[]};

const SEEN:Record<string,string>={ACTIVE:'waiting for a reply',NEEDS_CONFIRMATION:'waiting for mobile confirmation',ACCEPTED:'accepted',DECLINED:'declined',CANCELED:'canceled',COUNTERED:'countered',IN_ESCROW:'on hold by Steam',EXPIRED:'expired',INVALID:'no longer valid (items changed)'};
const FAILED=new Set(['DECLINED','CANCELED','EXPIRED','INVALID','COUNTERED']);
const CLOSED_EARLY=new Set<TradeStatus>(['DECLINED','WITHDRAWN','EXPIRED','SUPERSEDED']);
const when=(iso?:string|null)=>{if(!iso)return '';const d=new Date(iso);return isNaN(+d)?'':d.toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})};
const at=(iso?:string|null)=>{const w=when(iso);return w?' · '+w:''};

/** Latest sighting, preferring the newest; null when nobody's browser has seen the offer. */
export function latestSighting(s:SteamSighting[]):SteamSighting|null{return [...s].sort((a,b)=>Date.parse(b.seenAt)-Date.parse(a.seenAt))[0]??null}
export const seenText=(s:SteamSighting,name:(id:string)=>string,actor:string)=>`${SEEN[s.state]??s.state.toLowerCase()} on Steam · seen by ${s.observerId===actor?'your':name(s.observerId)+"'s"} browser${at(s.seenAt)} · not verified`;

export function tradeProgress(t:ProgressInput,actor:string,name:(id:string)=>string):{steps:Step[];next:string}{
 const you=(id:string)=>id===actor?'you':name(id);
 const sender=t.initiatorId,receiver=t.recipientId,other=actor===sender?receiver:sender;
 const ev=(k:string)=>t.events?.filter(e=>e.kind===k).at(-1);
 const sight=latestSighting(t.sightings),verified=t.steamVerification==='VERIFIED';
 // S16-C: both traders' browsers saw the same offer accepted → the trade was closed as completed (still unverified).
 const both=t.acceptedBoth??(new Set(t.sightings.filter(s=>s.state==='ACCEPTED').map(s=>s.observerId)).size>=2);
 const open=t.status==='SENT'||t.status==='COUNTERED';
 const agreed=!open&&!CLOSED_EARLY.has(t.status);
 const onSteam=!!t.steamOfferId||!!sight||['PENDING_ON_STEAM','TRADE_PROTECTION','FINAL','MISMATCH','REVERSED'].includes(t.status);
 const steps:Step[]=[];
 // 1. Offer
 const sentEv=ev('OFFER_SENT');
 if(CLOSED_EARLY.has(t.status))steps.push({id:'offer',label:'Offer',state:'failed',detail:t.status==='DECLINED'?'Declined in SkinTandem':t.status==='WITHDRAWN'?'Withdrawn in SkinTandem':t.status==='EXPIRED'?'Expired':'Closed: an item went to another agreement'});
 else steps.push({id:'offer',label:'Offer',state:open?'current':'done',detail:open?(t.proposerId===actor?`Waiting for ${name(other)} to accept, counter or decline`:'Your turn: accept, counter or decline'):`Sent by ${you(sender)}${at(sentEv?.created_at)}`});
 // 2. Agreed
 steps.push({id:'agreed',label:'Agreed',state:agreed?'done':'todo',detail:agreed?`Both accepted the same items${at(ev('AGREEMENT_REACHED')?.created_at)}`:'Both players accept the same revision'});
 // 3. Sent on Steam
 const reported=ev('STEAM_OFFER_REPORTED');
 let sent:Step;
 if(!agreed)sent={id:'sent',label:'Sent on Steam',state:'todo',detail:`${sender===actor?'You send':name(sender)+' sends'} the offer on Steam`};
 else if(onSteam)sent={id:'sent',label:'Sent on Steam',state:'done',detail:t.steamOfferId?`Offer ${t.steamOfferId} · reported by ${you(reported?.actor_id??sender)}${at(reported?.created_at)}`:sight?`Seen on Steam by ${sight.observerId===actor?'your':name(sight.observerId)+"'s"} browser`:'Sent on Steam'};
 else if(t.status==='CLOSED_UNVERIFIED')sent={id:'sent',label:'Sent on Steam',state:'todo',detail:'Not reported'};
 else sent={id:'sent',label:'Sent on Steam',state:'current',detail:sender===actor?'Your turn: send the offer on Steam':`Waiting for ${name(sender)} to send it on Steam`};
 steps.push(sent);
 // 4. Steam result
 let result:Step;
 if(verified&&['TRADE_PROTECTION','FINAL'].includes(t.status))result={id:'result',label:'Accepted on Steam',state:'done',detail:'Verified by an authorized source'};
 else if(t.status==='REVERSED')result={id:'result',label:'Steam result',state:'failed',detail:'Reversed on Steam'};
 else if(t.status==='MISMATCH')result={id:'result',label:'Steam result',state:'failed',detail:'The Steam offer does not match the agreed items'};
 else if(both)result={id:'result',label:'Accepted on Steam',state:'done',detail:"Seen by both traders' browsers · not verified by Steam"};
 else if(sight&&sight.state==='ACCEPTED')result={id:'result',label:'Accepted on Steam',state:'done',detail:'Seen by '+(sight.observerId===actor?'your':name(sight.observerId)+"'s")+' browser'+at(sight.seenAt)+' · not verified'};
 else if(sight&&FAILED.has(sight.state))result={id:'result',label:sight.state==='COUNTERED'?'Countered on Steam':sight.state==='DECLINED'?'Declined on Steam':sight.state==='CANCELED'?'Canceled on Steam':'Not completed',state:'failed',detail:seenText(sight,name,actor)};
 else if(sight&&sight.state==='NEEDS_CONFIRMATION')result={id:'result',label:'Steam result',state:'current',detail:`Waiting for ${you(sender)} to confirm in the Steam app`+at(sight.seenAt)};
 else if(sight)result={id:'result',label:'Steam result',state:'current',detail:sight.state==='IN_ESCROW'?'On hold by Steam'+at(sight.seenAt):`Waiting for ${you(receiver)} to accept on Steam`};
 else if(onSteam&&t.status!=='CLOSED_UNVERIFIED')result={id:'result',label:'Steam result',state:'current',detail:`Waiting for ${you(receiver)} to accept on Steam. SkinTandem only learns the result through the optional Helper extension.`};
 else result={id:'result',label:'Steam result',state:'todo',detail:`${receiver===actor?'You accept':name(receiver)+' accepts'} it on Steam`};
 steps.push(result);
 // 5. Done
 let done:Step;
 if(t.status==='FINAL')done={id:'done',label:'Completed',state:'done',detail:'Exchange finalized'};
 else if(t.status==='TRADE_PROTECTION')done={id:'done',label:'Completed',state:'current',detail:'Steam trade protection'+(t.protectedUntil?' until '+when(t.protectedUntil):'')};
 else if(t.status==='CLOSED_UNVERIFIED'&&both)done={id:'done',label:'Completed',state:'done',detail:'Confirmed by both traders · not verified by Steam'};
 else if(t.status==='CLOSED_UNVERIFIED')done={id:'done',label:'Closed',state:'done',detail:'Closed in SkinTandem without Steam evidence'};
 else done={id:'done',label:'Completed',state:'todo',detail:'After Steam trade protection ends'};
 steps.push(done);
 const cur=steps.find(s=>s.state==='current'),bad=steps.find(s=>s.state==='failed');
 const resultDone=steps[3]!.state==='done'&&steps[4]!.state==='todo'&&!both;
 const next=t.closureRequested?'Closure requested in SkinTandem':bad?(bad.id==='offer'?bad.detail:bad.label+(/seen by/.test(bad.detail)?' · '+bad.detail.split(' · ')[1]:'')):resultDone?steps[3]!.label+' · '+steps[3]!.detail:cur?cur.detail.replace(/\. SkinTandem only learns.*$/,''):steps.at(-1)!.state==='done'?steps.at(-1)!.detail:'';
 return {steps,next};
}
