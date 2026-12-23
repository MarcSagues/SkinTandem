// S06-O: after the agreement, the room asks for one thing. Opening the trade window is offered only while there is something to send.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {TradeDetail} from '../app/api-types';
import {handedPhase} from '../app/handed-phase';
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
