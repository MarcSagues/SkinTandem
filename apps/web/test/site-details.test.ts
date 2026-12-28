// S06-F: tab titles, 404s, link previews and self-hosted files.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {isKnownPath,pageTitle} from '../app/routes';
import {DISCORD_URL,discordInvite,siteOrigin} from '../app/site';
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

test('S26-C: public pages are in the map, private ones are not, and every page says its address',async()=>{
 const {default:sitemap}=await import('../app/sitemap'),real=globalThis.fetch;
 // S26-S: with the API down the map still has the fixed pages; with it, one page per skin on offer.
 globalThis.fetch=async()=>new Response(JSON.stringify({items:[{slug:'ak-47-redline'}]}));const withSkins=(await sitemap()).map(x=>new URL(x.url).pathname);
 globalThis.fetch=async()=>{throw Error('down')};const urls=(await sitemap()).map(x=>new URL(x.url).pathname);globalThis.fetch=real;
 assert.deepEqual(urls,['/','/market','/skins','/how-it-works','/privacy','/terms']);assert.deepEqual(withSkins,[...urls,'/skins/ak-47-redline']);
 const r=robots() as {sitemap:string;rules:{allow:string[]}};assert.match(r.sitemap,/\/sitemap\.xml$/);for(const u of urls.slice(1))assert.ok(r.rules.allow.includes(u),u);
 for(const f of ['layout','privacy/page','terms/page','how-it-works/page'])assert.match(readFileSync(new URL('app/'+f+'.tsx',web),'utf8'),/canonical:/,f);
 // The promise made in public is the one the API keeps.
 assert.match(readFileSync(new URL('app/how-it-works/page.tsx',web),'utf8'),/After 24 hours you can cancel[\s\S]*2, 7 and 30 days/);
});

test('S26-K: the texts, the version people accept and what the API does say the same',async()=>{
 const {LEGAL_VERSION,legalDate}=await import('../app/site'),read=(p:string)=>readFileSync(new URL(p,web),'utf8');
 assert.equal(/TERMS_VERSION\s*=\s*'([^']+)'/.exec(read('../../packages/contracts/src/index.ts'))?.[1],LEGAL_VERSION,'change both together: a new version asks everybody again');
 assert.equal(legalDate('es'),'29 de diciembre de 2026');assert.equal(legalDate('en'),'29 December 2026');
 for(const p of ['terms','privacy']){
  const [en,es]=[read(`app/${p}/page.tsx`),read(`app/${p}/es.tsx`)],count=(t:string,tag:string)=>t.split('<'+tag+'>').length;
  for(const tag of ['h2','h3','tr','li'])assert.equal(count(es,tag),count(en,tag),`${p}: as many <${tag}> in both languages`);
  for(const t of [en,es])assert.doesNotMatch(t,/\[[A-ZÁÉÍÓÚÑ ]{4,}\]|\*\*|mailto:/,p+': no gaps to fill, no Markdown left, the address comes from the installation');
 }
 assert.match(read('app/terms/page.tsx'),/18/);assert.match(read('app/terms/page.tsx'),/No penalty|no penalty|applied automatically|by itself/);
});

test('S26-BC: the Discord link is an invitation or nothing',()=>{
 assert.equal(discordInvite('https://discord.gg/Ab-12xyz'),'https://discord.gg/Ab-12xyz');
 for(const bad of ['','http://discord.gg/abc','https://discord.gg/','https://discord.gg.evil.com/abc','https://discord.com/api/webhooks/1/x','https://discord.gg/abc?x=1'])assert.equal(discordInvite(bad),'',bad);
 assert.ok(DISCORD_URL===''||discordInvite(DISCORD_URL)===DISCORD_URL);
});
