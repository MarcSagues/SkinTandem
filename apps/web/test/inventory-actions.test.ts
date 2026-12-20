// S10-C: one inventory action instead of «Sync with Steam» + «Refresh inventory».
import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Components import CSS, which Node cannot load. tsx runs this test as CommonJS, so stub .css in the CJS
// extension registry for this test process only.
(Module as unknown as {_extensions:Record<string,()=>void>})._extensions['.css']=()=>{};
// pnpm test:web compiles with the root tsconfig (classic JSX).
(globalThis as {React?:typeof React}).React=React;
const modules=Promise.all([import('../app/components/Inventory'),import('../app/mode')]);
const inventoryAction=async(...a:[string,boolean|null])=>(await modules)[0].inventoryAction(...a);

test('Steam mode with sync available: only «Sync with Steam» (it already reloads the inventory)',async()=>{
 assert.equal(await inventoryAction('steam',true),'sync');
});

test('Refresh only when Steam sync is not usable: demo mode, no Trade URL or status unavailable',async()=>{
 assert.equal(await inventoryAction('demo',null),'refresh');
 assert.equal(await inventoryAction('demo',true),'refresh');
 assert.equal(await inventoryAction('steam',false),'refresh');
});

test('While the Steam status is loading no button flickers in',async()=>{
 assert.equal(await inventoryAction('steam',null),'none');
});

const render=async(mode:'demo'|'steam')=>{const [{default:Inventory},{ModeContext}]=await modules;
 return renderToStaticMarkup(React.createElement(ModeContext.Provider,{value:mode},
  React.createElement(Inventory,{inventory:[],api:async()=>{throw new Error('not called during render')},refresh:async()=>{}})))};

test('rendered page: demo shows one «Refresh inventory»; Steam shows neither button until its status arrives',async()=>{
 const demo=await render('demo');
 assert.equal(demo.match(/Refresh inventory/g)?.length,1);
 assert.doesNotMatch(demo,/Sync with Steam/);
 const steam=await render('steam');
 assert.doesNotMatch(steam,/Refresh inventory/);
});
