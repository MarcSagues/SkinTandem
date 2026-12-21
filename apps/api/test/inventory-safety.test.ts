import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb,migrate,type Database } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { MarketplaceService } from '../src/service.ts';
import { ApiError } from '../src/errors.ts';
import { SteamInventoryClient,type InventoryFetch } from '../../../packages/steam-adapter/src/inventory.ts';

// Synthetic DB identities and responses only. No account is verified/contacted
// on Steam; this fixture tests transaction behavior with the internal service.
const ACTOR='fixture-owner',OTHER='fixture-counterparty',ID='76561198000000001';
const response=(assetIds:string[],total=assetIds.length)=>JSON.stringify({
  success:1,total_inventory_count:total,
  assets:assetIds.map(assetid=>({appid:730,contextid:'2',assetid,classid:'1',instanceid:'0',amount:'1'})),
  descriptions:assetIds.length?[{appid:730,classid:'1',instanceid:'0',tradable:1,market_hash_name:'AK-47 | Redline (Field-Tested)',tags:[{category:'Type',internal_name:'CSGO_Type_Rifle'},{category:'Exterior',internal_name:'WearCategory2'}]}]:[]
});
const fake=(status:number,body:string)=>({status,headers:{get:()=>null},text:async()=>body});
const opts={cooldownSeconds:0,rateLimitedCooldownSeconds:0};
async function fixture(fn:(db:Database)=>Promise<void>){
 const config={demo:true,seed:false,dataDir:'memory://'};
 const db=await connectDb(config);
 try{
  await migrate(db,config);
  await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true),($4,NULL,$5,false)',[ACTOR,ID,'Synthetic owner',OTHER,'Synthetic counterparty']);
  await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2),($3,'123','YQ==.YQ==.YQ==',1,NULL)",[ACTOR,ID,OTHER]);
  await fn(db);
 }finally{await db.close()}
}
const code=(name:string)=>(e:unknown)=>e instanceof ApiError&&e.code===name;

test('incomplete or private refresh preserves DB snapshot but hides stale inventory from community and listing commands',()=>fixture(async db=>{
 let reply=fake(200,response(['101','102']));
 const client=new SteamInventoryClient(async()=>reply);
 const sync=new InventorySyncService(db,client,opts),market=new MarketplaceService(db);
 assert.deepEqual(await sync.sync(ACTOR),{result:'OK',itemCount:2,removedCount:0,notTradableCount:0, notVisibleCount: 0});
 const [first,second]=await market.inventory(ACTOR);
 assert(first?.tradable&&second?.tradable);
 assert.equal(first?.price_known,false);
 await market.createListing(ACTOR,{assetId:String(first.id),wants:{kind:'open'}});
 assert.equal((await market.market(OTHER)).length,1);
 reply=fake(200,response([],2)); // positive total but empty response: unsafe, not a valid observation
 assert.equal((await sync.sync(ACTOR)).result,'UNAVAILABLE');
 assert.equal((await db.query("SELECT id FROM inventory_items WHERE owner_id=$1 AND tradable AND removed_at IS NULL",[ACTOR])).length,2);
 assert.equal((await market.market(OTHER)).length,0);
 assert.equal((await market.traderInventory(OTHER,ACTOR)).length,0);
 assert.equal((await market.traderProfile(ACTOR) as Record<string,unknown>).listed_count,0);
 assert((await market.inventory(ACTOR)).every(x=>x.tradable===false&&x.sync_required===true));
 await assert.rejects(market.createListing(ACTOR,{assetId:String(second.id),wants:{kind:'open'}}),code('ASSET_UNAVAILABLE'));
 reply=fake(403,'null');
 assert.equal((await sync.sync(ACTOR)).result,'PRIVATE');
 assert.equal((await sync.status(ACTOR)).inventoryVisibility,'NOT_PUBLIC');
 assert.equal((await market.inventory(ACTOR)).length,2);
 reply=fake(200,response(['101','102']));
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 assert.equal((await market.market(OTHER)).length,1);
 await db.query("UPDATE steam_inventory_sync SET last_success_at=now()-interval '25 hours' WHERE user_id=$1",[ACTOR]);
 assert.equal((await market.market(OTHER)).length,0);
 assert.equal((await sync.status(ACTOR)).fresh,false);
}));

test('active lease is shared by sync instances, and an expired response cannot overwrite a newer completed snapshot',()=>fixture(async db=>{
 let release!:()=>void,started!:()=>void;
 const startedPromise=new Promise<void>(r=>{started=r}),gate=new Promise<void>(r=>{release=r});
 const slow:InventoryFetch=async()=>{started();await gate;return fake(200,response(['101']))};
 const oldSync=new InventorySyncService(db,new SteamInventoryClient(slow),opts);
 const newest=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,response(['202']))),opts);
 const pending=oldSync.sync(ACTOR);
 // Attach rejection handler immediately, even while the first response waits.
 const rejected=assert.rejects(pending,code('SYNC_SUPERSEDED'));
 await startedPromise;
 try{
  assert.equal((await newest.status(ACTOR)).inProgress,true);
  await assert.rejects(newest.sync(ACTOR),code('SYNC_COOLDOWN'));
  await db.query("UPDATE steam_inventory_sync SET lease_until=now()-interval '1 second' WHERE user_id=$1",[ACTOR]);
  assert.equal((await newest.sync(ACTOR)).result,'OK');
 }finally{release()}
 await rejected;
 assert.deepEqual((await db.query<{steam_asset_id:string}>('SELECT steam_asset_id FROM inventory_items WHERE owner_id=$1',[ACTOR])).map(x=>x.steam_asset_id),['202']);
 assert.equal((await newest.status(ACTOR)).inProgress,false);
}));

test('binding changes during fetch cannot commit inventory or mark it publicly visible',()=>fixture(async db=>{
 const client=new SteamInventoryClient(async()=>{
  await db.query('UPDATE steam_trading_setup SET bound_steam_id=NULL WHERE user_id=$1',[ACTOR]);
  return fake(200,response(['101']));
 });
 const sync=new InventorySyncService(db,client,opts);
 assert.equal((await sync.sync(ACTOR)).result,'UNAVAILABLE');
 assert.equal((await db.query('SELECT id FROM inventory_items WHERE owner_id=$1',[ACTOR])).length,0);
 assert.equal((await sync.status(ACTOR)).inventoryVisibility,'UNKNOWN');
 assert.equal((await sync.status(ACTOR)).available,false);
}));

test('trade summary preserves unknown snapshot prices while keeping known side estimates',()=>fixture(async db=>{
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,response(['101']))),opts);
 const market=new MarketplaceService(db);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const [imported]=await market.inventory(ACTOR);
 assert(imported);
 await market.createListing(ACTOR,{assetId:String(imported.id),wants:{kind:'open'}});
 assert.equal((await market.traderProfile(ACTOR)).listed_estimate_minor,null);
 await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,tradable,source,sampled_at) VALUES('fixture-known',$1,'ak47-vulcan','AK-47 | Vulcan','rifle','FT',0.2,18650,true,'demo',now())",[OTHER]);
 const trade=await market.send(ACTOR,{recipientId:OTHER,offeredAssetIds:[String(imported.id)],requestedAssetIds:['fixture-known']});
 const [summary]=await market.listTrades(ACTOR);
 assert.equal(summary?.id,trade.id);
 assert.equal(summary?.offered_minor,null);
 assert.equal(summary?.requested_minor,'18650');
}));

test('exact catalog prices propagate to market and immutable trade snapshots without altering ownership',()=>fixture(async db=>{
 const {CatalogRefreshService}=await import('../src/pricing/refresh.ts');
 const {SkinportCatalogClient}=await import('../../../packages/pricing/src/skinport.ts');
 const priceRow=(price:number)=>({market_hash_name:'AK-47 | Redline (Field-Tested)',version:null,currency:'EUR',median_price:price,quantity:9,updated_at:Math.floor(Date.now()/1000)});
 let price=60,code=200;
 const refresher=new CatalogRefreshService(db,new SkinportCatalogClient(async()=>new Response(code===200?JSON.stringify([priceRow(price)]):null,{status:code})));
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,response(['101']))),opts);
 const market=new MarketplaceService(db);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const [initial]=await market.inventory(ACTOR);assert(initial);assert.equal(initial.price_known,false);
 assert.equal(await refresher.refresh(),'OK');
 assert.equal(await refresher.refresh(),'COOLDOWN');
 const pricing=(await sync.status(ACTOR)).pricing;assert.equal(pricing?.result,'OK');assert.equal(pricing?.fresh,true);assert.equal(pricing?.quoteCount,1);
 const [asset]=await market.inventory(ACTOR);assert(asset);assert.equal(asset.price_minor,6000);assert.equal(asset.price_source,'Skinport (listing median)');
 await market.createListing(ACTOR,{assetId:String(asset.id),wants:{kind:'open'}});
 assert.equal((await market.market(OTHER))[0]?.price_minor,6000);
 assert.equal((await market.traderProfile(ACTOR)).listed_estimate_minor,6000);
 await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,tradable,source,sampled_at) VALUES('fixture-known',$1,'ak47-vulcan','AK-47 | Vulcan','rifle','FT',0.2,18650,true,'demo',now())",[OTHER]);
 await market.createListing(OTHER,{assetId:'fixture-known',wants:{kind:'range',minMinor:5000,maxMinor:6500}});
 await market.createRequest(ACTOR,{target:{kind:'any'},offeredAssetIds:[String(asset.id)],wear:null,phase:null,maxFloat:1,tolerance:10});
 const [req]=await market.requests(ACTOR);assert(req);
 const matches=await market.matches(ACTOR,String(req.id));
 assert.equal(matches.offeredValueMinor,6000);
 assert.equal(matches.nearMatches[0]?.twoWayMatch,true);
 const trade=await market.send(ACTOR,{recipientId:OTHER,offeredAssetIds:[String(asset.id)],requestedAssetIds:['fixture-known']});
 const snap=(await market.detail(ACTOR,trade.id)).history.find(x=>x.asset_id===asset.id);
 assert.equal(snap?.snapshot_price_minor,6000);assert.equal(snap?.snapshot_price_source,'Skinport (listing median)');
 assert(snap?.snapshot_price_observed_at);
 await db.exec("UPDATE pricing_refresh SET next_attempt_at=now()-interval '1 second'");
 price=72;assert.equal(await refresher.refresh(),'OK');
 assert.equal((await market.inventory(ACTOR))[0]?.price_minor,7200);
 assert.equal((await market.matches(ACTOR,String(req.id))).nearMatches[0]?.twoWayMatch,false);
 assert.equal((await market.listTrades(ACTOR))[0]?.offered_minor,'6000');
 assert.equal((await market.detail(ACTOR,trade.id)).history.find(x=>x.asset_id===asset.id)?.snapshot_price_minor,6000);
 // A provider error preserves the last good quote; stale quotes expire at read time.
 await db.exec("UPDATE pricing_refresh SET next_attempt_at=now()-interval '1 second'");
 code=429;assert.equal(await refresher.refresh(),'RATE_LIMITED');
 assert.equal((await sync.status(ACTOR)).pricing?.result,'RATE_LIMITED');
 assert.equal((await market.inventory(ACTOR))[0]?.price_minor,7200);
 await db.exec("UPDATE skinport_catalog SET observed_at=now()-interval '25 hours'");
 assert.equal((await market.inventory(ACTOR))[0]?.price_known,false);
 assert.equal((await market.traderProfile(ACTOR)).listed_estimate_minor,null);
 const unknown=await market.matches(ACTOR,String(req.id));assert.equal(unknown.valuationUnavailable,true);assert.equal(unknown.matches.length,0);
 assert.equal((await db.query("SELECT price_minor,price_known,tradable FROM inventory_items WHERE owner_id=$1",[ACTOR]))[0]?.price_minor,0);
 assert.equal((await market.inventory(ACTOR))[0]?.tradable,true);
 assert.equal((await market.listTrades(ACTOR))[0]?.offered_minor,'6000');
}));

test('unknown Doppler phases, StatTrak and legacy identity never inherit a different quote',()=>fixture(async db=>{
 await db.query(`INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,phase,price_minor,tradable,source,sampled_at,price_known,steam_asset_id,steam_market_hash_name)
 VALUES('d1',$1,'doppler','Doppler','knife','FN',NULL,NULL,0,true,'steam',now(),false,'501','★ Butterfly Knife | Doppler (Factory New)'),
 ('d2',$1,'doppler','Doppler','knife','FN',NULL,'Phase 2',0,true,'steam',now(),false,'502','★ Butterfly Knife | Doppler (Factory New)'),
 ('st',$1,'redline','Redline','rifle','FT',NULL,NULL,0,true,'steam',now(),false,'503','StatTrak™ AK-47 | Redline (Field-Tested)'),
 ('legacy',$1,'redline','Redline','rifle','FT',NULL,NULL,0,true,'steam',now(),false,'504',NULL)`,[ACTOR]);
 await db.exec(`INSERT INTO skinport_catalog VALUES
 ('★ Butterfly Knife | Doppler (Factory New)','',100000,now(),1),
 ('★ Butterfly Knife | Doppler (Factory New)','Phase 2',220000,now(),1),
 ('AK-47 | Redline (Field-Tested)','',4200,now(),9)`);
 const valued=await db.query("SELECT id,price_known,price_minor FROM valued_inventory_items WHERE owner_id=$1 ORDER BY id",[ACTOR]);
 assert.deepEqual(valued,[{id:'d1',price_known:false,price_minor:0},{id:'d2',price_known:true,price_minor:220000},{id:'legacy',price_known:false,price_minor:0},{id:'st',price_known:false,price_minor:0}]);
}));

test('catalog lease prevents concurrent refreshes and stale writers from replacing newer data',()=>fixture(async db=>{
 const {CatalogRefreshService}=await import('../src/pricing/refresh.ts');
 const quote=(priceMinor:number)=>({marketHashName:'AK-47 | Redline (Field-Tested)',variant:'',priceMinor,observedAt:new Date().toISOString(),quantity:2});
 let release!:()=>void,started!:()=>void;const gate=new Promise<void>(r=>release=r),entered=new Promise<void>(r=>started=r);
 const slow=new CatalogRefreshService(db,{fetchCatalog:async()=>{started();await gate;return {kind:'OK',quotes:[quote(100)]}}});
 const fast=new CatalogRefreshService(db,{fetchCatalog:async()=>({kind:'OK',quotes:[quote(200)]})});
 const old=slow.refresh();await entered;
 try{assert.equal(await fast.refresh(),'COOLDOWN');await db.exec("UPDATE pricing_refresh SET next_attempt_at=now()-interval '1 second',lease_until=now()-interval '1 second'");assert.equal(await fast.refresh(),'OK')}finally{release()}
 assert.equal(await old,'SUPERSEDED');
 assert.equal((await db.query('SELECT price_minor FROM skinport_catalog'))[0]?.price_minor,200);
}));

test('Steam float and seed are asset-specific and revision snapshots retain observed item metadata',()=>fixture(async db=>{
 const body=JSON.parse(response(['101','102']));
 body.asset_properties=['101','102'].map((assetid,i)=>({appid:730,contextid:'2',assetid,asset_properties:[{propertyid:2,float_value:i===0?'0.234567890123':'0.345678901234'},{propertyid:1,int_value:i+123}]}));
 let reply=JSON.stringify(body);
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,reply)),opts),market=new MarketplaceService(db);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const items=await market.inventory(ACTOR);
 assert.equal(items.length,2);assert.equal(items[0]!.float,.234567890123);assert.equal(items[0]!.paint_seed,123);assert.equal(items[1]!.paint_seed,124);assert.equal(items[0]!.float_source,'steam');
 await market.createListing(ACTOR,{assetId:String(items[0]!.id),wants:{kind:'open'}});
 assert.equal((await market.market(OTHER))[0]!.paint_seed,123);
 await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,tradable,source,sampled_at) VALUES('fixture-known',$1,'ak47-vulcan','AK-47 | Vulcan','rifle','FT',0.2,18650,true,'demo',now())",[OTHER]);
 const trade=await market.send(ACTOR,{recipientId:OTHER,offeredAssetIds:[String(items[0]!.id)],requestedAssetIds:['fixture-known']});
 const snap=(await market.detail(ACTOR,trade.id)).history.find(x=>x.asset_id===items[0]!.id)!;
 assert.equal(snap.snapshot_float,.234567890123);assert.equal(snap.snapshot_paint_seed,123);assert.equal(snap.snapshot_float_source,'steam');
 reply=response(['101','102']);assert.equal((await sync.sync(ACTOR)).result,'OK');
 assert.equal((await market.inventory(ACTOR))[0]!.paint_seed,123);
 body.asset_properties[0].asset_properties[1].int_value=999;reply=JSON.stringify(body);
 assert.equal((await sync.sync(ACTOR)).result,'UNAVAILABLE');
 assert.equal((await market.detail(ACTOR,trade.id)).history.find(x=>x.asset_id===items[0]!.id)!.snapshot_paint_seed,123);
}));

test('phase provider is opt-in, quota-gated and never supplies ownership; known phase survives ordinary refresh',()=>fixture(async db=>{
 const {InspectionEnrichment}=await import('../src/inspection-enrichment.ts');
 const {Cs2SpaceInspectionClient}=await import('../../../packages/steam-adapter/src/inspection.ts');
 const body=JSON.parse(response(['101']));
 const hash='★ Butterfly Knife | Doppler (Factory New)';
 body.descriptions[0].market_hash_name=hash;
 body.descriptions[0].tags=[{category:'Type',internal_name:'CSGO_Type_Knife'},{category:'Exterior',internal_name:'WearCategory0'}];
 body.asset_properties=[{appid:730,contextid:'2',assetid:'101',asset_properties:[{propertyid:2,float_value:.026},{propertyid:1,int_value:674}]}];
 let calls=0;
 const provider=new Cs2SpaceInspectionClient('synthetic-key',async()=>{calls++;return new Response(JSON.stringify({steamId:ID,stale:false,cachedAt:new Date().toISOString(),items:[{assetId:'101',marketHashName:hash,amount:1,floatValue:.026,paintSeed:674,paintIndex:415,phase:'Ruby'},{assetId:'999',marketHashName:hash,amount:1,paintIndex:415,phase:'Ruby'}]}))});
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,JSON.stringify(body))),opts,new InspectionEnrichment(db,provider));
 const market=new MarketplaceService(db);
 assert.equal((await sync.sync(ACTOR)).result,'OK');assert.equal(calls,0);
 assert.equal((await market.inventory(ACTOR))[0]!.phase,null);
 await db.query("INSERT INTO skinport_catalog VALUES($1,'',100000,now(),1)",[hash]);
 assert.equal((await market.inventory(ACTOR))[0]!.price_known,false);
 const enriched=await sync.sync(ACTOR,true);assert.equal(enriched.result,'OK');assert.equal('inspectionResult' in enriched&&enriched.inspectionResult,'OK');
 const items=await market.inventory(ACTOR);assert.equal(items.length,1);assert.equal(items[0]!.phase,'Ruby');assert.equal(items[0]!.paint_index,415);assert.equal(items[0]!.finish_source,'cs2-space');assert.equal(calls,1);
 assert.equal(items[0]!.price_known,false);
 await db.query("INSERT INTO skinport_catalog VALUES($1,'Ruby',250000,now(),1)",[hash]);
 assert.equal((await market.inventory(ACTOR))[0]!.price_minor,250000);
 await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,tradable,source,sampled_at) VALUES('fixture-known',$1,'ak47-vulcan','AK-47 | Vulcan','rifle','FT',0.2,18650,true,'demo',now())",[OTHER]);
 const trade=await market.send(ACTOR,{recipientId:OTHER,offeredAssetIds:[String(items[0]!.id)],requestedAssetIds:['fixture-known']});
 const snap=(await market.detail(ACTOR,trade.id)).history.find(x=>x.asset_id===items[0]!.id)!;
 assert.equal(snap.snapshot_phase,'Ruby');assert.equal(snap.snapshot_paint_index,415);assert.equal(snap.snapshot_price_minor,250000);
 const cooldown=await sync.sync(ACTOR,true);assert.equal('inspectionResult' in cooldown&&cooldown.inspectionResult,'COOLDOWN');assert.equal(calls,1);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 assert.equal((await market.inventory(ACTOR))[0]!.phase,'Ruby');assert.equal(calls,1);
}));

test('unverified closure fences an in-flight inventory read and requires a later successful manual sync',()=>fixture(async db=>{
 const fast=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,response(['101','102']))),opts);
 const market=new MarketplaceService(db);
 assert.equal((await fast.sync(ACTOR)).result,'OK');
 const [asset]=await market.inventory(ACTOR);assert(asset);
 await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,tradable,source,sampled_at) VALUES('fixture-known',$1,'ak47-vulcan','AK-47 | Vulcan','rifle','FT',0.2,18650,true,'demo',now())",[OTHER]);
 await market.createListing(ACTOR,{assetId:String(asset.id),wants:{kind:'open'}});
 const trade=await market.send(ACTOR,{recipientId:OTHER,offeredAssetIds:[String(asset.id)],requestedAssetIds:['fixture-known']});
 await market.change(OTHER,trade.id,'accept',1);
 await market.change(ACTOR,trade.id,'link',2,'12345');
 await market.changeClosure(ACTOR,trade.id,'request',3,true);
 let release!:()=>void,started!:()=>void;
 const startedPromise=new Promise<void>(r=>{started=r}),gate=new Promise<void>(r=>{release=r});
 const slow=new InventorySyncService(db,new SteamInventoryClient(async()=>{started();await gate;return fake(200,response(['101','102']))}),opts);
 const inFlight=slow.sync(ACTOR);
 const rejected=assert.rejects(inFlight,code('SYNC_SUPERSEDED'));
 await startedPromise;
 try{
  const closed=await market.changeClosure(OTHER,trade.id,'confirm',4,true);
  assert.equal(closed.status,'CLOSED_UNVERIFIED');
  const status=await fast.status(ACTOR);assert.equal(status.lastResult,'REFRESH_REQUIRED');assert.equal(status.fresh,false);assert.equal(status.inProgress,false);
  assert.equal((await db.query('SELECT * FROM trade_reservations WHERE trade_id=$1',[trade.id])).length,0);
  assert.equal((await market.inventory(ACTOR)).find(x=>x.id===asset.id)?.tradable,false);
  assert.equal((await market.market(OTHER)).length,0);
  await assert.rejects(market.createListing(ACTOR,{assetId:String(asset.id),wants:{kind:'open'}}),code('ASSET_UNAVAILABLE'));
 }finally{release()}
 await rejected;
 assert.equal((await fast.status(ACTOR)).fresh,false);
 assert.equal((await fast.sync(ACTOR)).result,'OK');
 const recovered=(await market.inventory(ACTOR)).find(x=>x.id===asset.id)!;
 assert.equal(recovered.tradable,true);assert.equal(recovered.listed,false);assert.equal(recovered.reserved,false);
 assert.equal((await market.detail(ACTOR,trade.id)).status,'CLOSED_UNVERIFIED');
 await market.createListing(ACTOR,{assetId:String(asset.id),wants:{kind:'open'}});
 assert.equal((await market.market(OTHER)).length,1);
}));

test('valid short public page imports only verified visible items, reports the gap and unlists missing assets without deleting history',()=>fixture(async db=>{
 let reply=fake(200,response(['101','102']));
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>reply),opts),market=new MarketplaceService(db);
 await sync.sync(ACTOR);
 const second=(await market.inventory(ACTOR)).find(x=>x.steam_asset_id==='102');
 assert(second);
 await market.createListing(ACTOR,{assetId:String(second.id),wants:{kind:'open'}});
 assert.equal((await market.market(OTHER)).length,1);
 reply=fake(200,response(['101'],2));
 const result=await sync.sync(ACTOR);
 assert.deepEqual(result,{result:'OK',itemCount:1,removedCount:1,notTradableCount:0,notVisibleCount:1});
 assert.equal((await sync.status(ACTOR)).fresh,true);
 assert.equal((await market.inventory(ACTOR)).length,1);
 assert.equal((await market.market(OTHER)).length,0);
 const [missing]=await db.query<{tradable:boolean;listed:boolean;removed_at:Date|null}>(
   'SELECT tradable,listed,removed_at FROM inventory_items WHERE id=$1',[second.id]);
 assert(missing?.removed_at);
 assert.equal(missing.tradable,false);
 assert.equal(missing.listed,false);
 await assert.rejects(market.createListing(ACTOR,{assetId:String(second.id),wants:{kind:'open'}}),code('ASSET_UNAVAILABLE'));
 // A later valid visibility observation makes the asset available, never relists automatically.
 reply=fake(200,response(['101','102']));
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const restored=(await market.inventory(ACTOR)).find(x=>x.steam_asset_id==='102');
 assert(restored?.tradable);
 assert.equal(restored.listed,false);
}));

test('applied stickers follow the asset, refresh independently and stay immutable on the offer',()=>fixture(async db=>{
 const body=JSON.parse(response(['101']));
 body.descriptions[0].descriptions=[{type:'html',name:'sticker_info',value:'<center><br>Sticker: NiP (Holo), NiP (Holo)</center>'}];
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,JSON.stringify(body))),opts),market=new MarketplaceService(db);
 assert.equal((await sync.status(ACTOR)).pricing,null);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const [skin]=await market.inventory(ACTOR),names=['NiP (Holo)','NiP (Holo)'];
 assert.deepEqual(skin?.stickers,names);assert.equal(skin?.price_known,false);
 const assetId=String(skin!.id);
 await market.createListing(ACTOR,{assetId,wants:{kind:'open'}});
 assert.deepEqual((await market.market(OTHER))[0]?.stickers,names);
 assert.deepEqual((await market.traderInventory(OTHER,ACTOR))[0]?.stickers,names);
 await db.query("INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,tradable,source,sampled_at) VALUES('fixture-known',$1,'ak47-vulcan','AK-47 | Vulcan','rifle','FT',0.2,18650,true,'demo',now())",[OTHER]);
 const t=await market.send(ACTOR,{recipientId:OTHER,offeredAssetIds:[assetId],requestedAssetIds:['fixture-known']});
 body.descriptions[0].descriptions.push({type:'html',name:'keychain_info',value:'<br>Charm: Mini AK'});
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const current=(await market.inventory(ACTOR))[0];
 assert.deepEqual(current?.attachments,{stickers:names.map(name=>({name,icon:null})),charms:[{name:'Mini AK',icon:null}]});
 assert.deepEqual(current?.stickers,names);
 await assert.rejects(market.change(OTHER,t.id,'accept',1),code('STICKERS_CHANGED'));
 body.descriptions[0].descriptions=[];
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 assert.equal((await market.inventory(ACTOR))[0]?.stickers,null);
 assert.deepEqual((await market.detail(OTHER,t.id)).history.find(x=>x.asset_id===assetId)?.snapshot_stickers,names);
 await assert.rejects(market.change(OTHER,t.id,'accept',1),code('STICKERS_CHANGED'));
 assert.equal((await db.query('SELECT * FROM trade_reservations')).length,0);
}));

test('CSFloat uses one quote per exact phase, expires, and Skinport fills in only for the same phase, labelled (ADR-012)',()=>fixture(async db=>{
 const {CSFloatRefresh}=await import('../src/pricing/csfloat.ts');
 const body=JSON.parse(response(['101','102','103']));
 const name='★ Butterfly Knife | Doppler (Factory New)';
 body.descriptions[0].market_hash_name=name;
 body.descriptions[0].tags=[{category:'Type',internal_name:'CSGO_Type_Knife'},{category:'Exterior',internal_name:'WearCategory0'}];
 body.assets[0].paint_index=618;
 body.assets[1].paint_index='618';
 body.assets[2].paint_index=419;
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,JSON.stringify(body))),opts);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const calls:unknown[]=[];
 const service=new CSFloatRefresh(db,{rate:async()=>({date:'2026-12-18',rate:1.2}),quote:async t=>{calls.push(t);return {usd:120000,eur:100000}}});
 assert.equal(await service.refresh(),'OK');
 assert.equal(await service.refresh(),'COOLDOWN');
 assert.deepEqual(calls,[{name,variant:'Phase 2',index:618}]);
 const get=()=>db.query("SELECT phase,price_minor,price_source FROM valued_inventory_items WHERE owner_id=$1 ORDER BY steam_asset_id",[ACTOR]);
 const rows=await get();
 assert.deepEqual(rows.map(x=>x.price_minor),[100000,100000,0]);
 assert.match(String(rows[0]?.price_source),/^CSFloat/);
 await db.query("INSERT INTO skinport_catalog VALUES($1,'Phase 2',250000,now(),1)",[name]);
 // S08-C: a CSFloat estimate is valid for 26 hours and wins while current.
 await db.exec("UPDATE csfloat_quotes SET observed_at=now()-interval '25 hours'");
 assert.equal((await get())[0]?.price_minor,100000);
 // ADR-012 (Marc, 2026-12-21): once it expires, Skinport is the fallback, for the exact same phase only, and says so.
 await db.exec("UPDATE csfloat_quotes SET observed_at=now()-interval '27 hours'");
 const after=await get();
 assert.equal(after[0]?.price_minor,250000);
 assert.match(String(after[0]?.price_source),/^Skinport \(listing median\) · fallback/);
 for(const row of after)if(row.phase!=='Phase 2')assert.equal(row.price_minor,0,'another phase never borrows the Phase 2 price');
}));

test('pricing reports the failing endpoint and only recovers early on the first keyed retry after anonymous denial',()=>fixture(async db=>{
 const {CSFloatRefresh}=await import('../src/pricing/csfloat.ts');
 const {FeedError}=await import('../../../packages/pricing/src/csfloat.ts');
 const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>fake(200,response(['101']))),opts);
 assert.equal((await sync.sync(ACTOR)).result,'OK');
 const rate=async()=>({date:'2026-12-18',rate:1.2});
 const quote=async()=>({usd:1200,eur:1000});
 const deny=async():Promise<never>=>{throw new FeedError('ACCESS_DENIED',1800,403)};
 const keyed=new CSFloatRefresh(db,{hasKey:true,rate,quote});
 assert.equal(await new CSFloatRefresh(db,{rate:deny,quote}).refresh(),'ACCESS_DENIED');
 let info=(await sync.status(ACTOR)).pricing!;
 assert.equal(info.failureStage,'ecb');assert.equal(info.httpStatus,403);assert.equal(info.keyMissing,null);
 assert.equal(await keyed.refresh(),'COOLDOWN');
 await db.exec("UPDATE pricing_refresh SET next_attempt_at=now()");
 const anon=new CSFloatRefresh(db,{rate,quote:deny,hasKey:false});
 assert.equal(await anon.refresh(),'ACCESS_DENIED');
 info=(await sync.status(ACTOR)).pricing!;
 assert.equal(info.failureStage,'csfloat');assert.equal(info.keyMissing,true);
 assert.equal(await anon.refresh(),'COOLDOWN');
 assert.equal(await keyed.refresh(),'OK');
 info=(await sync.status(ACTOR)).pricing!;
 assert.equal(info.failureStage,null);assert.equal(info.keyMissing,null);assert.equal(info.quoteCount,1);
 await db.exec("UPDATE pricing_refresh SET next_attempt_at=now(); UPDATE csfloat_quotes SET observed_at=now()-interval '6 hours 1 minute'");
 assert.equal(await new CSFloatRefresh(db,{hasKey:true,rate,quote:deny}).refresh(),'ACCESS_DENIED');
 assert.equal((await sync.status(ACTOR)).pricing!.keyMissing,false);
 assert.equal(await keyed.refresh(),'COOLDOWN');
}));
