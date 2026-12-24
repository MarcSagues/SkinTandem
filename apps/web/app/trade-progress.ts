// S16-B (Marc, 2026-12-21): "the web must say where each trade stands — sent by the user or not, accepted…".
// One model for the trade room's progress bar and the Trades list line. Steam results come only from participant
// sightings relayed by the optional extension (never verified) or from an authorized source (verified).
import {tr,intl} from './i18n';
import type {TradeStatus} from './api-types';

export type SteamSighting={observerId:string;offerId:string;state:string;seenAt:string};
export type StepState='done'|'current'|'todo'|'failed';
export type Step={id:'offer'|'agreed'|'sent'|'result'|'done';label:string;state:StepState;detail:string;/** The list has room for less. */short?:string};
export type ProgressInput={status:TradeStatus;initiatorId:string;/** S26-I: who took the job of sending it on Steam; null while either can. */senderId?:string|null;recipientId:string;proposerId:string;steamOfferId?:string|null;steamVerification?:string|null;protectedUntil?:string|null;closureRequested?:boolean;acceptedBoth?:boolean;/** S16-D: who says the exchange is done (button, or their browser saw it accepted). */saidDone?:string[];sightings:SteamSighting[];events?:{kind:string;actor_id:string|null;created_at:string}[]};

const SEEN:Record<string,string>={ACTIVE:tr('waiting for a reply'),NEEDS_CONFIRMATION:tr('waiting for mobile confirmation'),ACCEPTED:tr('accepted'),DECLINED:tr('declined'),CANCELED:tr('canceled'),COUNTERED:tr('countered'),IN_ESCROW:tr('on hold by Steam'),EXPIRED:tr('expired'),INVALID:tr('no longer valid (items changed)')};
const FAILED=new Set(['DECLINED','CANCELED','EXPIRED','INVALID','COUNTERED']);
const CLOSED_EARLY=new Set<TradeStatus>(['DECLINED','WITHDRAWN','EXPIRED','SUPERSEDED']);
const when=(iso?:string|null)=>{if(!iso)return '';const d=new Date(iso);return isNaN(+d)?'':d.toLocaleString(intl,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})};
const at=(iso?:string|null)=>{const w=when(iso);return w?' · '+w:''};

/** Latest sighting, preferring the newest; null when nobody's browser has seen the offer. */
export function latestSighting(s:SteamSighting[]):SteamSighting|null{return [...s].sort((a,b)=>Date.parse(b.seenAt)-Date.parse(a.seenAt))[0]??null}
/** "your browser" or "Ana's browser". */
const browserOf=(s:SteamSighting,name:(id:string)=>string,actor:string)=>s.observerId===actor?tr('your browser'):tr("{0}'s browser",name(s.observerId));
export const seenText=(s:SteamSighting,name:(id:string)=>string,actor:string)=>tr('{0} on Steam · seen by {1}{2} · not verified',SEEN[s.state]??s.state.toLowerCase(),browserOf(s,name,actor),at(s.seenAt));

export function tradeProgress(t:ProgressInput,actor:string,name:(id:string)=>string):{steps:Step[];next:string}{
 const you=(id:string)=>id===actor?tr('you'):name(id);
 const sender=t.senderId??t.initiatorId,receiver=sender===t.initiatorId?t.recipientId:t.initiatorId,other=actor===sender?receiver:sender;
 const ev=(k:string)=>t.events?.filter(e=>e.kind===k).at(-1);
 const sight=latestSighting(t.sightings),verified=t.steamVerification==='VERIFIED';
 // S16-C: both traders' browsers saw the same offer accepted → the trade was closed as completed (still unverified).
 const seenBy=new Set(t.sightings.filter(s=>s.state==='ACCEPTED').map(s=>s.observerId));
 // S16-D: also completed when one trader said so and the skins left both public inventories.
 const both=t.acceptedBoth??(seenBy.size>=2||!!t.events?.some(e=>e.kind==='STEAM_ACCEPTED_BY_BOTH'||e.kind==='EXCHANGE_COMPLETED'));
 const said=new Set([...(t.saidDone??[]),...seenBy]),waiting=['AGREED','PENDING_ON_STEAM'].includes(t.status)&&!both&&!verified&&said.size>0;
 const open=t.status==='SENT'||t.status==='COUNTERED';
 const agreed=!open&&!CLOSED_EARLY.has(t.status);
 const onSteam=!!t.steamOfferId||!!sight||['PENDING_ON_STEAM','TRADE_PROTECTION','FINAL','MISMATCH','REVERSED'].includes(t.status);
 const steps:Step[]=[];
 // 1. Offer
 const sentEv=ev('OFFER_SENT');
 if(CLOSED_EARLY.has(t.status))steps.push({id:'offer',label:tr('Offer'),state:'failed',detail:t.status==='DECLINED'?tr('Declined in SkinTandem'):t.status==='WITHDRAWN'?tr('Withdrawn in SkinTandem'):t.status==='EXPIRED'?tr('Expired'):tr('Closed: an item went to another agreement')});
 else steps.push({id:'offer',label:tr('Offer'),state:open?'current':'done',detail:open?(t.proposerId===actor?tr('Waiting for {0} to accept, counter or decline',name(other)):tr('Your turn: accept, counter or decline')):tr('Sent by {0}{1}',you(t.initiatorId),at(sentEv?.created_at))});
 // 2. Agreed
 steps.push({id:'agreed',label:tr('Agreed'),state:agreed?'done':'todo',detail:agreed?tr('Both accepted the same items{0}',at(ev('AGREEMENT_REACHED')?.created_at)):tr('Both players accept the same revision')});
 // 3. Sent on Steam
 const reported=ev('STEAM_OFFER_REPORTED');
 let sent:Step;
 if(!agreed)sent={id:'sent',label:tr('Sent on Steam'),state:'todo',detail:tr('Either of you sends it on Steam')};
 else if(both||waiting&&!onSteam)sent={id:'sent',label:tr('Sent on Steam'),state:'done',detail:t.steamOfferId?tr('Offer {0} · reported by {1}{2}',t.steamOfferId,you(reported?.actor_id??sender),at(reported?.created_at)):tr('Sent on Steam')};
 else if(onSteam)sent={id:'sent',label:tr('Sent on Steam'),state:'done',detail:t.steamOfferId?tr('Offer {0} · reported by {1}{2}',t.steamOfferId,you(reported?.actor_id??sender),at(reported?.created_at)):sight?tr('Seen on Steam by {0}',browserOf(sight,name,actor)):tr('Sent on Steam')};
 else if(t.status==='CLOSED_UNVERIFIED')sent={id:'sent',label:tr('Sent on Steam'),state:'todo',detail:tr('Not reported')};
 else sent={id:'sent',label:tr('Sent on Steam'),state:'current',detail:sender===actor?tr('Your turn: send the offer on Steam'):t.senderId?tr('Waiting for {0} to send it on Steam',name(sender)):tr('Either of you sends it on Steam')};
 steps.push(sent);
 // 4. Steam result
 let result:Step;
 if(verified&&['TRADE_PROTECTION','FINAL'].includes(t.status))result={id:'result',label:tr('Accepted on Steam'),state:'done',detail:tr('Verified by an authorized source')};
 else if(t.status==='REVERSED')result={id:'result',label:tr('Steam result'),state:'failed',detail:tr('Reversed on Steam')};
 else if(t.status==='MISMATCH')result={id:'result',label:tr('Steam result'),state:'failed',detail:tr('The Steam offer does not match the agreed items')};
 else if(both&&seenBy.size>=2)result={id:'result',label:tr('Accepted on Steam'),state:'done',detail:tr('Seen by both traders\' browsers · not verified by Steam')};
 else if(sight&&sight.state==='ACCEPTED')result={id:'result',label:tr('Accepted on Steam'),state:'done',detail:tr('Seen by {0}{1} · not verified',browserOf(sight,name,actor),at(sight.seenAt))};
 else if(both||waiting)result={id:'result',label:tr('Accepted on Steam'),state:'done',detail:both?tr('Not verified by Steam'):tr('{0} says the exchange is done',[...said].map(you).join(', '))};
 else if(sight&&FAILED.has(sight.state))result={id:'result',label:sight.state==='COUNTERED'?tr('Countered on Steam'):sight.state==='DECLINED'?tr('Declined on Steam'):sight.state==='CANCELED'?tr('Canceled on Steam'):tr('Not completed'),state:'failed',detail:seenText(sight,name,actor)};
 else if(sight&&sight.state==='NEEDS_CONFIRMATION')result={id:'result',label:tr('Steam result'),state:'current',detail:tr('Waiting for {0} to confirm in the Steam app',you(sender))+at(sight.seenAt)};
 else if(sight)result={id:'result',label:tr('Steam result'),state:'current',detail:sight.state==='IN_ESCROW'?tr('On hold by Steam')+at(sight.seenAt):tr('Waiting for {0} to accept on Steam',you(receiver))};
 else if(onSteam&&t.status!=='CLOSED_UNVERIFIED')result={id:'result',label:tr('Steam result'),state:'current',detail:tr('Waiting for {0} to accept on Steam. SkinTandem only learns the result through the optional Helper extension.',you(receiver)),short:tr('Waiting for {0} to accept on Steam',you(receiver))};
 else result={id:'result',label:tr('Steam result'),state:'todo',detail:tr('{0} it on Steam',receiver===actor?tr('You accept'):name(receiver)+tr(' accepts'))};
 steps.push(result);
 // 5. Done
 let done:Step;
 if(t.status==='FINAL')done={id:'done',label:tr('Finished'),state:'done',detail:tr('Exchange finalized')};
 else if(t.status==='TRADE_PROTECTION')done={id:'done',label:tr('Finished'),state:'current',detail:tr('Steam trade protection')+(t.protectedUntil?tr(' until ')+when(t.protectedUntil):'')};
 else if(t.status==='CLOSED_UNVERIFIED'&&both)done={id:'done',label:tr('Finished'),state:'done',detail:tr('Exchange completed · not verified by Steam')};
 else if(t.status==='CLOSED_UNVERIFIED')done={id:'done',label:tr('Closed'),state:'done',detail:tr('Closed in SkinTandem without Steam evidence')};
 else if(waiting)done={id:'done',label:tr('Finished'),state:'current',detail:said.has(actor)?tr('Checking both Steam inventories. It finishes by itself in a few minutes.'):tr('{0} says it is done. Do you have your skins?',name(other)),short:said.has(actor)?tr('Accepted · checking both inventories'):tr('Do you have your skins? Confirm it')};
 else done={id:'done',label:tr('Finished'),state:'todo',detail:tr('After Steam trade protection ends')};
 steps.push(done);
 const cur=steps.find(s=>s.state==='current'),bad=steps.find(s=>s.state==='failed');
 const resultDone=steps[3]!.state==='done'&&steps[4]!.state==='todo'&&!both;
 const next=t.closureRequested?tr('Closure requested in SkinTandem'):bad?(bad.id==='offer'?bad.detail:bad.label+(sight&&FAILED.has(sight.state)&&!verified&&t.status!=='REVERSED'&&t.status!=='MISMATCH'?' · '+bad.detail.split(' · ')[1]:'')):resultDone?steps[3]!.label+' · '+steps[3]!.detail:cur?(cur.short??cur.detail):steps.at(-1)!.state==='done'?steps.at(-1)!.detail:'';
 return {steps,next};
}
