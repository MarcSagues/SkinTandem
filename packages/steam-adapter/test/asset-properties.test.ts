import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseInventoryPage} from '../src/inventory.ts';
import {normalizeFloat,readAssetDetails} from '../src/asset-properties.ts';
import {phaseForFinish} from '../src/finish-catalog.ts';
import {parseInspection,Cs2SpaceInspectionClient} from '../src/inspection.ts';

const id='76561198000000001',hash='★ Butterfly Knife | Doppler (Factory New)';
const cert='0123456789ABCDEF';
const a=(assetid:string)=>({appid:730,contextid:'2',assetid,classid:'1',instanceid:'0',amount:'1'});
const props=(assetid:string,float_value:unknown,int_value:unknown)=>({appid:730,contextid:'2',assetid,asset_properties:[{propertyid:1,int_value},{propertyid:2,float_value},{propertyid:6,string_value:cert}]});
const actions=[{link:'steam://run/730//+csgo_econ_action_preview%20%propid:6%'}];
const page=(asset_properties:unknown)=>({success:1,total_inventory_count:2,assets:[a('101'),a('102')],descriptions:[{appid:730,classid:'1',instanceid:'0',tradable:1,market_hash_name:hash,tags:[{category:'Type',internal_name:'CSGO_Type_Knife'},{category:'Exterior',internal_name:'WearCategory0'}],actions}],asset_properties});
test('float and seed belong to exact asset rather than shared description',()=>{
 const p=parseInventoryPage(page([props('101','.012345678','123'),props('102',0.033,789),props('999',0.01,444)]))!;
 // Steam numeric strings normally use a leading zero; a missing zero is invalid.
 assert.equal(p.items[0]!.details?.float,null);
 assert.equal(p.items[0]!.details?.paintSeed,123);
 assert.equal(p.items[1]!.details?.float,.033);
 assert.equal(p.items[1]!.details?.paintSeed,789);
 assert.equal(p.items[1]!.details?.inspectLink,'steam://run/730//+csgo_econ_action_preview%20'+cert);
 const dup=parseInventoryPage(page([props('101',.01,1),props('101',.02,2),{...props('102',.03,3),appid:440}]))!;
 assert.equal(dup.items.length,2);
 assert(dup.items.every(a=>a.details===undefined));
});
test('rejects invalid properties, duplicate values, inconsistent exterior and unsafe inspect templates',()=>{
 assert.equal(normalizeFloat('2.3e-7'),2.3e-7);
 for(const v of [true,'',' 0.1','0xff',NaN,Infinity,-.1,1.1])assert.equal(normalizeFloat(v),null);
 assert.deepEqual(readAssetDetails([{propertyid:2,float_value:.4},{propertyid:1,int_value:1001},{propertyid:6,string_value:'javascript:abc'}],'FN',actions),{float:null,paintSeed:null,inspectLink:null});
 assert.equal(readAssetDetails([{propertyid:2,float_value:.1},{propertyid:2,float_value:.2}],'MW',[]).float,null);
 assert.equal(readAssetDetails(props('101',.01,12).asset_properties,'FN',[{link:'steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20%propid:6%'}]).inspectLink,'steam://run/730//+csgo_econ_action_preview%20'+cert);
 assert.equal(readAssetDetails(props('101',.01,12).asset_properties,'FN',[{link:'https://example.com/%propid:6%'}]).inspectLink,null);
});
test('phase must be a known paint kit on that weapon, never a seed',()=>{
 assert.equal(phaseForFinish(hash,618),'Phase 2');
 assert.equal(phaseForFinish(hash,415),'Ruby');
 assert.equal(phaseForFinish(hash,419),null);
 assert.equal(phaseForFinish('★ Talon Knife | Doppler (Minimal Wear)',853),'Phase 2');
 assert.equal(phaseForFinish('Glock-18 | Gamma Doppler (Factory New)',1121),'Phase 2');
 assert.equal(phaseForFinish('AK-47 | Redline (Factory New)',415),null);
});
const assets=parseInventoryPage(page([props('101',.02,15)]))!.items;
const now=Date.now();
const row={assetId:'101',marketHashName:hash,amount:1,floatValue:.02,paintSeed:15,paintIndex:618,phase:'Phase 2'};
const envelope=(items:unknown[],other:Record<string,unknown>={})=>({steamId:id,cachedAt:new Date(now).toISOString(),stale:false,items,...other});
test('optional provider exact identity, per-asset validation, freshness and direct-source conflicts',()=>{
 assert.equal(parseInspection(envelope([row]),id,assets,now)?.get('101')?.phase,'Phase 2');
 for(const envelopeBad of [envelope([row],{steamId:'other'}),envelope([row],{stale:true}),envelope([row],{cachedAt:new Date(now-3600000).toISOString()})])assert.equal(parseInspection(envelopeBad,id,assets,now),null);
 for(const invalid of [{...row,marketHashName:'other'},{...row,amount:2},{...row,floatValue:.03},{...row,paintSeed:16}])assert.equal(parseInspection(envelope([invalid]),id,assets,now)?.size,0);
 assert.equal(parseInspection(envelope([row,row]),id,assets,now)?.size,0);
 const mismatch=parseInspection(envelope([{...row,phase:'Ruby'}]),id,assets,now)?.get('101');
 assert.equal(mismatch?.phase,null);assert.equal(mismatch?.paintIndex,null);assert.equal(mismatch?.float,.02);
});
test('provider client uses fixed host, no redirects and bounded retry response',async()=>{
 let calls=0;
 const provider=new Cs2SpaceInspectionClient('synthetic-key',async(url,init)=>{
  calls++;assert.equal(url,'https://cs2.space/api/inventory/'+id+'?limit=1000&offset=0');assert.equal(init.redirect,'manual');assert.equal(init.headers['x-api-key'],'synthetic-key');
  return new Response(JSON.stringify(envelope([row])));
 });
 assert.equal((await provider.fetchDetails(id,assets)).kind,'OK');
 assert.equal((await provider.fetchDetails(id+'/bad',assets)).kind,'UNAVAILABLE');assert.equal(calls,1);
 const limited=new Cs2SpaceInspectionClient('test',async()=>new Response(null,{status:429,headers:{'retry-after':'1200'}}));
 assert.deepEqual(await limited.fetchDetails(id,assets),{kind:'RATE_LIMITED',retryAfterSeconds:1200});
});

test('all Doppler and Gamma finish exceptions and index-only enrichment',()=>{
 const numbered=['Phase 1','Phase 2','Phase 3','Phase 4'];
 const phases=['Ruby','Sapphire','Black Pearl',...numbered];
 for(const [weapon,indices] of [
  ['M9 Bayonet',[415,416,417,418,419,420,421]],
  ['Butterfly Knife',[415,619,617,418,618,420,421]],
  ['Shadow Daggers',[415,619,617,418,618,420,421]],
  ['Talon Knife',[415,416,417,852,853,854,855]]
 ] as const){
  assert.deepEqual(indices.map(i=>phaseForFinish('★ StatTrak™ '+weapon+' | Doppler (Factory New)',i)),phases);
 }
 for(const [weapon,first] of [['Glock-18',1119],['★ Karambit',568]] as const){
  assert.deepEqual([0,1,2,3,4].map(n=>phaseForFinish(weapon+' | Gamma Doppler (Minimal Wear)',first+n)),['Emerald',...numbered]);
 }
 assert.equal(parseInspection(envelope([{...row,phase:undefined}]),id,assets,now)?.get('101')?.phase,'Phase 2');
});
