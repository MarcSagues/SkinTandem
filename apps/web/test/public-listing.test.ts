// S20-E: what a pasted link of a listing shows, and the visitor's Market.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {drawable,listingImage,listingPreview,rarityHex,readListing} from '../app/public-listing';
const base={listing_id:'l1',title:'★ Karambit | Fade',wear:'FN',phase:null,float:'0.0123456',price_minor:285712,price_known:true};
test('a listing link describes the skin, and never shows a missing price as zero',()=>{
 const p=listingPreview(base);
 assert.equal(p.title,'★ Karambit | Fade');
 assert.equal(p.description,'Factory New, Float 0.0123. Estimated €2,857.12. Offer your skins for it on SkinTandem. No fees.');
 const none=listingPreview({...base,wear:'No wear',float:null,price_minor:0,price_known:false});
 assert.equal(none.price,null);assert.equal(none.description,'Offer your skins for it on SkinTandem. No fees.');
});
test('the share picture only draws letters its font has, and only loads images from Steam',()=>{
 assert.equal(drawable('★ StatTrak™ Karambit | Fade'),'StatTrak™ Karambit | Fade');
 assert.equal(drawable('M4A4 | 龍王 (Dragon King)'),'M4A4 | (Dragon King)');
 assert.equal(listingImage({...base,icon_path:'../../evil'}),null);
 assert.match(listingImage({...base,icon_path:'abc_-9'})!,/^https:\/\/community\.cloudflare\.steamstatic\.com\/economy\/image\/abc_-9\//);
 assert.equal(rarityHex({...base,rarity_color:'red;}'}),'#5a5952');
});
test('a bad id never reaches the API, and an API failure keeps the general description',async()=>{
 const real=globalThis.fetch;let calls=0;
 try{globalThis.fetch=(async()=>{calls++;throw Error('down')}) as typeof fetch;
  assert.equal(await readListing('../me'),null);assert.equal(calls,0);assert.equal(await readListing('l1'),null);assert.equal(calls,1);
 }finally{globalThis.fetch=real}
});
test('a visitor browses the Market; every other screen still asks to sign in',()=>{
 const page=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8'),guest=readFileSync(new URL('../app/components/GuestMarket.tsx',import.meta.url),'utf8');
 assert.match(page,/if\(onMarket\(\)\)return <GuestMarket/);assert.match(page,/onMarket=\(\)=>\/\^\\\/market/);
 assert.match(guest,/credentials:'omit'/);assert.match(guest,/'\/public'\+path/);
});
