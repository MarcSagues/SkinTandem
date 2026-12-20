import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import type { SteamObservation } from '../../../packages/trade-domain/src/index.ts';
import { testConfig } from './db-target.ts';
import { seedDemoTradingSetup, TradeTokenCipher } from '../src/trading-setup.ts';

test('internal reconciliation: only trusted matching evidence records Steam decline and notifies both',async()=>{
 const config=await testConfig();const db=await connectDb(config);
 try{
  await migrate(db,config);await seedDemoTradingSetup(db,TradeTokenCipher.fromConfig(true));const svc=new MarketplaceService(db);
  const t=await svc.send('alice',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
  await svc.change('bob',t.id,'accept',1);
  await svc.change('alice',t.id,'link',2,'123456');
  // Synthetic server-side test fixture; no real Steam claims or credentials.
  const fixture:SteamObservation={source:'AUTHORIZED_SOURCE',observedAt:'2026-12-19T12:00:00Z',offerId:'123456',initiatorId:'alice',recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves'],outcome:'DECLINED'};
  assert.equal((await svc.reconcileTrustedSteamObservation(t.id,{...fixture,source:'USER_REPORTED'})).applied,false);
  assert.equal((await svc.reconcileTrustedSteamObservation(t.id,{...fixture,offerId:'123457'})).applied,false);
  assert.equal((await svc.detail('alice',t.id)).status,'PENDING_ON_STEAM');
  assert.equal((await svc.reconcileTrustedSteamObservation(t.id,fixture)).applied,true);
  const stored=await svc.detail('alice',t.id);assert.equal(stored.status,'DECLINED');assert.equal(stored.steamOutcome,'DECLINED');assert.equal(stored.steamVerification,'VERIFIED');
  for(const uid of ['alice','bob'])assert((await svc.notifications(uid)).some(n=>n.kind==='STEAM_DECLINED'&&n.message==='Offer declined on Steam'));
  assert.equal((await svc.reconcileTrustedSteamObservation(t.id,fixture)).applied,false);
  assert.equal((await db.query('SELECT asset_id FROM trade_reservations WHERE trade_id=$1',[t.id])).length,0);
  assert.equal((await db.query("SELECT tradable FROM inventory_items WHERE id='a-knife'"))[0]?.tradable,false);
 }finally{await db.close()}
});

test('closure requester can explicitly finish after persisted deadline; trusted observation clears competing closure',async()=>{
 const config=await testConfig(),db=await connectDb(config);
 try{
  await migrate(db,config);await seedDemoTradingSetup(db,TradeTokenCipher.fromConfig(true));const svc=new MarketplaceService(db);
  const t=await svc.send('alice',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
  await svc.change('bob',t.id,'accept',1);
  await svc.changeClosure('alice',t.id,'request',2,true);
  assert.equal((await svc.detail('alice',t.id)).closureCanFinishNow,false);
  await db.query("UPDATE trades SET closure_requested_at=now()-interval '49 hours' WHERE id=$1",[t.id]);
  assert.equal((await svc.detail('alice',t.id)).closureCanFinishNow,true);
  assert.equal((await svc.listTrades('alice')).find(x=>x.id===t.id)?.tab,'Action needed');
  assert.equal((await svc.detail('alice',t.id)).status,'AGREED'); // no automatic expiry
  assert.equal((await svc.changeClosure('alice',t.id,'confirm',3,true)).status,'CLOSED_UNVERIFIED');
  assert((await svc.notifications('bob')).some(n=>n.kind==='CLOSED_UNVERIFIED_AFTER_WAIT'));
  const other=await svc.send('alice',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
  await svc.change('bob',other.id,'accept',1);await svc.change('alice',other.id,'link',2,'123456');
  await svc.changeClosure('alice',other.id,'request',3,true);
  const result=await svc.reconcileTrustedSteamObservation(other.id,{source:'AUTHORIZED_SOURCE',observedAt:'2026-12-19T12:00:00Z',offerId:'123456',initiatorId:'alice',recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves'],outcome:'PENDING'});
  assert.equal(result.applied,true);
  const detail=await svc.detail('bob',other.id);assert.equal(detail.closureRequest,null);assert.equal(detail.steamVerification,'VERIFIED');
  await assert.rejects(svc.changeClosure('bob',other.id,'confirm',4,true),{code:'VERSION_CONFLICT'});
  await assert.rejects(svc.changeClosure('alice',other.id,'request',5,true),{code:'VERIFIED_TRADE_CANNOT_CLOSE_UNVERIFIED'});
  assert.equal((await db.query('SELECT * FROM trade_reservations WHERE trade_id=$1',[other.id])).length,2);
 }finally{await db.close()}
});
