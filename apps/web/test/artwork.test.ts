// S10-A: applied-artwork strip. Fictional data only; real placement on the weapon is not certified.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as React from 'react';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ItemDetails} from '../app/api-types';

// pnpm test:web runs tsx with the root tsconfig (classic JSX); the web app compiles with react-jsx.
// Expose React for the classic transform instead of changing a shared tsconfig.
(globalThis as {React?:typeof React}).React=React;
const artwork=import('../app/components/ItemPreview');

const icon=(t:string)=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"><text>${t}</text></svg>`);
const html=async(item:ItemDetails)=>renderToStaticMarkup(createElement((await artwork).Artwork,{item}));
const labels=(markup:string)=>[...markup.matchAll(/aria-label="([^"]+)"/g)].map(m=>m[1]!.replace(/&amp;/g,'&'));

test('four repeated stickers and a charm: every copy is shown, the charm on its own row, and the row knows its size',async()=>{
 const holo={name:'Fictional Holo',icon:icon('FH')};
 const markup=await html({stickers:Array(4).fill('Fictional Holo'),attachments:{stickers:Array(4).fill(holo),charms:[{name:'Fictional Charm',icon:icon('FC')}]}});
 assert.deepEqual(labels(markup),['Charm · Fictional Charm',...Array(4).fill('Sticker · Fictional Holo')]);
 assert.match(markup,/style="--decals:4"/);
 assert.equal((markup.match(/<img /g)??[]).length,5);
});

test('five stickers: the row is sized for five; a sticker without artwork falls back to initials, never a broken image',async()=>{
 const names=['Fictional Alpha','Fictional Bravo','Fictional Charlie','Fictional Delta','Fictional Echo'];
 const markup=await html({stickers:names,attachments:{stickers:names.map((name,i)=>({name,icon:i<4?icon(name):null})),charms:[]}});
 assert.deepEqual(labels(markup),names.map(n=>'Sticker · '+n));
 assert.match(markup,/style="--decals:5"/);
 assert.equal((markup.match(/<img /g)??[]).length,4);
 assert.match(markup,/>FI<\/span>/);
});

test('a sticker icon is only used when it belongs to the same sticker name at that position',async()=>{
 const markup=await html({stickers:['Fictional Alpha','Fictional Bravo'],attachments:{stickers:[{name:'Fictional Bravo',icon:icon('B')},{name:'Fictional Bravo',icon:icon('B')}],charms:[]}});
 assert.equal((markup.match(/<img /g)??[]).length,1,'mismatched first icon is not borrowed');
 assert.match(markup,/>FI<\/span>/);
});

test('no accessories: nothing is rendered, so the card and the inspect button keep their normal layout',async()=>{
 assert.equal(await html({stickers:null,attachments:null}),'');
 assert.equal(await html({stickers:[],attachments:{stickers:[],charms:[]}}),'');
});

test('CSS reserves room for the inspect and zoom buttons for any sticker count',()=>{
 const css=readFileSync(new URL('../app/components/market-inventory.css',import.meta.url),'utf8');
 // Card: decals share 100cqw minus the 7px inset + 34px inspect button + gap; never wider than the original clamp.
 assert.match(css,/\.st-decal\{[^}]*width:min\(clamp\(16px,16cqw,31px\),calc\(\(100cqw - 52px\) \/ var\(--decals,1\)\)\)/);
 // Inspector stage: same rule around the 34px zoom button, 12px artwork inset.
 assert.match(css,/\.st-stage \.st-decal\{width:min\(clamp\(28px,10cqw,54px\),calc\(\(100cqw - 60px\) \/ var\(--decals,1\)\)\)\}/);
 assert.match(css,/\.st-preview,\.st-stage button\{position:absolute;bottom:7px;right:7px;[^}]*width:34px;height:34px/);
 // While zoomed the artwork steps aside and the zoom button stays reachable.
 assert.match(css,/\.st-stage\.is-zoomed \.st-artwork\{display:none\}/);
});
