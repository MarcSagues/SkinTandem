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
