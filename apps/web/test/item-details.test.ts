import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatItemFloat,itemDetailText,safeInspectLink} from '../app/api-types';
test('item details retain precision and zero values; missing values are not invented',()=>{
 assert.equal(formatItemFloat(0.0123456789),'0.01234568');
 assert.equal(formatItemFloat(1e-10),'1.000000e-10');
 assert.equal(formatItemFloat(null),'');
 assert.equal(itemDetailText({wear:'FN',phase:'Ruby',float:0,paint_seed:0}),'FN · Ruby · Float 0.00000000 · Pattern #0');
 assert.equal(itemDetailText({wear:'FN',phase:null,float:null,paint_seed:null}),'FN');
});
test('inspect link allows only the bounded CS2 preview action',()=>{
 const link='steam://run/730//+csgo_econ_action_preview%200123456789ABCDEF';
 assert.equal(safeInspectLink(link),link);
 for(const bad of ['https://example.com','steam://run/730//+quit','javascript:alert(1)',link+'Z',link+'0',link+'?x=1'])assert.equal(safeInspectLink(bad),null);
});

test('sticker summaries preserve multiplicity and distinguish the unpriced craft from base estimates',async()=>{
 const {stickerLabel,estimateTooltip}=await import('../app/api-types');
 assert.equal(stickerLabel(null),'');
 assert.equal(stickerLabel(['A','B','A']),'2× A · B');
 assert.equal(itemDetailText({wear:'FT',stickers:['Holo','Holo']}),'FT · Stickers: 2× Holo');
 assert.match(estimateTooltip({price_minor:1400,price_source:'Skinport (listing median)'}),/stickers are excluded/i);
});

test('inspection views accept certificate links and public render keys only',async()=>{
 const {inspectURL,renderURL}=await import('../app/preview');
 const link='steam://run/730//+csgo_econ_action_preview%200123456789ABCDEF';
 assert.equal(inspectURL('https://invalid.test'),null);
 assert.equal(renderURL(link,'back'),null);
 assert.equal(renderURL(link,'back','private-key'),null);
 const url=new URL(renderURL(link,'back','cs2pk_test')!);
 assert.equal(url.origin,'https://inspekt.gg');
 assert.equal(url.searchParams.get('view'),'back');
 assert.equal(url.searchParams.get('inspect'),'steam://rungame/730/76561202255233023/+csgo_econ_action_preview 0123456789ABCDEF');
 assert.equal(itemDetailText({paint_index:618,attachments:{stickers:[],charms:[{name:'Cat',icon:null}]}}),'Finish #618 · Charm: Cat');
});

// S10-D: the inspector opens the exact item in CS2 (masked steam:// link Steam itself uses) instead of the
// inspekt.gg landing route, which stalled on "Opening … in the studio".
test('inspector offers «Inspect in game» with the masked CS2 link and a copy button; no inspekt.gg landing link',async()=>{
 const React=await import('react');
 (globalThis as {React?:unknown}).React=React; // pnpm test:web compiles with the root tsconfig (classic JSX).
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {InspectViewer:Inspector}=await import('../app/components/ItemPreview');
 const link='steam://run/730//+csgo_econ_action_preview%2094844C691D0453958CA8B40D9DBC92A490AC2F4B1B7C97D42097FCB4E483F7635D18';
 const html=renderToStaticMarkup(React.createElement(Inspector,{item:{title:'M4A1-S | Fade',wear:'FN',inspect_link:link},image:'/assets/fade.png',close:()=>{}}));
 assert.match(html,/href="steam:\/\/rungame\/730\/76561202255233023\/\+csgo_econ_action_preview%2094844C691D0453958CA8B40D9DBC92A490AC2F4B1B7C97D42097FCB4E483F7635D18"[^>]*>Inspect in game</);
 assert.match(html,/>Copy inspect link</);
 assert.doesNotMatch(html,/inspekt\.gg\/steam:/,'the stalled landing route is gone');
 const none=renderToStaticMarkup(React.createElement(Inspector,{item:{title:'Kilowatt Case',wear:'No wear',inspect_link:null},image:'/assets/x.png',close:()=>{}}));
 assert.doesNotMatch(none,/Inspect in game|Copy inspect link/,'cases and capsules have no inspect link');
 const unsafe=renderToStaticMarkup(React.createElement(Inspector,{item:{title:'X',wear:'FT',inspect_link:'javascript:alert(1)'},image:'/assets/x.png',close:()=>{}}));
 assert.doesNotMatch(unsafe,/javascript:|Inspect in game/);
});

test('S10-U: the photo view shows the large image and lists every applied sticker and charm with its data',async()=>{
 const React=await import('react');
 (globalThis as {React?:unknown}).React=React;
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {InspectViewer:Inspector}=await import('../app/components/ItemPreview');
 const item={title:'Glock-18 | Gamma Doppler',wear:'FN',inspect_link:null,stickers:['KOI (Holo)','KOI (Holo)'],
  attachments:{stickers:[{name:'KOI (Holo)',icon:null,slot:0,wear:0},{name:'KOI (Holo)',icon:null,slot:1,wear:0.25}],charms:[{name:"Lil' Cat",icon:null,pattern:82500}]},
  accessory_prices:{'Sticker | KOI (Holo)':950}};
 const html=renderToStaticMarkup(React.createElement(Inspector,{item,image:'/assets/x.png',close:()=>{}}));
 assert.match(html,/<img[^>]*src="\/assets\/x\.png"/,'the large image is shown (Marc: the magnifier opens the inspect view)');
 assert.match(html,/Sticker \| KOI \(Holo\)<\/strong><small>0% wear · Slot 1 · Reference price: €9\.50/);
 assert.match(html,/25% wear · Slot 2/);
 assert.match(html,/Charm \| Lil&#x27; Cat<\/strong><small>Pattern #82500/);
 // S26-AU (Marc): in 3D the list is gone; the weapon already wears them.
 const live=renderToStaticMarkup(React.createElement(Inspector,{item:{...item,title:'AK-47 | Neon Rider',wear:'FT'},image:'/assets/x.png',close:()=>{}}));
 assert.doesNotMatch(live,/Reference price|ld-viewer-parts/);assert.match(live,/<span>AK-47<\/span><strong>Neon Rider<\/strong>/);
 assert.match(live,/3D view by SkinHub, without the stickers and charm/,'no inspect link: the 3D view says what it lacks');
 const visitor=renderToStaticMarkup(React.createElement(Inspector,{item:{...item,title:'AK-47 | Neon Rider',wear:'FT',view_code:'00180720C30528063004'},image:'/assets/x.png',close:()=>{}}));
 assert.doesNotMatch(visitor,/without the stickers|Inspect in game/,'S26-AV: a visitor sees them on the weapon, and still no link');
});
