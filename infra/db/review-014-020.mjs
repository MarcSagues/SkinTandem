// Run with node --test infra/db/review-014-020.mjs (now through 021, S08-F). Disposable database only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir} from 'node:fs/promises';

test('014 through 022 preserve the view prefix and map applied accessories once',async()=>{
 const db=new PGlite();
 try{
  const dir=new URL('./migrations/',import.meta.url);
  const columns=async()=> (await db.query(`SELECT column_name,udt_name FROM information_schema.columns
   WHERE table_schema='public' AND table_name='valued_inventory_items' ORDER BY ordinal_position`)).rows;
  let previous=[];
  for(const name of (await readdir(dir)).filter(n=>/^0(0[1-9]|1\d|2[0-2])_.*\.sql$/.test(n)).sort()){
   await db.exec(await readFile(new URL(name,dir),'utf8'));
   const n=Number(name.slice(0,3));
   if(n<14)continue;
   const cols=await columns();
   if(n===14)assert.equal(cols.length,32);
   else{
    assert.deepEqual(cols.slice(0,previous.length),previous,name);
    assert.deepEqual(cols.slice(previous.length).map(x=>x.column_name),
     n===16?['price_state','quote_listings']:n===18?['accessory_prices']:n===22?['rarity','rarity_color','collection']:[],name);
   }
   previous=cols;
  }
  const names=async a=>(await db.query('SELECT name FROM accessory_market_names($1::jsonb) ORDER BY name',[JSON.stringify(a)])).rows.map(x=>x.name);
  assert.deepEqual(await names({stickers:[{name:'Foo'},{name:'Foo'},{name:''},{name:'x'.repeat(181)}],
   charms:[{name:'Applied charm'},{name:'Sticker Slab: Foo'},{name:'Bar'}]}),
   ['Charm | Bar','Sticker Slab | Foo','Sticker | Foo']);
  for(const a of [null,{}, {stickers:42,charms:{name:'ignored'}}])assert.deepEqual(await names(a),[]);
 }finally{await db.close()}
});
