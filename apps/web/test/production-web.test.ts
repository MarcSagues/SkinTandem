// S06-E: content security policy and the single path to the API.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contentSecurityPolicy} from '../app/csp';
import {requestJson,timeoutFor,NETWORK_ERROR} from '../app/http';

test('CSP: scripts need the nonce, no eval or inline scripts in production, only known hosts',()=>{
 const csp=contentSecurityPolicy('abc',false,'https://skintandem.example/api/v1'),script=csp.split('; ').find(x=>x.startsWith('script-src'))!;
 assert.equal(script,"script-src 'self' 'nonce-abc' 'strict-dynamic'");
 assert.match(csp,/connect-src 'self' https:\/\/skintandem\.example(;|$)/);
 for(const d of ["object-src 'none'","base-uri 'none'","frame-ancestors 'none'",'upgrade-insecure-requests'])assert.ok(csp.includes(d),d);
 assert.match(csp,/frame-src https:\/\/skinhub\.gg;/,'S26-AL: only the 3D viewer may be framed');
 assert.doesNotMatch(csp,/localhost|ws:/);
 assert.equal(csp.match(/\*/g)?.length,1,'the only wildcard is Steam\'s image CDN');
 assert.match(contentSecurityPolicy('abc',true),/unsafe-eval/,'development tooling only');
});

test('API calls: readable errors for a dead network, a timeout and an HTML answer from a proxy',async()=>{
 const reply=(status:number,body:string)=>(async()=>new Response(body,{status})) as unknown as typeof fetch;
 assert.deepEqual(await requestJson('/x',{},reply(200,'{"a":1}')),{ok:true,status:200,data:{a:1}});
 const bad=await requestJson('/x',{},reply(502,'<html>Bad gateway</html>'));
 assert.equal(bad.ok,false);assert.match(String(bad.data.message),/restarting or busy/);
 await assert.rejects(requestJson('/x',{},(async()=>{throw new TypeError('Failed to fetch')}) as unknown as typeof fetch),{message:NETWORK_ERROR});
 await assert.rejects(requestJson('/x',{},(async()=>{throw new DOMException('t','TimeoutError')}) as unknown as typeof fetch),/taking too long/);
 assert.ok(timeoutFor('https://x/api/v1/me/inventory/sync','POST')>timeoutFor('https://x/api/v1/me/inventory/sync'),'a sync waits for Steam');
});

test('CSP: every image host the Steam adapter accepts for stickers and charms may load',()=>{
 const img=contentSecurityPolicy('abc',false).split('; ').find(x=>x.startsWith('img-src'))!.split(' ').slice(1);
 const allowed=(host:string)=>img.some(src=>src===`https://${host}`||(src.startsWith('https://*.')&&host.endsWith(src.slice('https://*'.length))));
 for(const sub of ['cdn','shared','community'])for(const cdn of ['','.akamai','.cloudflare','.fastly'])assert.ok(allowed(`${sub}${cdn}.steamstatic.com`),sub+cdn);
 assert.ok(allowed('steamcdn-a.akamaihd.net'));
 assert.ok(!allowed('steamstatic.com.evil.test'));assert.ok(!allowed('evil.test'));
});
test('S26-E: heatmaps are off without a project id, and never open the script policy',()=>{
 const off=contentSecurityPolicy('abc',false),on=contentSecurityPolicy('abc',false,undefined,true),of=(csp:string,k:string)=>csp.split('; ').find(x=>x.startsWith(k));
 assert.doesNotMatch(off,/clarity|bing/);
 assert.match(of(on,'connect-src')!,/https:\/\/\*\.clarity\.ms/);
 assert.equal(of(on,'script-src'),of(off,'script-src'),'only our own script can load it');
 const src=readFileSync(new URL('../app/heatmaps.ts',import.meta.url),'utf8'),layout=readFileSync(new URL('../app/layout.tsx',import.meta.url),'utf8');
 assert.match(src,/answer\(\)!=='yes'/);assert.match(layout,/data-clarity-mask="true"/);
});
