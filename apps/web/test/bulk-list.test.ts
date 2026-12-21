import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bulkEligible,bulkPreview,bulkResultText} from '../app/bulk-list';

const item=(id:string,price:number,extra:Record<string,unknown>={})=>({id,title:'Skin '+id,price_minor:price,price_known:price>0,tradable:true,listed:false,...extra});
test('only tradable, unlisted, unreserved skins with a fresh inventory can be bulk listed',()=>{
 const all=[item('a',1000),item('b',0),item('c',500,{listed:true}),item('d',500,{reserved:true}),item('e',500,{tradable:false}),item('f',500,{sync_required:true})];
 assert.deepEqual(bulkEligible(all).map(x=>x.id),['a','b']);
});
test('the preview shows each asking price and minimum before confirming',()=>{
 const p=bulkPreview([item('a',10000),item('b',2500),item('c',0)],8,10);
 assert.deepEqual(p.rows.map(r=>[r.id,r.estimate,r.asking,r.minimum]),[['a',10000,10800,9720],['b',2500,2700,2430],['c',null,null,null]]);
 assert.deepEqual({priced:p.priced,unpriced:p.unpriced,totalAsking:p.totalAsking,totalMinimum:p.totalMinimum},{priced:2,unpriced:1,totalAsking:13500,totalMinimum:12150});
 assert.equal(bulkPreview([item('a',10000)],8,null).totalMinimum,null,'no minimum by default');
});
test('the result says what was listed and why anything was skipped',()=>{
 assert.equal(bulkResultText({listed:['a','b'],skipped:[]}),'2 skins listed.');
 assert.equal(bulkResultText({listed:['a'],skipped:[{assetId:'c',code:'ASSET_RESERVED'},{assetId:'d',code:'ASSET_UNAVAILABLE'}]}),'1 skin listed. 2 skipped (reserved in an agreement, no longer tradable or needs a sync).');
});

test('S10-K: skip item types, items without an estimate, cheap items and unticked rows; filters explain themselves',async()=>{
 const {bulkSelection,bulkSkipReason,bulkCategories,parseEuros,NO_BULK_FILTERS}=await import('../app/bulk-list');
 const x=(id:string,category:string,price_minor:number)=>({id,category,price_minor,price_known:price_minor>0});
 const items=[x('ak','rifle',12000),x('g1','graffiti',0),x('g2','graffiti',3),x('s','sticker',40),x('p','pistol',0)];
 assert.deepEqual(bulkSelection(items,NO_BULK_FILTERS).included.map(i=>i.id),['ak','g1','g2','s','p']);
 const f={skipCategories:['graffiti'],skipUnpriced:true,minEstimateMinor:50,skipIds:['ak']};
 const r=bulkSelection(items,f);
 assert.deepEqual(r.included.map(i=>i.id),[]);
 assert.deepEqual(r.skipped.map(s=>[s.item.id,s.reason]),[['ak','unticked'],['g1','type skipped'],['g2','type skipped'],['s','below the minimum value'],['p','no estimate']]);
 assert.equal(bulkSkipReason(x('s2','sticker',50),f),null,'exactly the minimum is kept');
 assert.equal(bulkSkipReason(x('p2','pistol',0),{...f,skipUnpriced:false}),null,'an unpriced item is not "below" a minimum');
 assert.deepEqual(bulkCategories(items),[{id:'graffiti',count:2},{id:'pistol',count:1},{id:'rifle',count:1},{id:'sticker',count:1}]);
 assert.equal(parseEuros(' 2,5 '),250);assert.equal(parseEuros(''),null);assert.equal(parseEuros('abc'),undefined);assert.equal(parseEuros('-1'),undefined);
});
