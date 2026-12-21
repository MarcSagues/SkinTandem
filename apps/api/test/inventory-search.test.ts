import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, migrate } from '../src/db.ts';
import { InventorySyncService } from '../src/inventory-sync.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { MarketplaceService } from '../src/service.ts';

const ACTOR = 'fixture-owner', STEAM_ID = '76561198000000001';

test('a tradable B the Monster remains discoverable without a price even at the end of a public snapshot',async()=>{
  const config = { demo: true, seed: false, dataDir: 'memory://' };
  const db = await connectDb(config);
  try {
    await migrate(db, config);
    await db.query('INSERT INTO users(id,steam_id,display_name,identity_verified) VALUES($1,$2,$3,true)', [ACTOR, STEAM_ID, 'Synthetic owner']);
    await db.query("INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES($1,'39734273','YQ==.YQ==.YQ==',1,$2)", [ACTOR, STEAM_ID]);
    // Synthetic visibility gap. The last asset has no price, float or thumbnail.
    const assets=Array.from({length:171},(_,i)=>({appid:730,contextid:'2',assetid:String(i+1),classid:i===170?'3':i<142?'1':'2',instanceid:'0',amount:'1'}));
    const desc=(classid:string,name:string,tradable:number)=>({appid:730,classid,instanceid:'0',market_hash_name:name,tradable,
      tags:[{category:'Type',internal_name:'CSGO_Type_Rifle'},{category:'Exterior',internal_name:'WearCategory2'}]});
    const body=JSON.stringify({success:1,total_inventory_count:174,assets,descriptions:[
      desc('1','M4A4 | Example (Field-Tested)',1),desc('2','AK-47 | Other (Field-Tested)',0),
      desc('3','AK-47 | B the Monster (Field-Tested)',1)]});
    const sync=new InventorySyncService(db,new SteamInventoryClient(async()=>({status:200,headers:{get:()=>null},text:async()=>body})),{cooldownSeconds:0,rateLimitedCooldownSeconds:0});
    const result=await sync.sync(ACTOR);
    assert.equal(result.result,'OK');
    assert.equal(result.itemCount,143);
    assert.equal(result.notTradableCount,28);
    assert.ok('notVisibleCount' in result && result.notVisibleCount===3);
    const market=new MarketplaceService(db);
    const inventory=await market.inventory(ACTOR);
    assert.equal(inventory.length,143);
    const matches=inventory.filter(x=>x.title==='AK-47 | B the Monster');
    assert.equal(matches.length,1);
    assert.equal(matches[0]!.tradable,true);
    assert.equal(matches[0]!.price_known,false);
    for(const query of ['monster','ak47 b the monster']){
      assert.deepEqual((await market.catalog(query)).map(x=>x.title),['AK-47 | B the Monster'],query);
    }
  }finally{await db.close()}
});
