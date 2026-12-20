import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimate,validTarget,parseRate,CSFloatClient,FeedError} from '../src/csfloat.ts';
const t={name:'★ Butterfly Knife | Doppler (Factory New)',variant:'Phase 2',index:618};
const fx={date:'2026-12-18',rate:1.2};
const row=(id:string,price:number,index=618)=>({id,type:'buy_now',state:'listed',price,item:{asset_id:id,market_hash_name:t.name,paint_index:index}});
test('CSFloat selects 3 unique comparable listings and converts median USD cents once',()=>{
 const rows=[row('1',12000),row('2',9600),row('3',15000),row('4',16000),row('5',5,619),row('1',1),
  {...row('6',1),type:'auction'},{...row('7',2),state:'sold'},row('8',0.5),{...row('9',1),item:{...row('9',1).item,market_hash_name:t.name+'!'}}];
 assert.deepEqual(estimate({data:rows},t,fx),{usd:12000,eur:10000});
 assert.equal(estimate(rows.slice(1,5),t,fx)?.usd,15000);
 assert.equal(estimate(rows.slice(0,2),t,fx),null);
 assert.equal(validTarget({...t,index:419}),false);
 assert.equal(validTarget({...t,index:null,variant:''}),false);
 assert.throws(()=>estimate({},t,fx));
});
test('ECB conversion respects weekends, expiry and provider isolation',async()=>{
 const xml="<Cube time='2026-12-18'><Cube currency='USD' rate='1.2'/></Cube>";
 assert.deepEqual(parseRate(xml,Date.parse('2026-12-20')),fx);
 assert.throws(()=>parseRate(xml,Date.parse('2026-12-29')));
 let calls=0;
 const provider=new CSFloatClient('test-key',async(input,init)=>{
  const url=new URL(String(input));calls++;
  assert.equal(init?.redirect,'error');
  if(url.hostname==='www.ecb.europa.eu'){
   assert.equal(init?.headers,undefined);
   return new Response(xml.replace(fx.date,new Date().toISOString().slice(0,10)));
  }
  assert.equal(url.origin,'https://csfloat.com');
  assert.equal(url.searchParams.get('paint_index'),'618');
  assert.equal(url.searchParams.get('market_hash_name'),t.name);
  assert.equal(new Headers(init?.headers).get('authorization'),'test-key');
  return new Response(null,{status:429,headers:{'retry-after':'1200'}});
 });
 const denied=new CSFloatClient('',async()=>new Response(null,{status:403}));
 await assert.rejects(denied.quote(t,fx),e=>e instanceof FeedError&&e.kind==='ACCESS_DENIED');
 await provider.rate();await provider.rate();
 await assert.rejects(provider.quote(t,fx),e=>e instanceof FeedError&&e.delay===1200);
 assert.equal(calls,2);
});
