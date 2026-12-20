import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { MarketplaceService } from '../src/service.ts';
import { testConfig } from './db-target.ts';
import { seedDemoTradingSetup, TradeTokenCipher } from '../src/trading-setup.ts';

test('chat pagination: newest 100, stable equal-time boundaries, redaction and cursor isolation',async()=>{
 const config=await testConfig(),db=await connectDb(config);
 try{
  await migrate(db,config);await seedDemoTradingSetup(db,TradeTokenCipher.fromConfig(true));const svc=new MarketplaceService(db);
  const t=await svc.send('alice',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
  const other=await svc.send('alice',{recipientId:'charlie',offeredAssetIds:['a-knife'],requestedAssetIds:['c-knife']});
  // Equal timestamps exercise the secondary ID sort (and avoid relying on clock resolution).
  await db.query("INSERT INTO messages(id,trade_id,sender_id,body,created_at) SELECT 'message-'||lpad(n::text,3,'0'),$1,'alice','Fixture '||n,'2026-12-19T10:00:00Z'::timestamptz FROM generate_series(1,205) n",[t.id]);
  await db.query("UPDATE messages SET moderation_status='HIDDEN' WHERE id='message-106'");
  const first=await svc.messages('bob',t.id);assert.equal(first.length,100);assert.equal(first[0]?.id,'message-106');assert.equal(first.at(-1)?.id,'message-205');assert.equal(first[0]?.hidden,true);assert.equal(first[0]?.body,null);
  const second=await svc.messages('alice',t.id,String(first[0]?.id));assert.equal(second.length,100);assert.equal(second[0]?.id,'message-006');assert.equal(second.at(-1)?.id,'message-105');
  const third=await svc.messages('bob',t.id,String(second[0]?.id));assert.equal(third.length,5);assert.equal(third[0]?.id,'message-001');assert.equal(third.at(-1)?.id,'message-005');
  assert.equal(new Set([...first,...second,...third].map(m=>m.id)).size,205);
  assert.deepEqual(await svc.messages('bob',t.id,'message-001'),[]);
  const foreign=await svc.message('charlie',other.id,'Other negotiation');
  await assert.rejects(svc.messages('alice',t.id,String(foreign?.id)),{code:'NOT_FOUND'});
  await assert.rejects(svc.messages('charlie',t.id),{code:'NOT_FOUND'});
  const recent=await svc.message('bob',t.id,'Latest');
  const updated=await svc.messages('alice',t.id);assert.equal(updated.length,100);assert.equal(updated.at(-1)?.id,recent?.id);
 }finally{await db.close()}
});
