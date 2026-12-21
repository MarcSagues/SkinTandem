// S06-F: tab titles, 404s, link previews and self-hosted files.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {isKnownPath,pageTitle} from '../app/routes';
import {siteOrigin} from '../app/site';
import manifest from '../app/manifest';
import robots from '../app/robots';
const web=new URL('../',import.meta.url);

test('only addresses with a screen are served; the rest is a 404',()=>{
 for(const p of ['/','/market','/looking-for','/inventory','/trades','/trades/new','/trades/abc-1','/profile/alice','/settings','/extension','/moderation'])assert.ok(isKnownPath(p),p);
 for(const p of ['/nope','/market/x','/trades/a/b','/profile','/wp-admin','/constructor','/__proto__','/trades/%E0%A4%A'])assert.ok(!isKnownPath(p),p);
});
test('the tab title says the screen and what waits for you',()=>{
 assert.equal(pageTitle({tab:'Trades'},2),'(2) Trades · SkinTandem');
 assert.equal(pageTitle({tab:'Market',profileName:'Alice'},0),'Alice · SkinTandem');
 assert.equal(pageTitle({tab:'Trades',inTrade:true,tradeWith:'Bob'},0),'Trade with Bob · SkinTandem');
});
test('previews use the public origin; icons, fonts and the share image exist',()=>{
 assert.equal(siteOrigin('https://skintandem.example/api/v1'),'https://skintandem.example');
 for(const bad of [undefined,'','/api/v1','http://localhost:4000/api/v1'])assert.equal(siteOrigin(bad),'http://localhost:3000');
 for(const icon of manifest().icons!)assert.ok(existsSync(new URL('public'+icon.src,web)),icon.src);
 for(const f of ['favicon.ico','icon.svg','apple-icon.png','opengraph-image.png','opengraph-image.alt.txt'])assert.ok(existsSync(new URL('app/'+f,web)),f);
 const png=readFileSync(new URL('app/opengraph-image.png',web));assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630]);
 const fonts=[...readFileSync(new URL('app/globals.css',web),'utf8').matchAll(/url\("(\/assets\/fonts\/[^"]+)"\)/g)].map(m=>m[1]!);assert.equal(fonts.length,4);
 assert.ok(fonts.reduce((n,f)=>n+statSync(new URL('public'+f,web)).size,0)<260_000,'fonts stay small');
 assert.ok(([] as string[]).concat((robots().rules as {allow:string[]}).allow).includes('/opengraph-image'));
});
