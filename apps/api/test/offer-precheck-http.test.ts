// S14-C over HTTP in the demo: demo items need no Steam check, so the precheck passes and offers say they were verified.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
const origin='http://127.0.0.1:3000';
test('POST /trades/precheck and POST /trades report the holding check',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1');const url=await app.getUrl()+'/api/v1';
  const login=await fetch(url+'/auth/demo',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({actor:'alice'})});
  const cookie=login.headers.get('set-cookie')!.split(';')[0]!,csrf=(await login.json() as {csrfToken:string}).csrfToken;
  const post=async(path:string,body:unknown)=>{const r=await fetch(url+path,{method:'POST',headers:{'content-type':'application/json',origin,cookie,'x-csrf-token':csrf},body:JSON.stringify(body)});return {status:r.status,data:await r.json() as any}};
  const pre=await post('/trades/precheck',{recipientId:'bob',requestedAssetIds:['b-gloves'],offeredAssetIds:['a-knife']});
  assert.equal(pre.status,200);assert.deepEqual(pre.data,{verified:true,missingOffered:[],missingRequested:[]});
  assert.equal((await post('/trades/precheck',{recipientId:'bob',requestedAssetIds:Array(21).fill('x')})).status,422);
  const sent=await post('/trades',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
  assert.equal(sent.status,201,JSON.stringify(sent.data));assert.equal(sent.data.inventoryVerified,true);
 }finally{await close()}
});
