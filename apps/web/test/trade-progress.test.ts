// S16-B: where a trade stands, from both sides.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tradeProgress,type ProgressInput} from '../app/trade-progress';
const name=(id:string)=>id==='alice'?'Alice':id==='bob'?'Bob':id;
const base:ProgressInput={status:'SENT',initiatorId:'alice',recipientId:'bob',proposerId:'alice',sightings:[]};
const states=(t:ProgressInput,a:string)=>tradeProgress(t,a,name).steps.map(s=>s.state);

test('negotiation: whose turn it is', () => {
 assert.equal(tradeProgress(base,'alice',name).next,'Waiting for Bob to accept, counter or decline');
 assert.equal(tradeProgress(base,'bob',name).next,'Your turn: accept, counter or decline');
 assert.deepEqual(states(base,'bob'),['current','todo','todo','todo','todo']);
 assert.equal(tradeProgress({...base,status:'DECLINED'},'bob',name).steps[0]!.state,'failed');
});

test('agreed: either of the two sends it on Steam, until one takes it', () => {
 const t={...base,status:'AGREED' as const};
 assert.equal(tradeProgress(t,'alice',name).next,'Your turn: send the offer on Steam');
 assert.equal(tradeProgress(t,'bob',name).next,'Either of you sends it on Steam');
 assert.equal(tradeProgress({...t,senderId:'alice'},'bob',name).next,'Waiting for Alice to send it on Steam');
 assert.equal(tradeProgress({...t,senderId:'bob'},'bob',name).next,'Your turn: send the offer on Steam');
 assert.deepEqual(states(t,'bob'),['done','done','current','todo','todo']);
});

test('on Steam: waiting, then what a browser saw (never verified)', () => {
 const t={...base,status:'PENDING_ON_STEAM' as const,steamOfferId:'5550001',steamVerification:'REPORTED'};
 assert.equal(tradeProgress(t,'alice',name).next,'Waiting for Bob to accept on Steam');
 assert.equal(tradeProgress(t,'bob',name).next,'Waiting for you to accept on Steam');
 const accepted={...t,sightings:[{observerId:'bob',offerId:'5550001',state:'ACCEPTED',seenAt:'2026-12-21T10:00:00Z'}]};
 const p=tradeProgress(accepted,'alice',name);
 assert.deepEqual(p.steps.map(s=>s.state),['done','done','done','done','current']);
 assert.match(p.steps[3]!.detail,/Seen by Bob's browser.*not verified/);
 assert.equal(p.next,'Do you have your skins? Confirm it');
 assert.equal(tradeProgress(accepted,'bob',name).next,'Accepted · checking both inventories');
 const declined={...t,sightings:[{observerId:'alice',offerId:'5550001',state:'DECLINED',seenAt:'2026-12-21T10:00:00Z'}]};
 assert.equal(tradeProgress(declined,'alice',name).steps[3]!.state,'failed');
 assert.match(tradeProgress(declined,'alice',name).next,/^Declined on Steam · seen by your browser$/);
 // The recipient's browser can see the incoming offer before anyone reports it.
 const early={...base,status:'AGREED' as const,sightings:[{observerId:'bob',offerId:'5550001',state:'ACTIVE',seenAt:'2026-12-21T10:00:00Z'}]};
 assert.deepEqual(states(early,'bob'),['done','done','done','current','todo']);
});

test('verified and closed endings', () => {
 assert.deepEqual(states({...base,status:'FINAL',steamVerification:'VERIFIED'},'alice'),['done','done','done','done','done']);
 assert.deepEqual(states({...base,status:'CLOSED_UNVERIFIED',steamOfferId:null},'alice'),['done','done','todo','todo','done']);
});

test('S16-C: both browsers saw it accepted → completed (not verified by Steam)', () => {
 const t={...base,status:'CLOSED_UNVERIFIED' as const,steamOfferId:'5550001',sightings:[{observerId:'alice',offerId:'5550001',state:'ACCEPTED',seenAt:'2026-12-21T10:00:00Z'},{observerId:'bob',offerId:'5550001',state:'ACCEPTED',seenAt:'2026-12-21T10:05:00Z'}]};
 const p=tradeProgress(t,'alice',name);
 assert.deepEqual(p.steps.map(s=>s.state),['done','done','done','done','done']);
 assert.equal(p.steps[4]!.label,'Finished');
 assert.equal(p.next,'Exchange completed · not verified by Steam');
 assert.equal(tradeProgress({...t,sightings:[t.sightings[0]!]},'alice',name).steps[4]!.label,'Closed','one browser alone never completes it');
});

test('S16-D: one trader pressed "I have my skins", then the inventories confirmed it', () => {
 const t={...base,status:'AGREED' as const,saidDone:['alice']};
 assert.deepEqual(states(t,'bob'),['done','done','done','done','current']);
 assert.equal(tradeProgress(t,'bob',name).steps[4]!.detail,'Alice says it is done. Do you have your skins?');
 const done={...base,status:'CLOSED_UNVERIFIED' as const,events:[{kind:'EXCHANGE_COMPLETED',actor_id:null,created_at:'2026-12-23T10:00:00Z'}]};
 assert.deepEqual(states(done,'bob'),['done','done','done','done','done']);
 assert.equal(tradeProgress(done,'bob',name).steps[4]!.label,'Finished');
});
