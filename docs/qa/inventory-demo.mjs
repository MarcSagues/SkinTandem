// node --import tsx --test docs/qa/inventory-demo.mjs
// No external accounts, no provider and no persisted sessions.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {makeApp}=createRequire(import.meta.url)('../../apps/api/src/app.ts');

test('two inventories, new listings, a counter and a single agreed revision',async()=>{
 const {app,close}=await makeApp({demo:true,dataDir:'memory://'});
 try{
  await app.listen(0,'127.0.0.1');
  const url=await app.getUrl()+'/api/v1';
  async function demo(actor){
   const origin='http://127.0.0.1:3000';
   const headers={'content-type':'application/json',origin};
   const login=await fetch(url+'/auth/demo',{method:'POST',headers,body:JSON.stringify({actor})});
   assert.equal(login.status,200);
   const cookie=login.headers.get('set-cookie').split(';')[0];
   const csrf=(await login.json()).csrfToken;
   return async(path,body,status=body?201:200)=>{
    const res=await fetch(url+path,{method:body?'POST':'GET',headers:{...headers,cookie,'x-csrf-token':csrf},body:JSON.stringify(body)});
    assert.equal(res.status,status,path.split('/')[1]);
    return res.json();
   };
  }
  const a=await demo('alice'),b=await demo('bob');
  for(const [owner,viewer,id] of [[a,b,'a-vulcan'],[b,a,'b-redline']]){
   const item=(await owner('/me/inventory')).find(x=>x.id===id);
   assert.ok(item&&!item.listed&&!item.reserved,'available in owner inventory');
   const listing=await owner('/listings',{assetId:id,wants:{kind:'open'}});
   assert.ok((await viewer('/listings')).some(x=>x.id===id&&x.listing_id===listing.id&&!x.mine),'visible to counterpart');
  }
  const sides={offeredAssetIds:['a-vulcan'],requestedAssetIds:['b-redline']};
  const offer=await a('/trades',{recipientId:'bob',...sides});
  const room='/trades/'+offer.id;
  await a(room+'/accept',{expectedVersion:1},409);
  const counter=await b(room+'/revisions',{...sides,requestedAssetIds:['b-redline','b-gloves'],expectedVersion:1});
  assert.equal(counter.status,'COUNTERED');
  await a(room+'/accept',{expectedVersion:1},409);
  const agreed=await a(room+'/accept',{expectedVersion:2});
  assert.equal(agreed.status,'AGREED');
  for(const [owner,ids] of [[a,['a-vulcan']],[b,['b-redline','b-gloves']]]){
   const inventory=await owner('/me/inventory');
   for(const id of ids)assert.ok(inventory.some(x=>x.id===id&&x.reserved));
   assert.equal((await owner(room)).revision.number,2);
  }
 }finally{await close()}
});
