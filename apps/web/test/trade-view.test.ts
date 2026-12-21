import {test} from 'node:test';
import assert from 'node:assert/strict';
import {balance,sum,compareEstimate,revisionDiff,statusNotice,toInitiatorSides,tradeActions,viewerSides} from '../app/trade-view';
import type {HistoryItem,TradeDetail} from '../app/api-types';
const sample=(owner:string,asset:string,side:HistoryItem['side'],value:number,revision:number):HistoryItem=>({revision,proposer_id:'alice',asset_id:asset,side,snapshot_owner_id:owner,snapshot_title:asset,snapshot_price_minor:value});
test('both participants see their own side while requests use initiator perspective',()=>{
 assert.deepEqual(viewerSides('alice','bob',['a'],['b']),{mine:['b'],theirs:['a']});
 assert.deepEqual(toInitiatorSides('alice','bob',['b','b2'],['a']),{offeredAssetIds:['a'],requestedAssetIds:['b','b2']});
});
test('balance semantics and empty offer',()=>{
 assert.equal(balance(10000,12000).label,'In your favor +€20.00');
 assert.equal(balance(12000,10000).label,'In their favor €20.00');
 assert.equal(balance(0,10000).percentage,null);
 assert.equal(balance(0,10000).label,'—');
});
test('revision diff uses exact asset and sides and viewer balance',()=>{
 const rows=[sample('alice','a','offered',100,1),sample('bob','b','requested',150,1),sample('alice','a','offered',100,2),sample('bob','c','requested',120,2)];
 const diff=revisionDiff(rows,2,'alice');
 assert.deepEqual(diff.added.map(x=>x.asset_id),['c']);assert.deepEqual(diff.removed.map(x=>x.asset_id),['b']);assert.equal(diff.balanceChange,-30);
 assert.equal(revisionDiff(rows,2,'bob').balanceChange,30);
});
test('only revision recipient gets Accept and agreement requires reopen',()=>{
 const trade={status:'SENT',revision:{proposerId:'alice'},initiatorId:'alice'} as TradeDetail;
 assert.equal(tradeActions(trade,'alice').accept,false);assert.equal(tradeActions(trade,'alice').withdraw,true);
 assert.equal(tradeActions(trade,'bob').accept,true);assert.equal(tradeActions({...trade,status:'AGREED'},'bob').reopen,true);
 assert.equal(tradeActions({...trade,status:'AGREED'},'bob').accept,false);
});
test('status notice never contradicts an agreement or claims unverified Steam facts',()=>{
 assert.match(statusNotice({status:'AGREED'},false),/manually in Steam/);
 assert.doesNotMatch(statusNotice({status:'AGREED'},false),/can accept/);
 assert.equal(statusNotice({status:'SENT'},true),'Review the exact items before accepting.');
 assert.equal(statusNotice({status:'COUNTERED'},false),'Only the other participant can accept the current revision.');
 assert.match(statusNotice({status:'PENDING_ON_STEAM',steamVerification:'REPORTED'},false),/unverified/);
 assert.match(statusNotice({status:'PENDING_ON_STEAM',steamVerification:'VERIFIED'},false),/authorized source/);
 assert.match(statusNotice({status:'REVERSED'},false),/does not show who initiated/);
 for(const status of ['DECLINED','WITHDRAWN','EXPIRED'] as const)assert.match(statusNotice({status},false),/closed/);
});

test('unknown estimates never imply a zero value or a fair balance',()=>{
 assert.equal(sum([]),0);assert.equal(sum([{price_minor:100},{price_minor:0,price_known:false}]),null);
 assert.equal(sum([{price_minor:50,price_known:false}]),null);
 assert.deepEqual(balance(100,null),{delta:null,percentage:null,label:'Estimate unavailable',tone:'muted'});
 assert.equal(revisionDiff([sample('alice','a','offered',0,1),sample('alice','a','offered',100,2)],2,'alice').balanceChange,null);
});

test('price sorting puts unpriced items after known estimates in both directions',()=>{
 const unknown={price_minor:0,price_known:false},cheap={price_minor:100},expensive={price_minor:200};
 assert.deepEqual([unknown,expensive,cheap].sort((a,b)=>compareEstimate(a,b)),[cheap,expensive,unknown]);
 assert.deepEqual([unknown,cheap,expensive].sort((a,b)=>compareEstimate(a,b,true)),[expensive,cheap,unknown]);
});

test('closure actions depend on role, authoritative deadline and unverified state',()=>{
 const trade={status:'AGREED',revision:{proposerId:'alice'},initiatorId:'alice',recipientId:'bob'} as TradeDetail;
 assert.equal(tradeActions(trade,'alice').canRequestClosure,true);
 assert.equal(tradeActions(trade,'charlie').canRequestClosure,false);
 const request={requestedBy:'alice',requestedAt:'2026-12-19T12:00:00Z',canFinishAt:'2026-12-21T12:00:00Z'};
 const requested={...trade,closureRequest:request,closureCanFinishNow:false};
 const mine=tradeActions(requested,'alice');
 assert.equal(mine.reopen,false);assert.equal(mine.report,false);assert.equal(mine.canWithdrawClosure,true);assert.equal(mine.canConfirmClosure,false);
 assert.equal(tradeActions({...requested,closureCanFinishNow:true},'bob').canConfirmClosure,true);
 assert.equal(tradeActions({...requested,closureCanFinishNow:true},'alice').canConfirmClosure,true);
 assert.equal(tradeActions({...trade,status:'PENDING_ON_STEAM',steamVerification:'VERIFIED'},'alice').canRequestClosure,false);
 assert.match(statusNotice(requested,false),/still reserved/);
});

test('S14-C: the Offer button explains a skin sold elsewhere; a failed send says nothing was sent',async()=>{
 const {precheckMessage,friendlyError}=await import('../app/trade-view');
 assert.equal(precheckMessage({verified:true,missingRequested:[],missingOffered:[]},'Bob'),null);
 assert.equal(precheckMessage({verified:false,missingRequested:[],missingOffered:[]},'Bob'),null,'Steam unreachable: the offer still opens');
 assert.match(precheckMessage({verified:true,missingRequested:['x'],missingOffered:[]},'Bob')!,/no longer in Bob's Steam inventory/);
 assert.match(precheckMessage({verified:true,missingRequested:[],missingOffered:['y']},'Bob')!,/your Steam inventory/);
 assert.match(friendlyError('ASSET_GONE',undefined),/Nothing was sent/);
});
