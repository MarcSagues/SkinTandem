// S06-O: after the agreement, the room asks for one thing. Opening the trade window is offered only while there is something to send.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {TradeDetail} from '../app/api-types';
import {canReopen,cancelCost,claimWait,handedPhase,offerOnSteam} from '../app/handed-phase';
const base={status:'AGREED',initiatorId:'alice',recipientId:'bob',revision:{number:2,proposerId:'alice',offeredAssetIds:[],requestedAssetIds:[]},events:[],steamObservations:[]} as unknown as TradeDetail;
const both=(t:Partial<TradeDetail>)=>[handedPhase({...base,...t},'alice'),handedPhase({...base,...t},'bob')];
const seen=(state:string,observerId='alice')=>({steamObservations:[{observerId,offerId:'5550001',state,seenAt:'2026-12-23T10:00:00Z'}]});
test('one step at a time for each side',()=>{
 assert.deepEqual(both({}),['send','wait-send']);
 assert.deepEqual(both(seen('NEEDS_CONFIRMATION')),['mobile','your-turn']);
 assert.deepEqual(both(seen('ACTIVE')),['their-turn','your-turn']);
 assert.deepEqual(both({status:'PENDING_ON_STEAM',steamOfferId:'5550001'}),['their-turn','your-turn']);
 assert.deepEqual(both(seen('ACCEPTED')),['checking','confirm']);
 assert.deepEqual(both(seen('DECLINED')),['send','wait-send'],'a declined offer can be sent again');
 assert.deepEqual(both({closureRequest:{requestedBy:'alice',requestedAt:'',canFinishAt:''}}),['other','other']);
});
test('confirming counts only for the revision agreed now; completed is not "closed"',()=>{
 const ev=(kind:string,actor_id:string|null,revision=2)=>({id:'e',status:'AGREED',kind,actor_id,created_at:'',payload:{revision}}) as TradeDetail['events'][number];
 assert.deepEqual(both({events:[ev('EXCHANGE_CONFIRMED','bob')]}),['confirm','checking']);
 assert.deepEqual(both({events:[ev('EXCHANGE_CONFIRMED','bob',1)]}),['send','wait-send']);
 assert.deepEqual(both({status:'CLOSED_UNVERIFIED',events:[ev('EXCHANGE_COMPLETED',null)]}),['done','done']);
 assert.deepEqual(both({status:'CLOSED_UNVERIFIED'}),['other','other']);
});
test('the Steam window opens from one place only, in the send step',()=>{
 const src=readFileSync(new URL('../app/components/HandedPanel.tsx',import.meta.url),'utf8');
 assert.match(src,/phase==='send'\?send:/);assert.equal(src.match(/[?{]send[:}]/g)?.length,1);
});

test('S25-C: reopening, claims and typed offer numbers follow the same rules as the API',()=>{
 const t0=Date.parse('2026-12-24T10:00:00Z'),h=3_600_000,at=(n:number)=>new Date(t0+n*h).toISOString();
 const ev=(kind:string,actor_id:string|null,n:number)=>({id:kind,status:'AGREED',kind,actor_id,created_at:at(n),payload:{revision:2}}) as TradeDetail['events'][number];
 const agreed={...base,events:[ev('AGREEMENT_REACHED','bob',0)]} as TradeDetail,said=(who:string)=>({...agreed,events:[...agreed.events,ev('EXCHANGE_CONFIRMED',who,1)]}) as TradeDetail;
 assert.equal(canReopen(agreed,t0+.2*h),true);assert.equal(canReopen(agreed,t0+.3*h),false);
 assert.equal(claimWait(said('alice'),t0+1.5*h)?.toISOString(),at(2));assert.equal(claimWait(said('alice'),t0+2.1*h),null);assert.equal(claimWait(agreed,t0),null);
 assert.equal(cancelCost(said('alice'),'bob',t0+3*h),'claimed');assert.equal(cancelCost(said('bob'),'bob',t0+3*h),'penalty');assert.equal(cancelCost(said('bob'),'alice',t0+3*h),'penalty');
 const typed={...agreed,status:'PENDING_ON_STEAM',steamOfferId:'5550001'} as TradeDetail;
 assert.equal(offerOnSteam(typed,t0+2*h),true);assert.equal(offerOnSteam(typed,t0+25*h),false);assert.equal(offerOnSteam(agreed,t0),false);
});
