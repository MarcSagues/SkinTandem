// S15-B: the site's half of the optional browser extension. The fragment must match apps/extension/core.js (v1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {handoffFragment,readOfferFragment} from '../app/extension';

test('handoff fragment carries only the trade, its code, the origin and the agreed Steam asset ids', () => {
 const f=handoffFragment({code:'ST-ABCD1234',give:[{assetId:'1000001',title:'Knife'}],receive:[{assetId:'2000001',title:'Gloves – ★'}]},'t-1','https://skintandem-staging.lvh.me');
 assert.match(f,/^#skintandem=[A-Za-z0-9_-]+$/);
 const d=JSON.parse(Buffer.from(f.slice('#skintandem='.length),'base64url').toString('utf8'));
 assert.deepEqual(d,{v:1,trade:'t-1',code:'ST-ABCD1234',origin:'https://skintandem-staging.lvh.me',give:['1000001'],receive:['2000001']});
 assert.doesNotMatch(f,/Knife|Gloves|token/,'titles and the trade token never go into the fragment');
});

test('offer number passed back by the extension: digits only', () => {
 assert.equal(readOfferFragment('#steamOffer=5550001'),'5550001');
 assert.equal(readOfferFragment('#x=1&steamOffer=42'),'42');
 for(const bad of ['', '#steamOffer=', '#steamOffer=0123', '#steamOffer=12a', '#steamOffer=1;2', '#steamOffer=123456789012345678901'])assert.equal(readOfferFragment(bad),null,bad);
});

test('the site and the extension speak the same fragment format', async () => {
 const {readFileSync}=await import('node:fs');const vm=await import('node:vm');
 const box:Record<string,unknown>={atob:(s:string)=>Buffer.from(s,'base64').toString('binary'),escape,decodeURIComponent};
 vm.runInNewContext(readFileSync(new URL('../../extension/core.js',import.meta.url),'utf8'),box);
 const core=box.SkinTandemCore as {parseHandoff:(h:string)=>unknown};
 const f=handoffFragment({code:'ST-ABCD1234',give:[{assetId:'1000001',title:'é'}],receive:[{assetId:'2000001',title:'x'}]},'t-1','http://localhost:3000');
 assert.deepEqual(JSON.parse(JSON.stringify(core.parseHandoff(f))),{v:1,trade:'t-1',code:'ST-ABCD1234',origin:'http://localhost:3000',give:['1000001'],receive:['2000001']});
});

test('S23-F: the extension is only offered where browsers have extensions',async()=>{
 const {canHaveExtension}=await import('../app/extension');
 assert.equal(canHaveExtension('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36'),true);
 for(const agent of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1 SkinTandemApp/1.0.0','Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36'])assert.equal(canHaveExtension(agent),false);
});

test('S26-H: an extension that lost its mark on <html> is still recognised by its answer',async()=>{
 const {extensionSeen,installedText}=await import('../app/extension');
 assert.equal(extensionSeen(null,null,false),null,'nothing yet');
 assert.equal(extensionSeen(null,'0.5.0',false),'0.5.0');
 assert.equal(extensionSeen('0.5.0',null,false),'0.5.0','React rebuilt the page and dropped the mark');
 const only=extensionSeen(null,null,true);assert.ok(only,'it answered');assert.equal(installedText(only!),'Installed');
 assert.equal(extensionSeen(only,'0.5.0',true),'0.5.0','the version when it is known');
});
