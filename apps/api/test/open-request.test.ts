import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
const origin='http://127.0.0.1:3000';
const login=async(url:string,actor:string,previous?:string)=>{
 const response=await fetch(url+'/auth/demo',{method:'POST',headers:{'content-type':'application/json',origin,...(previous?{cookie:previous}:{})},body:JSON.stringify({actor})});
 assert.equal(response.status,200);const data=await response.json() as {actor:string;csrfToken:string;expiresAt:string};const cookie=response.headers.get('set-cookie')!.split(';')[0]!;
 return {cookie,...data};
};
function sessionClient(url:string){
 const sessions=new Map<string,Promise<Awaited<ReturnType<typeof login>>>>();
 return async function req(path:string,actor?:string,method='GET',body?:unknown){
  const headers:Record<string,string>={'content-type':'application/json',origin};
  if(actor){if(!sessions.has(actor))sessions.set(actor,login(url,actor));const session=await sessions.get(actor)!;headers.cookie=session.cookie;headers['x-csrf-token']=session.csrfToken;}
  const res=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:res.status,data:await res.json() as any};
 };
}



// S24-C (Marc, 2026-12-21): a request can just say "I'm looking for this" and let other traders make offers.
test('a request without offered items is valid, matches every listing of the target and shows as open to offers',async()=>{
 const {app,close}=await makeApp(await testConfig());try{
  await app.listen(0,'127.0.0.1');const url=await app.getUrl()+'/api/v1';
  const req=sessionClient(url);
  const open=await req('/requests','alice','POST',{target:{kind:'category',category:'knife'}});
  assert.equal(open.status,201,JSON.stringify(open.data));assert.deepEqual(open.data.offeredAssetIds,[]);
  const m=await req('/requests/'+open.data.id+'/matches','alice');
  assert.equal(m.status,200);assert.equal(m.data.openRequest,true);assert.equal(m.data.offerUnavailable,false);
  const knives=(await req('/listings?category=knife','alice')).data.filter((l:any)=>!l.mine).length;
  assert.ok(knives>=2);assert.equal(m.data.matches.length,knives,'every knife listing of other traders, regardless of value');
  assert.ok(m.data.matches.every((x:any)=>x.owner_id!=='alice'&&x.category==='knife'&&x.deltaMinor===0));
  const anyOpen=await req('/requests','alice','POST',{target:{kind:'any'},offeredAssetIds:[]});assert.equal(anyOpen.status,201);
  assert.equal((await req('/requests/'+anyOpen.data.id+'/matches','alice')).data.matches.length,(await req('/listings','alice')).data.filter((l:any)=>!l.mine).length);
  const community=(await req('/requests/community','bob')).data as any[];
  const seen=community.find(r=>r.id===anyOpen.data.id);
  assert.ok(seen,'other traders see the open request');assert.equal(seen.openRequest,true);assert.deepEqual(seen.offeredAssets,[]);assert.equal(seen.offerUnavailable,false);
  assert.equal(seen.canFulfill,seen.fulfillAssetIds.length>0,'anyone holding a matching skin can answer it');
  // Offering is still checked when items are given.
  assert.equal((await req('/requests','alice','POST',{target:{kind:'any'},offeredAssetIds:['a-locked-gloves']})).status,422);
  // Editing back to "nothing offered" clears the old items.
  const edited=await req('/requests/'+(await req('/requests','alice','POST',{target:{kind:'any'},offeredAssetIds:['a-knife']})).data.id,'alice','PATCH',{target:{kind:'any'},offeredAssetIds:[]});
  assert.equal(edited.status,200,JSON.stringify(edited.data));
 }finally{await close()}
});
