// S25-A: what canceling costs, when a wanted item has a condition, and the extension prompt memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {TradeDetail} from '../app/api-types';
import {cancelCost,handedPhase,CANCEL_GRACE_MINUTES,CLAIM_CHECK_MINUTES,SEND_WITHIN_HOURS} from '../app/handed-phase';
import {hasCondition} from '../app/request-target';
const at='2026-12-24T10:00:00.000Z',min=60_000,trade=(x:Partial<TradeDetail>={})=>({status:'AGREED',initiatorId:'alice',recipientId:'bob',revision:{number:1},steamObservations:[],events:[{id:'e',kind:'AGREEMENT_REACHED',actor_id:'bob',status:'AGREED',created_at:at,payload:{}}],...x}) as unknown as TradeDetail;
const cost=(who:string,minutes:number,x:Partial<TradeDetail>={})=>cancelCost(trade(x),who,Date.parse(at)+minutes*min);
test('free at first; then it costs; after a day only the sender who never sent it pays',()=>{
 assert.deepEqual([cost('alice',5),cost('bob',5)],['grace','grace']);
 assert.deepEqual([cost('alice',60),cost('bob',60)],['penalty','penalty']);
 assert.deepEqual([cost('alice',25*60),cost('bob',25*60)],['penalty','not-sent']);
 const seen=(state:string)=>({steamObservations:[{observerId:'alice',offerId:'1',state,seenAt:at}]}) as unknown as Partial<TradeDetail>;
 assert.deepEqual([cost('alice',60,seen('DECLINED')),cost('alice',60,seen('CANCELED'))],['failed','penalty']);
});
test('the web and the API use the same limits',()=>{
 const api=readFileSync(new URL('../../api/src/service.ts',import.meta.url),'utf8');
 assert.match(api,new RegExp(`CANCEL_GRACE_MINUTES=${CANCEL_GRACE_MINUTES},SEND_WITHIN_HOURS=${SEND_WITHIN_HOURS},CLAIM_CHECK_MINUTES=${CLAIM_CHECK_MINUTES}`));
 assert.match(readFileSync(new URL('../../api/src/moderation.ts',import.meta.url),'utf8'),/PENALTY_DAYS = \[0, 2, 7, 30\]/);
});
test('a canceled trade has its own ending',()=>{
 assert.equal(handedPhase(trade({status:'CLOSED_UNVERIFIED',events:[{id:'x',kind:'AGREEMENT_CANCELED',actor_id:'bob',status:'CLOSED_UNVERIFIED',created_at:at}]} as unknown as Partial<TradeDetail>),'alice'),'canceled');
});
test('condition only for a specific painted weapon, knife or gloves',()=>{
 for(const [t,c] of [['AK-47 | Redline','rifle'],['★ M9 Bayonet | Doppler','knife'],['★ Sport Gloves | Vice','glove']] as const)assert.equal(hasCondition(t,c),true,t);
 for(const [t,c] of [['★ M9 Bayonet','knife'],['Sticker | Crown (Foil)','sticker'],['Operation Breakout Weapon Case','container'],['Special Agent Ava | FBI','agent']] as const)assert.equal(hasCondition(t,c),false,t);
});
