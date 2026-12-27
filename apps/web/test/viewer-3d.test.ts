// S26-AL: SkinHub's 3D viewer inside the inspect dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {viewerURL,viewerEvent} from '../app/preview';
const HEX='0123456789ABCDEF',link='steam://run/730//+csgo_econ_action_preview%20'+HEX;
const q=(u:string|null)=>Object.fromEntries(new URL(u!).searchParams);

test('with an inspect link, the certificate alone names the item',()=>{
 const u=viewerURL({title:'AK-47 | Redline',wear:'FT',inspect_link:link,float:0.2,paint_seed:5});
 assert.equal(new URL(u!).origin+new URL(u!).pathname,'https://skinhub.gg/frame');
 assert.deepEqual(q(u),{i:HEX,hostloading:'1'});
});
test('without it (visitors), the public facts; zero is a value',()=>{
 const u=viewerURL({title:'★ StatTrak™ Karambit | Fade (Factory New)',wear:'FN',float:'0',paint_seed:0,paint_index:38});
 assert.deepEqual(q(u),{hash:'★ Karambit | Fade',paint:'38',float:'0',seed:'0',hostloading:'1'});
 assert.doesNotMatch(u!,/\+/);
 assert.deepEqual(q(viewerURL({title:'Souvenir AWP | Safari Mesh',wear:'BS',inspect_link:'javascript:alert(1)',float:null})),{hash:'AWP | Safari Mesh',hostloading:'1'});
});
test('no 3D when it could show another item',()=>{
 assert.equal(viewerURL({title:'Kilowatt Case',wear:'No wear'}),null);
 assert.equal(viewerURL({title:'Sticker | KOI (Holo)',wear:'No wear',inspect_link:link}),null);
 assert.equal(viewerURL({title:'★ Karambit | Doppler',wear:'FN'}),null,'unknown phase');
 assert.ok(viewerURL({title:'★ Karambit | Doppler',wear:'FN',paint_index:418}));
 assert.equal(viewerURL({title:'★ Karambit',wear:'No wear'}),null);
 assert.ok(viewerURL({title:'★ Karambit',wear:'No wear',inspect_link:link}),'vanilla knives, only with their link');
});
test('messages: an item the viewer could not read is a failure, never its default AK-47',()=>{
 const m=(x:object)=>viewerEvent({channel:'skinhub-viewer',v:2,from:'viewer',...x});
 assert.equal(m({type:'hello',problems:[]}),'hello');
 assert.equal(m({type:'hello',problems:['?hash=x: unknown item']}),'failed');
 assert.equal(m({type:'error',error:{code:'render-failed'}}),'failed');
 assert.equal(m({type:'error',error:{code:'bad-message'}}),null,'a setting it refuses does not hide the skin');
 assert.equal(m({type:'ready'}),'ready');assert.equal(m({type:'resize'}),null);
 for(const x of [null,'x',{type:'ready'},{channel:'skinhub-viewer',from:'host',type:'ready'}])assert.equal(viewerEvent(x),null);
});
test('S26-AP: the dialog opens the weapon in 3D, then the view that was open last; what has no 3D is a photo',async t=>{
 const React=await import('react');(globalThis as {React?:unknown}).React=React;
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {InspectViewer}=await import('../app/components/ItemPreview');
 const html=(item:{title:string;wear:string;inspect_link?:string|null})=>renderToStaticMarkup(React.createElement(InspectViewer,{item,image:'/assets/x.png',close:()=>{}}));
 const ak={title:'AK-47 | Redline',wear:'FT',inspect_link:link},gun=html(ak);
 assert.match(gun,/<iframe[^>]*src="https:\/\/skinhub\.gg\/frame\?i=[0-9A-F]+&amp;hostloading=1&amp;map=Mirage&amp;agent=5036"/);assert.match(gun,/sandbox="[^"]*"/);assert.doesNotMatch(gun,/allow-top-navigation/);
 assert.match(gun,/>Weapon<.*>In hands<.*>Agent</);assert.doesNotMatch(gun,/>Photo</);
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>k.endsWith('.mode')?'hands':null,setItem(){}}});
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete (globalThis as {localStorage?:unknown}).localStorage});
 assert.match(html(ak),/&amp;view=hands/);
 const box=html({title:'Kilowatt Case',wear:'No wear'});assert.doesNotMatch(box,/<iframe/);assert.match(box,/<img/);
});
test('S26-AP: your own gloves bring their float and pattern, and stay chosen',async()=>{
 const {defaults,optionsPatch,parseGlove,readOptions}=await import('../app/viewer-options'),{ownChoices}=await import('../app/own-items');
 const catalog=JSON.parse(readFileSync(new URL('../public/assets/viewer-catalog.json',import.meta.url),'utf8'));
 const mine=ownChoices('glove',[{id:'1',title:'★ Sport Gloves | Vice',category:'glove',wear:'FT',float:'0.28134972',paint_seed:982},{id:'2',title:'AK-47 | Redline',category:'rifle',wear:'FT',float:.2}],catalog);
 assert.deepEqual(mine.map(x=>[x.id,x.detail]),[['sporty_gloves:10048:0.28134972:982','FT · 0.2813']]);
 const glove=parseGlove(mine[0]!.id)!;assert.deepEqual(optionsPatch({...defaults(),quality:'high',glove}).gloves,{type:'sporty_gloves',paintIndex:10048,float:.28134972,seed:982});
 assert.deepEqual(readOptions(JSON.stringify({...defaults(),glove})).glove,glove);
 assert.deepEqual(parseGlove('sporty_gloves:10048'),['sporty_gloves',10048]);for(const bad of ['','x','<b>:1','sporty_gloves:x'])assert.equal(parseGlove(bad),null);
 const [,name]=catalog.agents[0];assert.equal(ownChoices('agent',[{id:'1',title:name,category:'agent',wear:'No wear',float:null},{id:'2',title:name,category:'agent',wear:'No wear',float:null}],catalog).length,1,'two equal agents are one choice');
});
test('S26-AP: the wait to sync again is never longer than it is, whatever the clock of the phone',async()=>{
 const {syncWait}=await import('../app/sync-wait'),at=Date.parse('2026-12-26T20:00:00Z'),s={lastAttemptAt:'2026-12-26T20:00:00Z',nextSyncAt:'2026-12-26T20:01:00Z'};
 assert.deepEqual([at+2000,at+59_500,at+60_000,at-3_600_000,at+3_600_000].map(t=>syncWait(s,t)),[58,1,0,60,0]);assert.equal(syncWait(null,at),0);assert.equal(syncWait({lastAttemptAt:null,nextSyncAt:null},at),0);
});
test('S26-AM: what the browser remembers is checked, and everybody starts with a still map',async()=>{
 const {defaults,readOptions,writeOptions}=await import('../app/viewer-options');
 assert.equal(defaults().motion,false);assert.equal(defaults().map,'Mirage');
 for(const bad of [null,'','null','[]','{"map":"Narnia","bloom":99,"agent":"x","glove":["<b>",1],"rain":"yes"}'])assert.deepEqual(readOptions(bad),defaults(),String(bad));
 const mine={...defaults(),map:null,agent:4613,glove:['sporty_gloves',10048] as const,vmFov:68,left:true};
 assert.deepEqual(readOptions(JSON.stringify(mine)),mine);
 // S26-AS: the video that was on by default goes off once; chosen afterwards, it stays.
 assert.equal(readOptions(JSON.stringify({...mine,motion:true})).motion,false);assert.equal(readOptions(writeOptions({...mine,motion:true})).motion,true);
});
test('S26-AM: the messages carry SkinHub\'s fields, and a chosen side does not follow you to another view',async()=>{
 const {MAPS,defaults,optionsPatch,sidesOf,subjectOf,viewPatch}=await import('../app/viewer-options');
 const p=optionsPatch({...defaults(),quality:'high',map:'Nuke',glove:['sporty_gloves',10048]});
 assert.deepEqual(p.settings.environment,{map:'Nuke',background:'Nuke',rain:true,motion:false});assert.deepEqual(p.gloves,{type:'sporty_gloves',paintIndex:10048});
 assert.equal(optionsPatch({...defaults(),quality:'high',map:null}).settings.environment.background,'transparent');
 assert.equal(MAPS.length,17);assert.equal(new Set(MAPS.map(m=>m[0])).size,17);
 assert.deepEqual(['★ Sport Gloves | Vice','★ Hand Wraps | Slaughter','★ Karambit | Fade','AK-47 | Redline'].map(subjectOf),['glove','glove','knife','gun']);
 assert.deepEqual(viewPatch('agent','gun',false),{view:'agent'});assert.deepEqual(viewPatch('agent','gun',true),{view:'agent',settings:{camera:{side:'front'}}});
 assert.deepEqual(viewPatch('hands','gun',true),{view:'hands'});assert.deepEqual(sidesOf('hands','knife'),[]);
});
test('S26-AM: the catalogue of agents and gloves is complete and small',()=>{
 const text=readFileSync(new URL('../public/assets/viewer-catalog.json',import.meta.url),'utf8'),c=JSON.parse(text) as {agents:[number,string,string,string][];gloves:[string,number,string,string][]};
 assert.ok(text.length<45_000);assert.ok(c.agents.length>=60);assert.ok(c.gloves.length>=90);
 for(const a of c.agents)assert.ok(Number.isInteger(a[0])&&/^(T|CT)$/.test(a[2])&&/^~?[A-Za-z0-9_-]+$/.test(a[3]),a[1]);
 for(const g of c.gloves)assert.ok(/^[a-z_]+$/.test(g[0])&&g[1]>0,g[2]);
});
test('S26-AM: the transparent frame is never painted white',()=>{
 // `normal` means the page's own schemes (dark light), which do not match SkinHub's page: Marc's iPhone showed it white.
 assert.match(readFileSync(new URL('../app/components/listing-detail.css',import.meta.url),'utf8'),/\.ld-viewer-frame\{[^}]*color-scheme:light;/);
});
test('S26-AN: as sharp as the screen, within a budget of pixels',async()=>{
 const {renderScale,readMode,optionsPatch,defaults}=await import('../app/viewer-options');
 assert.equal(renderScale('high',391,643,3,true),3,'a phone is drawn at its own resolution, not at half');
 assert.equal(renderScale('high',1398,707,1,false),1.5);
 const big=renderScale('high',2560,1440,1,false);assert.ok(big<2&&big*big*2560*1440<5.5e6,'full screen on a big monitor stays within the budget');
 assert.equal(renderScale('saver',1398,707,2,false),1);assert.ok(renderScale('ultra',800,600,1,false)===3);
 for(const q of ['ultra','high','balanced','saver'] as const)for(const w of [1,320,1024,7680]){const s=renderScale(q,w,w,3,false);assert.ok(s>=.75&&s<=3)}
 const low=optionsPatch({...defaults(),quality:'saver'}).settings;assert.deepEqual([low.quality.bloom,low.quality.shadows,low.environment.motion],[0,false,false]);
 assert.deepEqual([null,'x','photo','gun','hands','agent'].map(readMode),['gun','gun','gun','gun','hands','agent']);
});
test('S26-AN: the quality picks itself for each device',async()=>{
 const {autoQuality,defaults,stutters}=await import('../app/viewer-options'),{gpuSpeed}=await import('../app/gpu-speed');
 assert.equal(defaults().quality,'auto');
 const desk=(speed:number|null,down=0)=>autoQuality(speed,1398,707,1,false,down),phone=(speed:number)=>autoQuality(speed,391,643,3,true);
 assert.equal(desk(2.5),'high','an RTX 3060: ultra is only by hand');assert.equal(desk(9),'high');assert.equal(desk(18),'balanced','integrated graphics');assert.equal(desk(230),'saver','no graphics card');
 assert.equal(phone(17),'high','a recent iPhone');assert.equal(phone(2),'high');assert.equal(phone(24),'balanced');assert.equal(phone(80),'saver');
 assert.equal(desk(null),'balanced');assert.equal(desk(2.5,1),'balanced');assert.equal(desk(230,2),'saver');
 const at=(ms:number,n=60)=>Array.from({length:n},(_,i)=>i*ms);
 assert.deepEqual([at(16.7),at(33.4),at(60),at(60,4),[]].map(t=>stutters(t)),[false,false,true,false,false]);assert.equal(stutters(at(33.4),false),true,'a computer has no reason to go at 30');
 assert.equal(gpuSpeed(),null,'without a page there is nothing to measure');
});
test('S26-AS: the first address dresses the scene, so nothing is downloaded twice, and never starts the video',async()=>{
 const {defaults,withScene}=await import('../app/viewer-options'),src=viewerURL({title:'★ Karambit | Fade',wear:'FN',float:.01,paint_seed:3},'hands')!;
 const bare=q(src),dressed=withScene(src,{...defaults(),agent:4619,map:'Ancient (Day)',glove:['sporty_gloves',10048,.31,77]});
 assert.deepEqual(q(dressed),{...bare,map:'Ancient (Day)',agent:'4619',glove:'sporty_gloves:10048:0.31:77'});assert.doesNotMatch(dressed,/\+|bg=/);
 assert.deepEqual(q(withScene(src,{...defaults(),map:null})),{...bare,map:'none',agent:'5036'});
});
test('S26-AT: a new agent or gloves are woken up without moving the hands',async()=>{
 const {NUDGES,nudgePatch,RANGES}=await import('../app/viewer-options');
 for(const x of [1,...RANGES.vmX.slice(0,2)]){const seen=NUDGES.map((_,i)=>nudgePatch(x,i).viewmodel.x);
  assert.equal(seen.at(-1),x,'ends where it was');
  for(const [i,v] of seen.entries())assert.ok(Math.abs(v-x)<=.0011&&v>=RANGES.vmX[0]&&v<=RANGES.vmX[1]&&v!==(seen[i-1]??x))}
 assert.ok([...NUDGES].every((ms,i)=>i===0||ms>NUDGES[i-1]!));
});
test('S26-AV: a visitor sees the stickers from the copy without the item number, and the link wins when there is one',()=>{
 const code='00180720C3052806300438D58CFBF10340B70362040800102512345678',ak={title:'AK-47 | Neon Rider',wear:'FT',float:.18,paint_seed:439};
 assert.deepEqual(q(viewerURL({...ak,view_code:code})),{i:code,hostloading:'1'});
 assert.equal(q(viewerURL({...ak,inspect_link:link,view_code:code})).i,link.split('%20')[1]);
 for(const view_code of [null,'','<script>','00zz'])assert.equal(q(viewerURL({...ak,view_code})).hash,'AK-47 | Neon Rider');
});
