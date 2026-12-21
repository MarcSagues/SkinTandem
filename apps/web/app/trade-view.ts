import {tr,trServer} from './i18n';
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
 if(mine===null||theirs===null)return {delta:null,percentage:null,label:tr('Estimate unavailable'),tone:'muted'};
 const delta=theirs-mine,percentage=mine?delta*100/mine:null;
 return {delta,percentage,label:!mine||!theirs?'—':delta>0?tr('In your favor +')+money(delta):delta<0?tr('In their favor ')+money(-delta):tr('Even trade'),tone:!mine||!theirs?'muted':delta>0?'green':delta<0?'unfavorable':'muted'};
}
export function revisionDiff(history:HistoryItem[],revision:number,actor:string) {
 const prev=history.filter(x=>x.revision===revision-1),curr=history.filter(x=>x.revision===revision);
 const key=(x:HistoryItem)=>x.side+':'+x.asset_id;
 const a=new Set(prev.map(key)),b=new Set(curr.map(key));
 const delta=(rows:HistoryItem[])=>rows.reduce((n,x)=>n+(x.snapshot_owner_id===actor?-1:1)*x.snapshot_price_minor,0);
 return {added:curr.filter(x=>!a.has(key(x))),removed:prev.filter(x=>!b.has(key(x))),balanceChange:[...curr,...prev].some(x=>x.snapshot_price_minor<=0)?null:delta(curr)-delta(prev)};
}
/** Secondary banner copy for a persisted trade. Never implies Steam facts without verified evidence. */
export function statusNotice(t:Pick<TradeDetail,'status'|'steamVerification'|'closureRequest'>&{steamOutcome?:string|null},canAccept:boolean):string{
 if(t.closureRequest)return tr('Closure requested in SkinTandem. Check Steam before confirming; the agreement is still reserved.');
 switch(t.status){
  case 'SENT':case 'COUNTERED':return canAccept?tr('Review the exact items before accepting.'):tr('Only the other participant can accept the current revision.');
  case 'AGREED':return tr('Create the offer manually in Steam using the checklist below. Reopening requires both players to accept again.');
  case 'PENDING_ON_STEAM':return t.steamVerification==='VERIFIED'?tr('The Steam offer was observed by an authorized source. Confirm it in Steam.'):tr('Offer reference reported. Its Steam status is unverified.');
  case 'TRADE_PROTECTION':return tr('Steam trade protection is in effect. The trade is not final yet.');
  case 'FINAL':return tr('Exchange finalized.');
  case 'MISMATCH':return tr('The Steam offer does not match the agreed items. Review required.');
  case 'REVERSED':return tr('A trade reversal was observed. This alone does not show who initiated it.');
  case 'SUPERSEDED':return tr('An item was committed to another agreement. No reputation penalty.');
  case 'CLOSED_UNVERIFIED':return tr('Closed in SkinTandem without Steam evidence. This is not a Steam decline and is not counted as a Steam result.');
  // S17-A: only an authorized Steam observation is presented as a Steam result.
  case 'DECLINED':return t.steamOutcome==='DECLINED'?tr('Declined on Steam (observed by an authorized source). This negotiation is closed.'):tr('Declined in SkinTandem; Steam was not involved. This negotiation is closed. Start a new offer to trade again.');
  case 'WITHDRAWN':return t.steamOutcome==='CANCELED'?tr('Canceled on Steam (observed by an authorized source). This negotiation is closed.'):tr('Withdrawn in SkinTandem. This negotiation is closed. Start a new offer to trade again.');
  default:return tr('This negotiation is closed. Start a new offer to trade again.');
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

/** S17-A: what a player reads when an action loses a race or no longer applies. Nothing was changed. */
export function friendlyError(code:string|undefined,message:string|undefined):string{
 switch(code){
  case 'VERSION_CONFLICT':return tr('This offer changed while you were acting: the other player accepted, countered or withdrew it first. Your action was not applied. Refresh to see the latest version.');
  case 'INVALID_TRADE_STATUS':return tr('This offer is no longer open (it was accepted, closed or one of its items was committed to another agreement). Nothing was changed. Refresh to see what happened.');
  case 'ASSET_GONE':return trServer(message||'A skin in this offer is no longer in its owner\'s Steam inventory.')+tr(' It may have been sold or traded elsewhere; it has been removed from the Market. Nothing was sent.');
  case 'ASSET_RESERVED':return tr('One of these items was just committed to another agreement. Nothing was changed; review the items and send a new offer.');
  default:return trServer(message||'Request failed');
 }
}
type CopyItem={id:string;title:string;float?:number|string|null;paint_seed?:number|null;phase?:string|null};
/** S17-A: Steam does not pre-fill the offer. When the sender owns several copies of an agreed skin, say which one. */
export function copyHint(item:CopyItem,inventory:readonly CopyItem[]):string|null{
 const copies=inventory.filter(x=>x.title===item.title&&x.id!==item.id).length;
 if(!copies)return null;
 const n=item.float==null?NaN:Number(item.float);
 const marks=[Number.isFinite(n)?tr('float ')+n.toFixed(8):null,item.paint_seed!=null?tr('pattern #')+item.paint_seed:null,item.phase??null].filter(Boolean);
 return tr('You own {0} copies: send the one with {1}.',copies+1,marks.length?marks.join(', '):tr('the same details shown here'));
}

/** S14-C: what the Offer button says after checking the seller's Steam inventory. Null: open the offer. */
export function precheckMessage(r:{verified:boolean;missingRequested:string[];missingOffered:string[]},owner:string):string|null{
 if(r.missingRequested.length)return tr('This skin is no longer in {0}\'s Steam inventory (sold or traded elsewhere). It has been removed from the Market.',owner);
 if(r.missingOffered.length)return tr('One of your skins is no longer in your Steam inventory. Sync your inventory and try again.');
 return null;
}
