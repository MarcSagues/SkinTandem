import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSkinportCatalog,parseSkinportSales,withSales,SkinportCatalogClient,SKINPORT_URL,SKINPORT_SALES_URL} from '../src/skinport.ts';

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

// S26-R (ADR-020): real sales.
const none={min:null,max:null,avg:null,median:null,volume:0},win=(median:number|null,volume:number)=>({min:median,max:median,avg:median,median,volume});
const sale=(extra:Record<string,unknown>={})=>({market_hash_name:'AK-47 | Redline (Field-Tested)',version:null,currency:'EUR',last_24_hours:win(99,1),last_7_days:win(30.005,9),last_30_days:win(31,40),last_90_days:win(32,90),...extra});
test('sales: the shortest window with enough sales; too few give no price',()=>{
 const one=(extra:Record<string,unknown>)=>parseSkinportSales([sale(extra)])?.map(x=>[x.priceMinor,x.basis]);
 assert.deepEqual(one({}),[[3001,'sale_7']]);assert.deepEqual(one({last_7_days:win(500,4)}),[[3100,'sale_30']]);
 assert.deepEqual(one({last_7_days:none,last_30_days:win(500,2)}),[[3200,'sale_90']]);assert.deepEqual(one({last_7_days:none,last_30_days:none,last_90_days:win(9,4)}),[]);
 assert.equal(parseSkinportSales([]),null);assert.equal(parseSkinportSales([{a:1},{b:2},sale()]),null,'another shape is refused');
 assert.equal(parseSkinportSales([sale(),sale()]),null);assert.equal(parseSkinportSales([sale(),{odd:1}])?.length,1,'one bad row does not lose the rest');
});
test('sales replace the listing median by exact variant; the rest keep theirs',()=>{
 const doppler='★ Karambit | Doppler (Factory New)',listed=parseSkinportCatalog([row(),row({market_hash_name:'Only | Listed'}),row({market_hash_name:doppler,version:'Ruby',median_price:9000})],now)!;
 const out=withSales(listed,parseSkinportSales([sale(),sale({market_hash_name:doppler}),sale({market_hash_name:'Only | Sold'})])!,now),get=(n:string,v='')=>out.find(x=>x.marketHashName===n&&x.variant===v)!;
 assert.deepEqual([get('AK-47 | Redline (Field-Tested)').priceMinor,get('AK-47 | Redline (Field-Tested)').basis],[3001,'sale_7']);
 assert.deepEqual([get('Only | Listed').priceMinor,get('Only | Listed').basis],[4313,undefined]);
 assert.equal(get(doppler,'Ruby').priceMinor,900000,'a Doppler of any phase never prices a Ruby');assert.equal(get('Only | Sold').quantity,0);
});
test('off by default; on, one failed answer keeps yesterday\'s prices instead of mixing',async()=>{
 const asked:string[]=[],answer=(sales:Response)=>async(url:string)=>{asked.push(url);return url===SKINPORT_SALES_URL?sales:new Response(JSON.stringify([row()]))};
 await new SkinportCatalogClient(answer(new Response('[]'))).fetchCatalog();assert.deepEqual(asked,[SKINPORT_URL]);
 const on=(r:Response)=>new SkinportCatalogClient(answer(r),1000,undefined,true).fetchCatalog();
 const ok=await on(new Response(JSON.stringify([sale()])));assert.equal(ok.kind==='OK'&&ok.quotes[0]!.basis,'sale_7');
 assert.deepEqual(await on(new Response(null,{status:500})),{kind:'UNAVAILABLE'});assert.equal((await on(new Response(null,{status:429}))).kind,'RATE_LIMITED');
});
