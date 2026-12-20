import type { HistoryItem, TradeDetail } from './api-types';
import { money } from './api-types';
export const hasEstimate=(item:{price_minor:number;price_known?:boolean})=>item.price_known!==false&&item.price_minor>0;
/** Put unknown estimates after known quotes, even when sorting low to high. */
export function compareEstimate(a:{price_minor:number;price_known?:boolean},b:{price_minor:number;price_known?:boolean},descending=false){
 const knownA=hasEstimate(a),knownB=hasEstimate(b);
 return knownA!==knownB?(knownA?-1:1):knownA?(descending?b.price_minor-a.price_minor:a.price_minor-b.price_minor):0;
}
export const sum=(items:ReadonlyArray<{price_minor:number;price_known?:boolean}>)=>items.every(hasEstimate)?items.reduce((n,x)=>n+x.price_minor,0):null;
export const estimateText=(value:number|null)=>value===null?'—':money(value);
export function viewerSides(initiatorId:string,actor:string,offered:string[],requested:string[]) {
 return initiatorId===actor?{mine:offered,theirs:requested}:{mine:requested,theirs:offered};
}
export function toInitiatorSides(initiatorId:string,actor:string,mine:string[],theirs:string[]) {
 return initiatorId===actor?{offeredAssetIds:mine,requestedAssetIds:theirs}:{offeredAssetIds:theirs,requestedAssetIds:mine};
}
export function balance(mine:number|null,theirs:number|null) {
 if(mine===null||theirs===null)return {delta:null,percentage:null,label:'Estimate unavailable',tone:'muted'};
 const delta=theirs-mine,percentage=mine?delta*100/mine:null;
 return {delta,percentage,label:!mine||!theirs?'—':delta>0?'In your favor +'+money(delta):delta<0?'In their favor '+money(-delta):'Even trade',tone:!mine||!theirs?'muted':delta>0?'green':delta<0?'unfavorable':'muted'};
}
export function revisionDiff(history:HistoryItem[],revision:number,actor:string) {
 const prev=history.filter(x=>x.revision===revision-1),curr=history.filter(x=>x.revision===revision);
 const key=(x:HistoryItem)=>x.side+':'+x.asset_id;
 const a=new Set(prev.map(key)),b=new Set(curr.map(key));
 const delta=(rows:HistoryItem[])=>rows.reduce((n,x)=>n+(x.snapshot_owner_id===actor?-1:1)*x.snapshot_price_minor,0);
 return {added:curr.filter(x=>!a.has(key(x))),removed:prev.filter(x=>!b.has(key(x))),balanceChange:[...curr,...prev].some(x=>x.snapshot_price_minor<=0)?null:delta(curr)-delta(prev)};
}
/** Secondary banner copy for a persisted trade. Never implies Steam facts without verified evidence. */
export function statusNotice(t:Pick<TradeDetail,'status'|'steamVerification'|'closureRequest'>,canAccept:boolean):string{
 if(t.closureRequest)return 'Closure requested in SkinTandem. Check Steam before confirming; the agreement is still reserved.';
 switch(t.status){
  case 'SENT':case 'COUNTERED':return canAccept?'Review the exact items before accepting.':'Only the other participant can accept the current revision.';
  case 'AGREED':return 'Create the offer manually in Steam using the checklist below. Reopening requires both players to accept again.';
  case 'PENDING_ON_STEAM':return t.steamVerification==='VERIFIED'?'The Steam offer was observed by an authorized source. Confirm it in Steam.':'Offer reference reported. Its Steam status is unverified.';
  case 'TRADE_PROTECTION':return 'Steam trade protection is in effect. The trade is not final yet.';
  case 'FINAL':return 'Exchange finalized.';
  case 'MISMATCH':return 'The Steam offer does not match the agreed items. Review required.';
  case 'REVERSED':return 'A trade reversal was observed. This alone does not show who initiated it.';
  case 'SUPERSEDED':return 'An item was committed to another agreement. No reputation penalty.';
  case 'CLOSED_UNVERIFIED':return 'Closed without Steam evidence. Not counted as a Steam result.';
  default:return 'This negotiation is closed. Start a new offer to trade again.';
 }
}
export function tradeActions(t:TradeDetail,actor:string){
 const open=t.status==='SENT'||t.status==='COUNTERED';
 const waiting=open&&t.revision.proposerId===actor;
 const participant=t.initiatorId===actor||t.recipientId===actor;
 const canClose=participant&&['AGREED','PENDING_ON_STEAM'].includes(t.status)&&t.steamVerification!=='VERIFIED';
 return {waiting,accept:open&&!waiting,counter:open&&!waiting,decline:open&&!waiting,edit:waiting,withdraw:waiting,reopen:t.status==='AGREED'&&!t.closureRequest,report:t.status==='AGREED'&&t.initiatorId===actor&&!t.closureRequest,
  canRequestClosure:canClose&&!t.closureRequest,canWithdrawClosure:canClose&&t.closureRequest?.requestedBy===actor,canConfirmClosure:canClose&&!!t.closureRequest&&!!t.closureCanFinishNow};

}
