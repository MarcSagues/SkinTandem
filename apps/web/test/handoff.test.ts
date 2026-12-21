// S17-A: manual Steam handoff — exact items, which copy to send, and never presenting a SkinTandem closure
// as a Steam result.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {friendlyError,copyHint,statusNotice} from '../app/trade-view';
import {statusLabel} from '../app/api-types';

test('only an authorized Steam observation reads as a Steam result',()=>{
 assert.equal(statusLabel('DECLINED',null),'Declined in SkinTandem');
 assert.equal(statusLabel('DECLINED','DECLINED'),'Declined on Steam');
 assert.equal(statusLabel('WITHDRAWN',null),'Withdrawn in SkinTandem');
 assert.equal(statusLabel('WITHDRAWN','CANCELED'),'Canceled on Steam');
 assert.equal(statusLabel('CLOSED_UNVERIFIED',null),'Closed in SkinTandem · unverified');
 assert.match(statusNotice({status:'DECLINED'},false),/Declined in SkinTandem; Steam was not involved/);
 assert.match(statusNotice({status:'DECLINED',steamOutcome:'DECLINED'},false),/Declined on Steam \(observed by an authorized source\)/);
 assert.match(statusNotice({status:'CLOSED_UNVERIFIED'},false),/not a Steam decline/);
 for(const status of ['DECLINED','WITHDRAWN','CLOSED_UNVERIFIED'] as const)
  assert.doesNotMatch(statusLabel(status,null)+' '+statusNotice({status},false),/on Steam/,'a declared closure never says "on Steam": '+status);
});

test('the player who loses a race reads what happened, and that nothing changed',()=>{
 assert.match(friendlyError('VERSION_CONFLICT','Trade changed; reload'),/accepted, countered or withdrew it first\. Your action was not applied/);
 assert.match(friendlyError('INVALID_TRADE_STATUS','Action is not allowed in AGREED.'),/no longer open.*Nothing was changed/);
 assert.match(friendlyError('ASSET_RESERVED','x'),/committed to another agreement/);
 assert.equal(friendlyError('STICKERS_CHANGED','Stickers, charm or finish changed.'),'Stickers, charm or finish changed.','other API messages pass through');
 assert.equal(friendlyError(undefined,undefined),'Request failed');
});

test('with several copies of an agreed skin, the checklist says which one to send',()=>{
 const agreed={id:'a',title:'AK-47 | Redline',float:0.1534567891,paint_seed:661};
 const inventory=[agreed,{id:'b',title:'AK-47 | Redline',float:0.2,paint_seed:12},{id:'c',title:'AWP | Asiimov'}];
 assert.equal(copyHint(agreed,inventory),'You own 2 copies: send the one with float 0.15345679, pattern #661.');
 assert.equal(copyHint({id:'c',title:'AWP | Asiimov'},inventory),null,'a single copy needs no hint');
 assert.equal(copyHint({id:'d',title:'Sticker | X'},[{id:'d',title:'Sticker | X'},{id:'e',title:'Sticker | X'}]),'You own 2 copies: send the one with the same details shown here.');
 assert.equal(copyHint({id:'k',title:'★ Karambit | Doppler',phase:'Phase 2',paint_seed:5},[{id:'k',title:'★ Karambit | Doppler'},{id:'l',title:'★ Karambit | Doppler'}]),'You own 2 copies: send the one with pattern #5, Phase 2.');
});
