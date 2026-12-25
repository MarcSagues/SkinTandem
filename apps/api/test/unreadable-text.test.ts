import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';

// S26-X: PostgreSQL refuses U+0000. It answered 500 and counted as a fault of the API, so anyone could set off the operator's alarm.
test('text with U+0000 is refused as bad input and does not count as a fault',async()=>{
 const logs:Record<string,unknown>[]=[],config=await testConfig({demo:true}),{app,close}=await makeApp({...config,log:(x:Record<string,unknown>)=>{logs.push(x)}});
 try{
  await app.listen(0,'127.0.0.1');const url=(await app.getUrl()).replace('[::1]','127.0.0.1')+'/api/v1',origin='http://127.0.0.1:3000';
  const login=await fetch(url+'/auth/demo',{method:'POST',headers:{'content-type':'application/json',origin},body:'{"actor":"alice"}'});assert.equal(login.ok,true);
  const headers={'content-type':'application/json',origin,cookie:login.headers.get('set-cookie')!.split(';')[0]!,'x-csrf-token':(await login.json() as {csrfToken:string}).csrfToken};
  const trade=await fetch(url+'/trades',{method:'POST',headers:{...headers,'idempotency-key':'nul-test-0001'},body:JSON.stringify({recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']})});
  const {id}=await trade.json() as {id:string};assert.ok(id);
  const said=await fetch(url+'/trades/'+id+'/messages',{method:'POST',headers:{...headers,'idempotency-key':'nul-test-0002'},body:JSON.stringify({body:'hi\u0000there'})});
  assert.equal(said.status,422);assert.equal((await said.json() as {error:string}).error,'INVALID_INPUT');
  // The same parameter twice arrives as a list.
  assert.equal((await fetch(url+'/listings?q=a&q=b',{headers})).status,200);
  assert.deepEqual(logs.filter(x=>x.msg==='unhandled_exception'),[]);
 }finally{await close()}
});
