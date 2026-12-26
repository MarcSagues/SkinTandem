// S26-AL: SkinHub's 3D viewer inside the inspect dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
import {viewerURL,viewerEvent} from '../app/preview';
const HEX='0123456789ABCDEF',link='steam://run/730//+csgo_econ_action_preview%20'+HEX;
const q=(u:string|null)=>Object.fromEntries(new URL(u!).searchParams);

test('with an inspect link, the certificate alone names the item',()=>{
 const u=viewerURL({title:'AK-47 | Redline',wear:'FT',inspect_link:link,float:0.2,paint_seed:5},'hands');
 assert.equal(new URL(u!).origin+new URL(u!).pathname,'https://skinhub.gg/frame');
 assert.deepEqual(q(u),{i:HEX,view:'hands',hostloading:'1'});
});
test('without it (visitors), the public facts; zero is a value',()=>{
 const u=viewerURL({title:'★ StatTrak™ Karambit | Fade (Factory New)',wear:'FN',float:'0',paint_seed:0,paint_index:38},'gun');
 assert.deepEqual(q(u),{hash:'★ Karambit | Fade',paint:'38',float:'0',seed:'0',view:'gun',hostloading:'1'});
 assert.doesNotMatch(u!,/\+/);
 assert.deepEqual(q(viewerURL({title:'Souvenir AWP | Safari Mesh',wear:'BS',inspect_link:'javascript:alert(1)',float:null},'gun')),{hash:'AWP | Safari Mesh',view:'gun',hostloading:'1'});
});
test('no 3D when it could show another item',()=>{
 assert.equal(viewerURL({title:'Kilowatt Case',wear:'No wear'},'gun'),null);
 assert.equal(viewerURL({title:'Sticker | KOI (Holo)',wear:'No wear',inspect_link:link},'gun'),null);
 assert.equal(viewerURL({title:'★ Karambit | Doppler',wear:'FN'},'gun'),null,'unknown phase');
 assert.ok(viewerURL({title:'★ Karambit | Doppler',wear:'FN',paint_index:418},'gun'));
 assert.equal(viewerURL({title:'★ Karambit',wear:'No wear'},'gun'),null);
 assert.ok(viewerURL({title:'★ Karambit',wear:'No wear',inspect_link:link},'gun'),'vanilla knives, only with their link');
});
test('messages: an item the viewer could not read is a failure, never its default AK-47',()=>{
 const m=(x:object)=>viewerEvent({channel:'skinhub-viewer',v:2,from:'viewer',...x});
 assert.equal(m({type:'hello',problems:[]}),'hello');
 assert.equal(m({type:'hello',problems:['?hash=x: unknown item']}),'failed');
 assert.equal(m({type:'error',error:{code:'render-failed'}}),'failed');
 assert.equal(m({type:'ready'}),'ready');assert.equal(m({type:'resize'}),null);
 for(const x of [null,'x',{type:'ready'},{channel:'skinhub-viewer',from:'host',type:'ready'}])assert.equal(viewerEvent(x),null);
});
test('the dialog opens weapons in 3D and the rest as a photo',async()=>{
 const React=await import('react');(globalThis as {React?:unknown}).React=React;
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {InspectViewer}=await import('../app/components/ItemPreview');
 const html=(item:{title:string;wear:string;inspect_link?:string|null})=>renderToStaticMarkup(React.createElement(InspectViewer,{item,image:'/assets/x.png',close:()=>{}}));
 const gun=html({title:'AK-47 | Redline',wear:'FT',inspect_link:link});
 assert.match(gun,/<iframe[^>]*src="https:\/\/skinhub\.gg\/frame\?i=/);assert.match(gun,/sandbox="[^"]*"/);assert.doesNotMatch(gun,/allow-top-navigation/);
 assert.match(gun,/3D view by SkinHub/);
 const box=html({title:'Kilowatt Case',wear:'No wear'});assert.doesNotMatch(box,/<iframe/);assert.match(box,/<img/);
});
