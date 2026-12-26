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
test('S26-AN: the dialog opens the photo first, then what was open last; other items are always a photo',async t=>{
 const React=await import('react');(globalThis as {React?:unknown}).React=React;
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {InspectViewer}=await import('../app/components/ItemPreview');
 const html=(item:{title:string;wear:string;inspect_link?:string|null})=>renderToStaticMarkup(React.createElement(InspectViewer,{item,image:'/assets/x.png',close:()=>{}}));
 const ak={title:'AK-47 | Redline',wear:'FT',inspect_link:link},first=html(ak);
 assert.doesNotMatch(first,/<iframe/,'nothing goes to SkinHub before asking for 3D');assert.match(first,/>Weapon<.*>In hands<.*>Agent</);
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');let last='hands';
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>k.endsWith('.mode')?last:null,setItem(){}}});
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete (globalThis as {localStorage?:unknown}).localStorage});
 assert.match(html(ak),/frame\?i=[0-9A-F]+&amp;view=hands/);assert.doesNotMatch(html({...ak,inspect_link:null}),/without the stickers/);
 last='gun';const gun=html(ak);
 assert.match(gun,/<iframe[^>]*src="https:\/\/skinhub\.gg\/frame\?i=/);assert.match(gun,/sandbox="[^"]*"/);assert.doesNotMatch(gun,/allow-top-navigation/);
 assert.match(gun,/3D view by SkinHub/);
 const box=html({title:'Kilowatt Case',wear:'No wear'});assert.doesNotMatch(box,/<iframe/);assert.match(box,/<img/);
});

test('S26-AM: what the browser remembers is checked, and phones start with a still map',async()=>{
 const {defaults,readOptions}=await import('../app/viewer-options');
 assert.equal(defaults(false).motion,true);assert.equal(defaults(true).motion,false);assert.equal(defaults(true).map,'Mirage');
 for(const bad of [null,'','null','[]','{"map":"Narnia","bloom":99,"agent":"x","glove":["<b>",1],"rain":"yes"}'])assert.deepEqual(readOptions(bad,false),defaults(false),String(bad));
 const mine={...defaults(false),map:null,agent:4613,glove:['sporty_gloves',10048] as const,vmFov:68,left:true};
 assert.deepEqual(readOptions(JSON.stringify(mine),true),mine);
});
test('S26-AM: the messages carry SkinHub\'s fields, and a chosen side does not follow you to another view',async()=>{
 const {MAPS,defaults,optionsPatch,sidesOf,subjectOf,viewPatch}=await import('../app/viewer-options');
 const p=optionsPatch({...defaults(false),quality:'high',map:'Nuke',glove:['sporty_gloves',10048]});
 assert.deepEqual(p.settings.environment,{map:'Nuke',background:'Nuke',rain:true,motion:true});assert.deepEqual(p.gloves,{type:'sporty_gloves',paintIndex:10048});
 assert.equal(optionsPatch({...defaults(false),quality:'high',map:null}).settings.environment.background,'transparent');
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
 assert.equal(renderScale('high',1398,707,1,false),2);
 const big=renderScale('high',2560,1440,1,false);assert.ok(big<2&&big*big*2560*1440<9.5e6,'full screen on a big monitor stays within the budget');
 assert.equal(renderScale('saver',1398,707,2,false),1);assert.ok(renderScale('ultra',800,600,1,false)===3);
 for(const q of ['ultra','high','balanced','saver'] as const)for(const w of [1,320,1024,7680]){const s=renderScale(q,w,w,3,false);assert.ok(s>=.75&&s<=3)}
 const low=optionsPatch({...defaults(false),quality:'saver'}).settings;assert.deepEqual([low.quality.bloom,low.quality.shadows,low.environment.motion],[0,false,false]);
 assert.deepEqual([null,'x','photo','gun','hands','agent'].map(readMode),['photo','photo','photo','gun','hands','agent']);
});
test('S26-AN: the quality picks itself for each device',async()=>{
 const {autoQuality,defaults,stutters}=await import('../app/viewer-options'),{gpuSpeed}=await import('../app/gpu-speed');
 assert.equal(defaults(false).quality,'auto');
 const desk=(speed:number|null,down=0)=>autoQuality(speed,1398,707,1,false,down),phone=(speed:number)=>autoQuality(speed,391,643,3,true);
 assert.equal(desk(2.5),'ultra','an RTX 3060');assert.equal(desk(9),'high');assert.equal(desk(18),'balanced','integrated graphics');assert.equal(desk(230),'saver','no graphics card');
 assert.equal(phone(17),'high','a recent iPhone');assert.equal(phone(2),'high');assert.equal(phone(24),'balanced');assert.equal(phone(80),'saver');
 assert.equal(desk(null),'balanced');assert.equal(desk(2.5,1),'high');assert.equal(desk(230,2),'saver');
 const at=(ms:number,n=60)=>Array.from({length:n},(_,i)=>i*ms);
 assert.deepEqual([at(16.7),at(33.4),at(60),at(60,4),[]].map(stutters),[false,false,true,false,false]);
 assert.equal(gpuSpeed(),null,'without a page there is nothing to measure');
});
