// S24-A: Any / Any knife / Any glove requests and the Make offer prefill. Fictional demo data.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {targetOf,targetName,sameTarget,broadTargets,ownMatchPrefill,communityPrefill,fulfilCandidates,type Target} from '../app/request-target';

const row=(target_kind:string,target_category:string|null=null,target_title:string|null=null)=>({target_kind,target_category,target_title});
const item=(id:string,title:string,price_minor:number,extra:Partial<{tradable:boolean;reserved:boolean;price_known:boolean}>={})=>({id,title,price_minor,tradable:true,...extra});

test('the broad targets round-trip through what the API stores',()=>{
 // S07-F added stickers, agents and cases to the original Any / Any knife / Any glove.
 assert.deepEqual(broadTargets.map(x=>x.label),['Any','Any knife','Any glove','Any sticker','Any agent','Any case or capsule']);
 for(const {target,label} of broadTargets){
  const stored=target.kind==='category'?row('category',target.category):row('any');
  assert.deepEqual(targetOf(stored),target,label);
  assert.ok(sameTarget(targetOf(stored),target),'its chip shows as selected when editing: '+label);
 }
 assert.deepEqual([targetName(row('any')),targetName(row('category','knife')),targetName(row('category','smg')),targetName(row('category','musickit'))],['Any item','Any knife','Any SMG','Any music kit']);
});

test('editing a request never changes its category (an "Any rifle" stays a rifle request)',()=>{
 for(const category of ['rifle','pistol','sniper','smg','shotgun','machinegun','equipment','graffiti','other'] as const){
  const t=targetOf(row('category',category));
  assert.deepEqual(t,{kind:'category',category});
  assert.ok(!broadTargets.some(x=>sameTarget(x.target,t)),'no chip is falsely selected for '+category);
 }
 // Before S24-A every non-glove category was silently saved back as knife.
 assert.notDeepEqual(targetOf(row('category','rifle')),{kind:'category',category:'knife'});
 assert.deepEqual(targetOf(row('skin',null,'AK-47 | Redline')),{kind:'skin',title:'AK-47 | Redline'});
 assert.deepEqual(targetOf(row('category','sword')),{kind:'any'},'an unknown category is not mapped to knife or glove');
});

test('sameTarget compares meaning, not object shape',()=>{
 const k:Target={kind:'category',category:'knife'},g:Target={kind:'category',category:'glove'};
 assert.ok(sameTarget(k,{category:'knife',kind:'category'} as Target));
 assert.ok(!sameTarget(k,g));
 assert.ok(!sameTarget({kind:'any'},k));
 assert.ok(sameTarget({kind:'skin',title:'A'},{kind:'skin',title:'A'})&&!sameTarget({kind:'skin',title:'A'},{kind:'skin',title:'B'}));
});

test('my request → a match: I offer the request items that are still available and receive only that listing',()=>{
 const inventory=[item('a-knife','Karambit | Tiger Tooth',121400),item('a-gloves','Sport Gloves | Vice',118800,{tradable:false}),item('a-vulcan','AK-47 | Vulcan',18650,{reserved:true})];
 const p=ownMatchPrefill({id:'b-gloves',owner_id:'bob',owner_name:'Bob'},['a-knife','a-gloves','a-vulcan'],inventory);
 assert.deepEqual(p,{recipientId:'bob',recipientName:'Bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
});

test('their "Any knife" request → my inventory: the fulfilling item closest in value is preloaded, and I receive all they offered',()=>{
 const inventory=[item('a-knife','Karambit | Tiger Tooth',121400),item('a-knife-2','Bowie Knife | Fade',40000),item('a-knife-3','Talon Knife | Fade',300000,{reserved:true}),item('a-vulcan','AK-47 | Vulcan',18650)];
 const r={owner_id:'bob',owner_name:'Bob',canFulfill:true,fulfillAssetIds:['a-knife','a-knife-2','a-knife-3'],offeredAssets:[item('b-gloves','Sport Gloves | Vice',118800)]};
 const {canFulfill,prefill}=communityPrefill(r,inventory);
 assert.equal(canFulfill,true);
 assert.deepEqual(prefill,{recipientId:'bob',recipientName:'Bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
 assert.deepEqual(fulfilCandidates(inventory,r.fulfillAssetIds,r.offeredAssets).map(x=>x.id),['a-knife','a-knife-2'],'reserved items and items the API did not match are never preloaded');
});

test('community prefill without prices, without a fulfilling item, or with unavailable offered items',()=>{
 const inventory=[item('a-z','Zeus | Olympus',0,{price_known:false}),item('a-b','Bayonet | Night',50000)];
 const unpriced={owner_id:'bob',owner_name:'Bob',canFulfill:true,fulfillAssetIds:['a-z','a-b'],offeredAssets:[item('b-x','Unpriced Gloves',0,{price_known:false})]};
 assert.deepEqual(communityPrefill(unpriced,inventory).prefill.offeredAssetIds,['a-b'],'without a total, candidates are ordered by title');
 const none=communityPrefill({...unpriced,fulfillAssetIds:[]},inventory);
 assert.deepEqual([none.canFulfill,none.prefill.offeredAssetIds,none.prefill.requestedAssetIds],[false,[],['b-x']],'I can still open a draft asking for their items');
 assert.equal(communityPrefill({...unpriced,offerUnavailable:true},inventory).canFulfill,false);
 assert.equal(communityPrefill({...unpriced,canFulfill:false},inventory).prefill.offeredAssetIds.length,0,'the API verdict wins');
});

test('S24-B: every Doppler phase is its own option in "Skin I want"; no separate phase field',async()=>{
 const {skinOptions,skinLabel,phasesOf}=await import('../app/request-target');
 const opts=skinOptions([{catalog_key:'m9',title:'★ M9 Bayonet | Doppler',category:'knife'},{catalog_key:'g',title:'Glock-18 | Gamma Doppler',category:'pistol'},{catalog_key:'ak',title:'AK-47 | Redline',category:'rifle'}]);
 assert.deepEqual(opts.filter(o=>o.key.startsWith('m9')).map(o=>o.label),['★ M9 Bayonet | Doppler (any phase)','★ M9 Bayonet | Doppler (Phase 1)','★ M9 Bayonet | Doppler (Phase 2)','★ M9 Bayonet | Doppler (Phase 3)','★ M9 Bayonet | Doppler (Phase 4)','★ M9 Bayonet | Doppler (Ruby)','★ M9 Bayonet | Doppler (Sapphire)','★ M9 Bayonet | Doppler (Black Pearl)']);
 assert.deepEqual(opts.find(o=>o.label==='Glock-18 | Gamma Doppler (Emerald)'),{key:'g#Emerald',title:'Glock-18 | Gamma Doppler',phase:'Emerald',label:'Glock-18 | Gamma Doppler (Emerald)',category:'pistol',icon:null});
 assert.deepEqual(opts.filter(o=>o.key==='ak').map(o=>[o.label,o.phase]),[['AK-47 | Redline',null]],'non-Doppler skins are listed once');
 assert.equal(skinLabel('★ M9 Bayonet | Doppler','Phase 2'),'★ M9 Bayonet | Doppler (Phase 2)','an edited request shows its phase in the box');
 assert.deepEqual(phasesOf('★ Butterfly Knife | Gamma Doppler'),['Phase 1','Phase 2','Phase 3','Phase 4','Emerald']);
});

test('S24-C: answering an open request offers your matching skin and leaves what you ask in return open',async()=>{
 const {communityPrefill}=await import('../app/request-target');
 const mine={id:'k1',owner_id:'me',title:'★ Karambit | Fade',category:'knife',price_minor:90000,price_known:true,tradable:true,listed:false};
 const r={owner_id:'bob',owner_name:'Bob',canFulfill:true,offerUnavailable:false,fulfillAssetIds:['k1'],offeredAssets:[]};
 assert.deepEqual(communityPrefill(r,[mine as never]),{canFulfill:true,prefill:{recipientId:'bob',recipientName:'Bob',offeredAssetIds:['k1'],requestedAssetIds:[]}});
});

test('S24-E: Community requests filter by "I can fulfill", wanted type and a searched skin or trader',async()=>{
 const {filterCommunity}=await import('../app/request-target');
 const row=(id:string,extra:object)=>({id,canFulfill:false,target_kind:'skin',target_category:null as string|null,target_title:null as string|null,owner_name:'Bob',offeredAssets:[] as {title:string}[],...extra});
 const rows=[row('a',{target_title:'AK-47 | Redline',target_category:'rifle',canFulfill:true}),row('b',{target_kind:'category',target_category:'knife'}),row('c',{target_title:'AWP | Asiimov',target_category:'sniper',owner_name:'Carol',offeredAssets:[{title:'M4A4 | Howl'}]})];
 const has=(q:string,t:string)=>t.toLowerCase().includes(q.toLowerCase());
 const ids=(f:object)=>filterCommunity(rows,{query:'',canFulfillOnly:false,category:'all',...f},has,r=>r.target_title??'Any '+r.target_category).map(r=>r.id);
 assert.deepEqual(ids({}),['a','b','c']);
 assert.deepEqual(ids({canFulfillOnly:true}),['a']);
 assert.deepEqual(ids({category:'knife'}),['b']);
 assert.deepEqual(ids({query:'redline'}),['a']);
 assert.deepEqual(ids({query:'carol'}),['c'],'the trader');
 assert.deepEqual(ids({query:'howl'}),['c'],'what they offer');
});
