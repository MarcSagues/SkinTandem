import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import * as React from 'react';
(Module as unknown as {_extensions:Record<string,()=>void>})._extensions['.css']=()=>{};
(globalThis as {React?:typeof React}).React=React;

test('S10-J: Market filters and sort go to the API, which pages every listing',async()=>{
 const {marketQuery}=await import('../app/components/Market');
 const base={category:'all',query:'',ownOnly:false,accepted:'all',conditions:[] as string[],sort:'value-low' as const};
 assert.equal(marketQuery(base),'/market');
 assert.equal(marketQuery({...base,category:'sticker',query:'  koi holo ',conditions:['FN','MW'],ownOnly:true,accepted:'knife',sort:'best-deal' as never},'48'),
  '/market?category=sticker&q=koi+holo&wear=FN%2CMW&acceptsOwn=true&acceptsCategory=knife&sort=best-deal&cursor=48');
 assert.equal(marketQuery({...base,sort:'newest' as never}),'/market?sort=newest');
 assert.equal(marketQuery({...base,query:'x'.repeat(150)}).length,'/market?q='.length+100,'the query is capped like the API');
});

test('S10-N: weapon, special and the typed filters reach the API; invalid values are not sent',async()=>{
 const {marketQuery,NO_ADVANCED}=await import('../app/components/Market');
 const base={category:'rifle',query:'',ownOnly:false,accepted:'all',conditions:[] as string[],sort:'value-low' as const};
 assert.equal(marketQuery({...base,weapon:'AK-47',special:['stattrak'],advanced:{...NO_ADVANCED,minPrice:'2,50',maxPrice:'100',minFloat:'.07',maxFloat:'0.15',sticker:' koi ',charm:'cat'}}),
  '/market?category=rifle&weapon=AK-47&special=stattrak&minPrice=250&maxPrice=10000&minFloat=0.07&maxFloat=0.15&sticker=koi&charm=cat');
 assert.equal(marketQuery({...base,advanced:{...NO_ADVANCED,minPrice:'abc',maxFloat:'1.5',minFloat:'0'}}),'/market?category=rifle','junk and no-op bounds are dropped');
});

test('S10-R: the top bar always lists every category; cards carry the rarity colour and the wear with phase',async()=>{
 const {topBarCategories,CATEGORY_IDS,inGroup}=await import('../app/categories');
 assert.deepEqual(topBarCategories().flatMap(c=>inGroup(c.id)).sort(),[...CATEGORY_IDS].sort(),'every category is under exactly one tab, whatever the search or filters');
 const {rarityStyle,cardSubtitle}=await import('../app/components/Market');
 assert.deepEqual(rarityStyle({rarity_color:'eb4b4b'}),{'--rarity':'#eb4b4b'});
 assert.equal(rarityStyle({rarity_color:'red;x'}),undefined);
 assert.equal(cardSubtitle({wear:'FN',phase:'Phase 2'}),'Factory New (Phase 2)');
 assert.equal(cardSubtitle({wear:'No wear',rarity:'Remarkable'}),'Remarkable');
});
