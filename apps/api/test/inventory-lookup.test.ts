import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeApp} from '../src/app.ts';
import {SERVICE} from '../src/controller.ts';
import type {MarketplaceService} from '../src/service.ts';
import {testConfig} from './db-target.ts';

test('saved inventory check is private, literal and distinguishes previous imports from missing data',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1');
  const db=app.get<MarketplaceService>(SERVICE).db;
  const base=(await app.getUrl())+'/api/v1';
  const headers={'content-type':'application/json',origin:'http://127.0.0.1:3000'};
  const login=await fetch(base+'/auth/demo',{method:'POST',headers,body:JSON.stringify({actor:'alice'})});
  assert.equal(login.status,200);
  const session={cookie:login.headers.get('set-cookie')!.split(';')[0]!,'x-csrf-token':(await login.json() as {csrfToken:string}).csrfToken};
  const check=(body:unknown,authenticated=true)=>fetch(base+'/me/inventory/lookup',{
   method:'POST',headers:{...headers,...(authenticated?session:{})},body:JSON.stringify(body)});
  const body={title:'Monster'};
  assert.equal((await check(body,false)).status,401);
  assert.equal((await check({...body,actor:'bob'})).status,422);
  assert.equal((await check({title:'  '})).status,422);
  const lookup=async(title='Monster')=>{
   const res=await check({title});
   assert.equal(res.status,200);
   assert.equal(res.headers.get('cache-control'),'no-store');
   return res.json();
  };
  await db.exec(`INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,price_minor,source,steam_asset_id,sampled_at,tradable)
   VALUES ('test-other','bob','monster','AK-47 | B the Monster','rifle','FT',0,'steam','123',now(),true)`);
  assert.deepEqual(await lookup(),{match:'NONE',sync:'NO_SYNC'});
  await db.exec(`INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_result,last_success_at,item_count)
   VALUES('alice',now(),'OK',now(),1);
   INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,price_minor,source,steam_asset_id,sampled_at,tradable)
   VALUES ('test-own','alice','monster','AK-47 | B the Monster','rifle','FT',0,'steam','124',now(),true)`);
  assert.deepEqual(await lookup('  mONsTer  '),{match:'CURRENT',sync:'OK'});
  assert.deepEqual(await lookup('%%%'),{match:'NONE',sync:'OK'});
  await db.exec("UPDATE inventory_items SET removed_at=now(),tradable=false WHERE id='test-own'");
  assert.deepEqual(await lookup(),{match:'PREVIOUS',sync:'OK'});
  await db.exec("UPDATE steam_inventory_sync SET last_result='UNAVAILABLE' WHERE user_id='alice'");
  assert.deepEqual(await lookup(),{match:'PREVIOUS',sync:'CHECK_SYNC'});
 }finally{await close()}
});
