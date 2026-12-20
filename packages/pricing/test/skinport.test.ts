import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSkinportCatalog,SkinportCatalogClient,SKINPORT_URL} from '../src/skinport.ts';

const now=Date.now(),updated_at=Math.floor(now/1000);
const row=(extra:Record<string,unknown>={})=>({market_hash_name:'AK-47 | Redline (Field-Tested)',version:null,currency:'EUR',median_price:43.125,quantity:8,updated_at,...extra});
test('exact Skinport identities and EUR integer cents; no fallback to suggested or other metrics',()=>{
 const quotes=parseSkinportCatalog([row(),row({market_hash_name:'StatTrak™ AK-47 | Redline (Field-Tested)',median_price:125.29}),row({market_hash_name:'★ Butterfly Knife | Doppler (Factory New)',version:'Phase 2',median_price:3000})],now);
 assert(quotes);assert.deepEqual(quotes.map(q=>[q.variant,q.priceMinor]),[['',4313],['',12529],['Phase 2',300000]]);
 for(const change of [{quantity:0},{median_price:null,suggested_price:50},{updated_at:updated_at-90000},{updated_at:updated_at+120},{median_price:-1},{median_price:Infinity}]){
  const q=parseSkinportCatalog([row(change)],now);assert.equal(q?.[0]?.priceMinor,null);assert.equal(q?.[0]?.observedAt,null);
 }
});
test('reject empty, malformed identity, wrong currencies and duplicate variant keys',()=>{
 for(const data of [[],{},[row(),row()],[row({currency:'USD'})],[row({version:undefined})],[row({market_hash_name:' AK-47'})],[row({quantity:-1})]])assert.equal(parseSkinportCatalog(data,now),null);
});
test('client uses only fixed public URL, no credentials or user identifiers, Brotli and no redirects',async()=>{
 const client=new SkinportCatalogClient(async(url,init)=>{
  assert.equal(url,SKINPORT_URL);assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(init.headers['Accept-Encoding'],'br');assert.equal(Object.keys(init.headers).length,2);
  return new Response(JSON.stringify([row()]),{status:200});
 });
 const result=await client.fetchCatalog();assert.equal(result.kind,'OK');
});
test('client handles rate limits, redirects, malformed payloads and decompressed cap',async()=>{
 const rate=new SkinportCatalogClient(async()=>new Response(null,{status:429,headers:{'retry-after':'1200'}}));
 assert.deepEqual(await rate.fetchCatalog(),{kind:'RATE_LIMITED',retryAfterSeconds:1200});
 for(const response of [new Response(null,{status:302,headers:{location:'https://example.test'}}),new Response('not json'),new Response(JSON.stringify([row()]))]){
  const client=new SkinportCatalogClient(async()=>response,1000,30);
  assert.deepEqual(await client.fetchCatalog(),{kind:'UNAVAILABLE'});
 }
});
