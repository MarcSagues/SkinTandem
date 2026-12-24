import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptTrade, applySteamObservation, closeUnverifiedTrade, createTrade, declineTrade, DomainError,
  expireOffer, linkSteamOffer, reviseTrade, withdrawTrade, requestUnverifiedClosure, withdrawUnverifiedClosure, confirmUnverifiedClosure,
} from '../src/index.ts';
import type { CreateTradeInput, SteamObservation, Trade } from '../src/index.ts';

const input: CreateTradeInput = {
  id: 'trade-1', initiatorId: 'player-a', recipientId: 'player-b',
  offeredAssetIds: ['asset-a1', 'asset-a2'], requestedAssetIds: ['asset-b1'],
};
const sent = () => createTrade(input);
const agreed = () => acceptTrade(sent(), 'player-b', 1);
const pending = () => linkSteamOffer(agreed(), 'player-a', 2, '18446744073709551615');
const observation = (outcome: SteamObservation['outcome'], patch: Partial<SteamObservation> = {}): SteamObservation => ({
  source: 'AUTHORIZED_SOURCE', observedAt: '2026-12-19T13:00:00Z', offerId: '18446744073709551615',
  initiatorId: 'player-a', recipientId: 'player-b', offeredAssetIds: ['asset-a2','asset-a1'],
  requestedAssetIds: ['asset-b1'], outcome, ...patch,
});
const protectedTrade = () => applySteamObservation(pending(), 3, observation('ACCEPTED', {completedAt: '2026-12-19T12:55:00Z'}));
function fails(code: string, fn: () => Trade) {
  assert.throws(fn, (error: unknown) => error instanceof DomainError && error.code === code);
}

test('new bilateral offer revision is version one and proposer is implicit approver', () => {
  const t = sent();
  assert.deepEqual(t, {
    id: 'trade-1', initiatorId: 'player-a', recipientId: 'player-b', version: 1,
    status: 'SENT', acceptedRevision: null, revision: {number: 1, proposerId: 'player-a', offeredAssetIds: ['asset-a1','asset-a2'], requestedAssetIds: ['asset-b1']},
  });
});

test('self trades, empty sides, duplicate and invalid asset ids are rejected', () => {
  fails('SELF_TRADE', () => createTrade({...input, recipientId: input.initiatorId}));
  fails('EMPTY_OFFER', () => createTrade({...input, offeredAssetIds: []}));
  fails('DUPLICATE_ASSET', () => createTrade({...input, offeredAssetIds: ['asset-a1','asset-a1']}));
  fails('DUPLICATE_ASSET', () => createTrade({...input, requestedAssetIds: ['asset-a1']}));
  fails('INVALID_ASSET_ID', () => createTrade({...input, requestedAssetIds: ['  ']}));
});

test('counter remains in original initiator perspective and copies both input sides', () => {
  const t = sent(), offered = ['asset-a1'], requested = ['asset-b1','asset-b2'];
  const counter = reviseTrade(t,'player-b',1,offered,requested);
  offered.push('new'); requested.push('new');
  assert.equal(counter.status,'COUNTERED');
  assert.equal(counter.revision.proposerId,'player-b');
  assert.deepEqual(counter.revision.offeredAssetIds,['asset-a1']);
  assert.deepEqual(counter.revision.requestedAssetIds,['asset-b1','asset-b2']);
  assert.equal(counter.revision.number,2);
  assert.equal(counter.version,2);
  assert.equal(t.revision.number,1);
  assert.deepEqual(t.revision.offeredAssetIds,['asset-a1','asset-a2']);
});

test('only the current proposal recipient can accept and previously agreed revisions cannot silently carry over', () => {
  const t = sent();
  fails('PROPOSER_CANNOT_ACCEPT', () => acceptTrade(t,'player-a',1));
  const counter = reviseTrade(t,'player-b',1,['asset-a1'],['asset-b1']);
  fails('VERSION_CONFLICT', () => acceptTrade(counter,'player-a',1));
  fails('PROPOSER_CANNOT_ACCEPT', () => acceptTrade(counter,'player-b',2));
  const agreement = acceptTrade(counter,'player-a',2);
  assert.equal(agreement.acceptedRevision,2);
  assert.equal(agreement.status,'AGREED');
  const reopened = reviseTrade(agreement,'player-b',3,['asset-a2'],['asset-b1']);
  assert.equal(reopened.acceptedRevision,null);
  assert.equal(reopened.revision.number,3);
  fails('INVALID_TRADE_STATUS', () => linkSteamOffer(reopened,'player-a',4,'123'));
  assert.equal(acceptTrade(reopened,'player-a',4).acceptedRevision,3);
});

test('all participant commands require membership and optimistic locking', () => {
  const t = sent();
  fails('NOT_PARTICIPANT', () => acceptTrade(t,'outsider',1));
  fails('NOT_PARTICIPANT', () => withdrawTrade(t,'outsider',1));
  fails('NOT_PARTICIPANT', () => declineTrade(t,'outsider',1));
  fails('NOT_PARTICIPANT', () => reviseTrade(t,'outsider',1,['a'],['b']));
  fails('NOT_PARTICIPANT', () => linkSteamOffer(agreed(),'outsider',2,'123'));
  fails('VERSION_CONFLICT', () => withdrawTrade(t,'player-a',0));
  fails('VERSION_CONFLICT', () => declineTrade(t,'player-b',NaN));
  fails('VERSION_CONFLICT', () => reviseTrade(t,'player-a',0,['a'],['b']));
});

test('decline and withdraw have distinct actor permissions and terminal states', () => {
  const t = sent();
  fails('PROPOSER_CANNOT_DECLINE', () => declineTrade(t,'player-a',1));
  fails('ONLY_PROPOSER_CAN_WITHDRAW', () => withdrawTrade(t,'player-b',1));
  const declined = declineTrade(t,'player-b',1);
  const withdrawn = withdrawTrade(t,'player-a',1);
  assert.equal(declined.status,'DECLINED');
  assert.equal(withdrawn.status,'WITHDRAWN');
  fails('INVALID_TRADE_STATUS', () => acceptTrade(declined,'player-b',2));
  fails('INVALID_TRADE_STATUS', () => reviseTrade(withdrawn,'player-a',2,['a'],['b']));
});

test('linking only reports a valid uint64 offer ID after agreement', () => {
  const t = agreed();
  assert.equal(linkSteamOffer(t,'player-b',2,'123').senderId,'player-b');
  fails('NOT_PARTICIPANT', () => linkSteamOffer(t,'player-c',2,'123'));
  fails('INVALID_STEAM_OFFER_ID', () => linkSteamOffer(t,'player-a',2,'18446744073709551616'));
  fails('INVALID_STEAM_OFFER_ID', () => linkSteamOffer(t,'player-a',2,'https://steam.invalid/123'));
  fails('INVALID_STEAM_OFFER_ID', () => linkSteamOffer(t,'player-a',2,'0'));
  const p = pending();
  assert.equal(p.status,'PENDING_ON_STEAM');
  assert.equal(p.steamVerification,'REPORTED');
  assert.equal(p.steamOfferId,'18446744073709551615');
  assert.equal(p.acceptedRevision,1);
  assert.equal(p.version,3);
  fails('INVALID_TRADE_STATUS', () => reviseTrade(p,'player-a',3,['a'],['b']));
  fails('INVALID_TRADE_STATUS', () => linkSteamOffer(p,'player-a',3,'123'));
});

test('reported and unavailable observations cannot claim Steam outcome; mismatched offer or parties are unrelated', () => {
  const t = pending();
  assert.equal(applySteamObservation(t,3,observation('DECLINED',{source:'USER_REPORTED'})),t);
  assert.equal(applySteamObservation(t,3,observation('DECLINED',{source:'UNAVAILABLE'})),t);
  assert.equal(applySteamObservation(t,3,observation('DECLINED',{offerId:'456'})),t);
  assert.equal(applySteamObservation(t,3,observation('DECLINED',{recipientId:'outsider'})),t);
  assert.equal(t.steamVerification,'REPORTED');
});

test('same offer and parties but different assets block without assigning decline', () => {
  const t = pending();
  const mismatch = applySteamObservation(t,3,observation('DECLINED',{offeredAssetIds:['asset-a1']}));
  assert.equal(mismatch.status,'MISMATCH');
  assert.equal(mismatch.steamVerification,'VERIFIED');
  assert.equal(mismatch.steamOutcome,undefined);
  assert.equal(applySteamObservation(mismatch,4,observation('DECLINED')),mismatch);
});

test('authorized exact offer distinguishes declined, canceled and expired', () => {
  const t = pending();
  for (const [outcome,status] of [['DECLINED','DECLINED'],['CANCELED','WITHDRAWN'],['EXPIRED','EXPIRED']] as const) {
    const result = applySteamObservation(t,3,observation(outcome));
    assert.equal(result.status,status);
    assert.equal(result.steamVerification,'VERIFIED');
    assert.equal(result.steamOutcome,outcome);
    assert.equal(result.version,4);
  }
});

test('verified pending updates are versioned and stale or duplicate observations are ignored', () => {
  const t = pending();
  const result = applySteamObservation(t,3,observation('PENDING'));
  assert.equal(result.steamVerification,'VERIFIED');
  assert.equal(result.version,4);
  assert.equal(applySteamObservation(result,4,observation('DECLINED')),result);
  assert.equal(applySteamObservation(result,4,observation('DECLINED',{observedAt:'2026-12-19T12:59:59Z'})),result);
  fails('VERSION_CONFLICT', () => applySteamObservation(result,3,observation('DECLINED')));
});

test('protection requires verified completion date and lasts exactly seven days', () => {
  const t = pending();
  assert.equal(applySteamObservation(t,3,observation('ACCEPTED')),t);
  assert.equal(applySteamObservation(t,3,observation('ACCEPTED',{completedAt:'2026-12-19T13:01:00Z'})),t);
  assert.equal(applySteamObservation(t,3,observation('ACCEPTED',{completedAt:'2026-02-31T12:59:00Z'})),t);
  const protectedState = protectedTrade();
  assert.equal(protectedState.status,'TRADE_PROTECTION');
  assert.equal(protectedState.protectedUntil,'2026-12-26T12:55:00.000Z');
});

test('protected trade can only finalize by trusted observation after the protection deadline', () => {
  const t = protectedTrade();
  assert.equal(applySteamObservation(t,4,observation('FINALIZED',{observedAt:'2026-12-26T12:54:59Z'})),t);
  assert.equal(applySteamObservation(t,4,observation('FINALIZED',{source:'USER_REPORTED',observedAt:'2026-12-26T13:00:00Z'})),t);
  assert.equal(applySteamObservation(t,4,observation('PENDING',{observedAt:'2026-12-20T13:00:00Z'})),t);
  assert.equal(applySteamObservation(t,4,observation('FINALIZED',{observedAt:'2026-12-26T12:55:00Z'})).status,'FINAL');
});

test('reversal requires prior protected completion and never assigns blame', () => {
  const p = pending();
  assert.equal(applySteamObservation(p,3,observation('REVERSED')),p);
  const t = protectedTrade();
  const reversed = applySteamObservation(t,4,observation('REVERSED',{observedAt:'2026-12-20T10:00:00Z'}));
  assert.equal(reversed.status,'REVERSED');
  assert.equal(reversed.steamOutcome,'REVERSED');
  assert.equal('reversedBy' in reversed,false);
});

test('web deadline and unverified closure do not assert Steam facts', () => {
  const t = expireOffer(sent(),1);
  assert.equal(t.status,'EXPIRED');
  assert.equal(t.steamVerification,undefined);
  const closed = closeUnverifiedTrade(pending(),3);
  assert.equal(closed.status,'CLOSED_UNVERIFIED');
  assert.equal(closed.steamVerification,'REPORTED');
  const verified = applySteamObservation(pending(),3,observation('PENDING'));
  fails('VERIFIED_TRADE_CANNOT_CLOSE_UNVERIFIED', () => closeUnverifiedTrade(verified,4));
  fails('INVALID_TRADE_STATUS', () => closeUnverifiedTrade(protectedTrade(),4));
});

test('closure requires a participant, exact version, and other trader or 48-hour explicit confirmation',()=>{
 const t=pending(),now='2026-12-19T13:00:00.123Z';
 fails('NOT_PARTICIPANT',()=>requestUnverifiedClosure(t,'stranger',3,now));
 fails('VERSION_CONFLICT',()=>requestUnverifiedClosure(t,'player-a',2,now));
 const req=requestUnverifiedClosure(t,'player-a',3,now);
 assert.equal(req.status,'PENDING_ON_STEAM');assert.equal(req.steamVerification,'REPORTED');
 assert.equal(req.closureRequest?.canFinishAt,'2026-12-21T13:00:00.123Z');
 fails('CLOSURE_WAITING',()=>confirmUnverifiedClosure(req,'player-a',4,'2026-12-21T13:00:00.122Z'));
 const both=confirmUnverifiedClosure(req,'player-b',4,now);
 const timeout=confirmUnverifiedClosure(req,'player-a',4,'2026-12-21T13:00:00.123Z');
 for(const closed of [both,timeout]){assert.equal(closed.status,'CLOSED_UNVERIFIED');assert.equal(closed.closureRequest,null);assert.equal(closed.steamOfferId,t.steamOfferId);assert.equal(closed.steamOutcome,undefined);assert.equal(closed.steamVerification,'REPORTED')}
 fails('VERSION_CONFLICT',()=>confirmUnverifiedClosure(req,'player-b',3,now));
 fails('CLOSURE_NOT_REQUESTER',()=>withdrawUnverifiedClosure(req,'player-b',4));
 assert.equal(withdrawUnverifiedClosure(req,'player-a',4).closureRequest,null);
});
test('closure freezes agreed handoff and a correlated verified observation clears unverified request',()=>{
 const now='2026-12-19T12:00:00Z';
 const a=requestUnverifiedClosure(agreed(),'player-b',2,now);
 fails('CLOSURE_PENDING',()=>linkSteamOffer(a,'player-a',3,'123'));
 fails('CLOSURE_PENDING',()=>reviseTrade(a,'player-a',3,['asset-a1'],['asset-b1']));
 const req=requestUnverifiedClosure(pending(),'player-b',3,now);
 assert.equal(applySteamObservation(req,4,observation('DECLINED',{offerId:'9'})),req);
 const v=applySteamObservation(req,4,observation('PENDING'));
 assert.equal(v.steamVerification,'VERIFIED');assert.equal(v.closureRequest,null);
 fails('VERIFIED_TRADE_CANNOT_CLOSE_UNVERIFIED',()=>requestUnverifiedClosure(v,'player-a',5,now));
 fails('VERSION_CONFLICT',()=>confirmUnverifiedClosure(v,'player-a',4,now));
});
