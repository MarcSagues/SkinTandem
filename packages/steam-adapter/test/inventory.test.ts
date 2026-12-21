import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SteamInventoryClient, parseInventoryPage, inventoryPageUrl, steamIconUrl, type InventoryFetch } from '../src/inventory.ts';

const STEAM_ID = '76561198000000001';
const ICON = '-9a81dlWLwJ2UUGcVs_nsVtzdOEdtWwKGZZLQHTxDZ7I56KU0Zwwo4NUX4oFJZEHLbXH5ApeO4YmlhxYQknCRvCo04DEVlxkKgpot7HxfDhjxszJemkV09-5lpKKqPrxN7LEmyVQ7MEpiLuSrYmnjQO3-UdsZGHyd4_Bd1RvNQ7T_FDrw-_ng5Pu75iY1zI97bhLsvQz';
const tag = (category: string, internal_name: string) => ({ category, internal_name, localized_category_name: category, localized_tag_name: internal_name });
/** Shapes copied from Steam's real CS2 inventory responses (fields trimmed). */
const desc = (classid: string, market_hash_name: string, type: string, exterior: string | null, tradable = 1) => ({
  appid: 730, classid, instanceid: '0', currency: 0, icon_url: ICON, tradable, marketable: 1, name: market_hash_name, market_hash_name,
  tags: [tag('Type', type), ...(exterior ? [tag('Exterior', exterior)] : []), tag('Rarity', 'Rarity_Ancient_Weapon')],
});
const asset = (assetid: string, classid: string) => ({ appid: 730, contextid: '2', assetid, classid, instanceid: '0', amount: '1' });
const page = (assets: unknown[], descriptions: unknown[], extra: Record<string, unknown> = {}) =>
  ({ assets, descriptions, total_inventory_count: assets.length, success: 1, rwgrsn: -2, ...extra });

const SAMPLE = page(
  [asset('30000000001', '1'), asset('30000000002', '2'), asset('30000000003', '3'), asset('30000000004', '4'), asset('30000000005', '5')],
  [
    desc('1', '★ Karambit | Doppler (Factory New)', 'CSGO_Type_Knife', 'WearCategory0'),
    desc('2', '★ Sport Gloves | Vice (Field-Tested)', 'Type_Hands', 'WearCategory2'),
    desc('3', 'StatTrak™ AK-47 | Redline (Minimal Wear)', 'CSGO_Type_Rifle', 'WearCategory1', 0),
    desc('4', 'Kilowatt Case', 'CSGO_Type_WeaponCase', null),
    desc('5', 'AWP | Asiimov (Battle-Scarred)', 'CSGO_Type_SniperRifle', 'WearCategory4'),
  ]);

test('parses a real-shaped CS2 page: title without exterior, category from Type, wear code, trade lock', () => {
  const p = parseInventoryPage(SAMPLE)!;
  assert.equal(p.total, 5); assert.equal(p.more, false);
  assert.deepEqual(p.items.map(i => [i.title, i.category, i.wear, i.tradable]), [
    ['★ Karambit | Doppler', 'knife', 'FN', true],
    ['★ Sport Gloves | Vice', 'glove', 'FT', true],
    ['StatTrak™ AK-47 | Redline', 'rifle', 'MW', false],
    ['Kilowatt Case', 'container', 'No wear', true], // S07-F: was 'other'
    ['AWP | Asiimov', 'sniper', 'BS', true],
  ]);
  assert.equal(p.items[0]!.marketHashName, '★ Karambit | Doppler (Factory New)');
  assert.equal(p.items[0]!.iconPath, ICON);
  assert.equal(steamIconUrl(ICON), `https://community.cloudflare.steamstatic.com/economy/image/${ICON}/256fx256f`);
  assert.equal(steamIconUrl('../x'), null);
});

test('an empty inventory has no assets key and is a valid, empty result', () => {
  assert.deepEqual(parseInventoryPage({ total_inventory_count: 0, success: 1, rwgrsn: -2 }), { items: [], total: 0, more: false, lastAssetId: undefined });
});

test('malformed pages are rejected whole, never partially accepted', () => {
  for (const bad of [
    null, [], { success: 0, total_inventory_count: 0 }, { success: 1 },
    page([asset('1', '9')], [desc('1', 'X', 'CSGO_Type_Rifle', null)]),               // asset without description
    page([{ ...asset('1', '1'), appid: 440 }], [desc('1', 'X', 'CSGO_Type_Rifle', null)]), // another game
    page([asset('01', '1')], [desc('1', 'X', 'CSGO_Type_Rifle', null)]),              // non-canonical asset id
    page([asset('1', '1')], [{ ...desc('1', '', 'CSGO_Type_Rifle', null) }]),          // no market name
    page([], [], { more_items: 1 }),                                                  // more without cursor
  ]) assert.equal(parseInventoryPage(bad), null, JSON.stringify(bad)?.slice(0, 80));
  // An unsafe icon path is dropped, the item is kept.
  const p = parseInventoryPage(page([asset('1', '1')], [{ ...desc('1', 'X', 'CSGO_Type_Rifle', null), icon_url: '../../evil' }]))!;
  assert.equal(p.items[0]!.iconPath, null);
});

test('URL is the fixed CS2 endpoint; SteamID and cursor are validated', () => {
  assert.equal(inventoryPageUrl(STEAM_ID), `https://steamcommunity.com/inventory/${STEAM_ID}/730/2?l=english&count=2000`);
  assert.equal(inventoryPageUrl(STEAM_ID, '123'), `https://steamcommunity.com/inventory/${STEAM_ID}/730/2?l=english&count=2000&start_assetid=123`);
  assert.throws(() => inventoryPageUrl('76561198000000001/../../x'));
  assert.throws(() => inventoryPageUrl(STEAM_ID, '1&count=1'));
});

function fakeFetch(responses: Array<{ status: number; body: string } | Error>) {
  const calls: Array<{ url: string; init: Parameters<InventoryFetch>[1] }> = [];
  const impl: InventoryFetch = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('unexpected call');
    if (next instanceof Error) throw next;
    return { status: next.status, headers: { get: () => null }, text: async () => next.body };
  };
  return { calls, impl };
}

test('client: follows Steam pagination with last_assetid and returns the whole inventory', async () => {
  const first = page([asset('11', '1')], [desc('1', 'AK-47 | Redline (Field-Tested)', 'CSGO_Type_Rifle', 'WearCategory2')], { more_items: 1, last_assetid: '11', total_inventory_count: 2 });
  const second = page([asset('12', '2')], [desc('2', 'Kilowatt Case', 'CSGO_Type_WeaponCase', null)], { total_inventory_count: 2 });
  const f = fakeFetch([{ status: 200, body: JSON.stringify(first) }, { status: 200, body: JSON.stringify(second) }]);
  const r = await new SteamInventoryClient(f.impl).fetchInventory(STEAM_ID);
  assert.equal(r.kind, 'OK');
  assert.deepEqual(r.kind === 'OK' && r.items.map(i => i.assetId), ['11', '12']);
  assert.equal(new URL(f.calls[1]!.url).searchParams.get('start_assetid'), '11');
  assert.equal(f.calls[0]!.init.redirect, 'manual');
  assert.equal(f.calls[0]!.init.method, 'GET');
});

test('client: private, rate limited, errors and oversize inventories map to explicit outcomes', async () => {
  const run = async (...responses: Array<{ status: number; body: string } | Error>) =>
    (await new SteamInventoryClient(fakeFetch(responses).impl).fetchInventory(STEAM_ID)).kind;
  assert.equal(await run({ status: 403, body: 'null' }), 'PRIVATE');
  assert.equal(await run({ status: 200, body: 'null' }), 'PRIVATE');
  assert.equal(await run({ status: 429, body: '' }), 'RATE_LIMITED');
  assert.equal(await run({ status: 500, body: '' }), 'UNAVAILABLE');
  assert.equal(await run({ status: 302, body: '' }), 'UNAVAILABLE');
  assert.equal(await run({ status: 200, body: '<html>' }), 'UNAVAILABLE');
  assert.equal(await run(new Error('ECONNRESET')), 'UNAVAILABLE');
  // A second page that fails makes the whole sync fail: no truncated inventory.
  const more = JSON.stringify(page([asset('11', '1')], [desc('1', 'X', 'CSGO_Type_Rifle', null)], { more_items: 1, last_assetid: '11', total_inventory_count: 2 }));
  assert.equal(await run({ status: 200, body: more }, { status: 429, body: '' }), 'RATE_LIMITED');
  assert.equal(await run(...Array.from({ length: 5 }, () => ({ status: 200, body: more }))), 'UNAVAILABLE', 'more than 5 pages is refused');
  assert.equal((await new SteamInventoryClient(fakeFetch([]).impl).fetchInventory('123')).kind, 'UNAVAILABLE');
});

test('client: times out with its own timer and reports UNAVAILABLE', async () => {
  const hang: InventoryFetch = (_url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  const started = Date.now();
  assert.equal((await new SteamInventoryClient(hang, 50).fetchInventory(STEAM_ID)).kind, 'UNAVAILABLE');
  assert.ok(Date.now() - started < 2000);
});

test('client rejects missing assets, changed totals, duplicate asset IDs and repeated/invalid cursors',async()=>{
 const goodDesc=desc('1','AK-47 | Redline (Field-Tested)','CSGO_Type_Rifle','WearCategory2');
 const first=page([asset('11','1')],[goodDesc],{more_items:1,last_assetid:'11',total_inventory_count:2});
 const run=async(...pages:unknown[])=>(await new SteamInventoryClient(fakeFetch(pages.map(body=>({status:200,body:JSON.stringify(body)}))).impl).fetchInventory(STEAM_ID)).kind;
 assert.equal(await run(page([],[],{total_inventory_count:1})),'UNAVAILABLE');
 assert.equal(await run(first,page([asset('12','1')],[goodDesc],{total_inventory_count:3})),'UNAVAILABLE');
 assert.equal(await run(first,page([asset('11','1')],[goodDesc],{total_inventory_count:2})),'UNAVAILABLE');
 assert.equal(await run(first,page([],[],{total_inventory_count:2})),'UNAVAILABLE');
 assert.equal(await run(page([asset('11','1')],[goodDesc],{more_items:1,last_assetid:'12',total_inventory_count:2})),'UNAVAILABLE');
 assert.equal(await run(page([{...asset('11','1'),amount:'2'}],[goodDesc])),'UNAVAILABLE');
 assert.equal(await run(page([asset('18446744073709551616','1')],[goodDesc])),'UNAVAILABLE');
 assert.equal(await run(page([asset('11','1')],[{...goodDesc,tradable:undefined}])),'UNAVAILABLE');
 assert.throws(()=>inventoryPageUrl('76561190000000001'));
});
test('native streaming response is bounded even without Content-Length',async()=>{
 const stream=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new Uint8Array(8*1024*1024));controller.enqueue(new Uint8Array(1));controller.close()}});
 const client=new SteamInventoryClient(async()=>({status:200,headers:{get:()=>null},body:stream,text:async()=>{throw Error('must not buffer')}}));
 assert.deepEqual(await client.fetchInventory(STEAM_ID),{kind:'UNAVAILABLE'});
});

test('live-shaped single-page public visibility gap: 174 reported, 171 visible, 168 descriptions', async () => {
  const assets = Array.from({length:171}, (_,i) => asset(String(30000000001+i),String((i%168)+1)));
  const descriptions = Array.from({length:168}, (_,i) => desc(
    String(i+1),'AK-47 | Redline (Field-Tested)','CSGO_Type_Rifle','WearCategory2',i===0?0:1));
  const body = page(assets,descriptions,{total_inventory_count:174});
  const f = fakeFetch([{status:200,body:JSON.stringify(body)}]);
  const result = await new SteamInventoryClient(f.impl).fetchInventory(STEAM_ID);
  assert.equal(result.kind,'OK');
  assert.equal(f.calls.length,1);
  assert.equal(result.kind==='OK'&&result.items.length,171);
  assert.equal(result.kind==='OK'&&result.total,174);
  assert.equal(result.kind==='OK'&&result.items.filter(x=>x.tradable).length,169);
});

test('visibility gap exception is narrowly bounded: no empty, oversized, malformed or short paginated snapshots', async () => {
  const d=desc('1','X','CSGO_Type_Rifle',null);
  const a=asset('11','1');
  const first=page([a],[d],{more_items:1,last_assetid:'11',total_inventory_count:3});
  const run=async(...bodies:unknown[])=>(await new SteamInventoryClient(
    fakeFetch(bodies.map(body=>({status:200,body:JSON.stringify(body)}))).impl
  ).fetchInventory(STEAM_ID)).kind;
  assert.equal(await run(page([],[],{total_inventory_count:3})),'UNAVAILABLE');
  assert.equal(await run(page([a],[d],{total_inventory_count:2001})),'UNAVAILABLE');
  assert.equal(await run(page([a],[],{total_inventory_count:3})),'UNAVAILABLE');
  assert.equal(await run(first,page([asset('12','1')],[d],{total_inventory_count:3})),'UNAVAILABLE');
  assert.equal(await run(page([a],[d],{total_inventory_count:3,more_items:0})),'OK');
});

test('applied stickers: class/instance association, duplicate names, clean text and no loose stickers',()=>{
 const gun=desc('1','AK-47 | Redline (Field-Tested)','CSGO_Type_Rifle','WearCategory2');
 const marked={...gun,instanceid:'2',descriptions:[{type:'html',name:'sticker_info',value:'<br><div id="sticker_info"><center><img src="https://invalid.example/a"><br>Sticker: NiP (Holo) | Katowice 2015, NiP (Holo) | Katowice 2015, A &amp; B, Kid&#39;s Art</center></div>'}]};
 const loose={...desc('3','Sticker | Example','CSGO_Tool_Sticker',null),descriptions:marked.descriptions};
 const p=parseInventoryPage(page([asset('10','1'),{...asset('11','1'),instanceid:'2'},asset('12','3')],[gun,marked,loose]))!;
 assert.deepEqual(p.items.map(i=>i.stickers),[undefined,['NiP (Holo) | Katowice 2015','NiP (Holo) | Katowice 2015','A & B',"Kid's Art"],undefined]);
 assert(!JSON.stringify(p.items).includes('invalid.example'));
});
test('unusable sticker data is ignored without discarding the skin or interpreting untrusted markup',()=>{
 const gun=desc('1','AK-47 | Redline (Field-Tested)','CSGO_Type_Rifle','WearCategory2');
 const read=(value:unknown)=>parseInventoryPage(page([asset('10','1')],[{...gun,descriptions:[{type:'html',value}]}]))!.items[0]!.stickers;
 assert.deepEqual(read('Stickers: One, Two, Three, Four, Five'),['One','Two','Three','Four','Five']);
 for(const v of [null,5,'Sticker: One, Two, Three, Four, Five, Six','Sticker: &lt;img src=x&gt;','Sticker: https://example.com','Sticker: '+ 'a'.repeat(220),'Name Tag: Sticker: Example','Charm: X','Sticker: &#0;'])assert.equal(read(v),undefined);
});

test('Steam card artwork preserves duplicate stickers and charm, ignores spoofed images',()=>{
 const gun=desc('1','AK-47 | Redline (Field-Tested)','CSGO_Type_Rifle','WearCategory2');
 const root='https://cdn.cloudflare.steamstatic.com/apps/730/icons/econ/';
 const icon=root+'stickers/nip_holo.abc.png',charm=root+'keychains/cat.abc.png';
 const read=(src:string)=>parseInventoryPage(page([asset('10','1')],[{...gun,descriptions:[
  {name:'sticker_info',value:'<img src="'+src+'"><img src="'+icon+'"><br>Sticker: NiP, NiP'},
  {name:'keychain_info',value:'<img src="'+charm+'"><br>Charm: Cat'}
 ]}]))!.items[0]!.attachments;
 assert.deepEqual(read(icon),{stickers:[{name:'NiP',icon},{name:'NiP',icon}],charms:[{name:'Cat',icon:charm}]});
 assert.deepEqual(read(icon.replace('.com/','.com.evil.test/'))?.stickers.map(x=>x.icon),[null,null]);
});

test('image-only keychain metadata survives malformed stickers without turning a loose charm into an attachment',()=>{
 const icon='https://shared.fastly.steamstatic.com/apps/730/icons/econ/keychains/cat.abc.png';
 const raw='<div id="keychain_info"><center><img src="'+icon+'"></center></div>';
 const read=(html:string,gun=true)=>parseInventoryPage(page([asset('10','1')],[{
  ...desc('1',gun?'AK-47 | Redline (Field-Tested)':'Charm | Cat',gun?'CSGO_Type_Rifle':'CSGO_Tool_Keychain',null),
  descriptions:[{value:'Sticker: &lt;bad&gt;'},{type:'html',value:html}]}]))!.items[0]!;
 assert.deepEqual(read(raw).attachments?.charms,[{name:'Applied charm',icon}]);
 assert.equal(read(raw.replace('<img','<img title="Charm | Mini AK"')).attachments?.charms[0]?.name,'Mini AK');
 assert.equal(read(raw.replace('steamstatic.com','steamstatic.com.evil.example')).attachments,undefined);
 assert.equal(read(raw.replace('keychain_info','lore')).attachments,undefined);
 assert.equal(read(raw,false).attachments,undefined);
});

test('Sticker Slab charms import with their sticker artwork, named as slabs and never as stickers',()=>{
 // Markup shape copied from a real Steam inventory (S07-B): the slab image lives under econ/stickers/.
 const slab='https://cdn.steamstatic.com/apps/730/icons/econ/stickers/cph2024/koi_holo_1355_37.29bbbd953ac950cd.png';
 const sticker='https://cdn.steamstatic.com/apps/730/icons/econ/stickers/cph2024/koi_holo.010f83d08f5517dc.png';
 const block=(src:string,label:string)=>'<br><div id="keychain_info" class="keychain_info" style="border: 2px solid rgb(102, 102, 102); border-radius: 6px; width=100%; margin:4px; padding:8px;"><center><img width=64 height=48 src="'+src+'" title="'+label+'"><br>'+label+'</center></div>';
 const read=(...descriptions:unknown[])=>parseInventoryPage(page([asset('10','1')],[{...desc('1','AK-47 | Neon Rider (Field-Tested)','CSGO_Type_Rifle','WearCategory2'),descriptions}]))!.items[0]!;
 const item=read(
  {type:'html',name:'sticker_info',value:'<br><div id="sticker_info" name="sticker_info" title="Sticker"><center><img width=64 height=48 src="'+sticker+'"><br>Sticker: KOI (Holo) | Copenhagen 2024</center></div>'},
  {type:'html',name:'keychain_info',value:block(slab,'Sticker Slab: KOI (Holo) | Copenhagen 2024')});
 assert.deepEqual(item.attachments,{stickers:[{name:'KOI (Holo) | Copenhagen 2024',icon:sticker}],charms:[{name:'Sticker Slab: KOI (Holo) | Copenhagen 2024',icon:slab}]});
 assert.deepEqual(item.stickers,['KOI (Holo) | Copenhagen 2024']);
 // A slab alone still counts as an attachment; a regular charm keeps working next to the same markup.
 assert.deepEqual(read({type:'html',name:'keychain_info',value:block(slab,'Sticker Slab: KOI (Holo) | Copenhagen 2024')}).attachments?.charms.map(x=>x.icon),[slab]);
 const charm='https://cdn.steamstatic.com/apps/730/icons/econ/keychains/missinglink/kc_cat.42fb7016d479.png';
 assert.deepEqual(read({type:'html',name:'keychain_info',value:block(charm,"Charm: Lil&#39; Cat")}).attachments?.charms,[{name:"Lil' Cat",icon:charm}]);
 // Sticker artwork outside keychain_info never becomes a charm.
 assert.equal(read({type:'html',name:'sticker_info',value:'<img src="'+slab+'"><br>Sticker Slab: KOI'}).attachments,undefined);
});

test('S07-F: every Steam item type gets its own category; unknown types stay other',()=>{
 const types:[string,string,string|null][]=[
  ['Sticker | Example (Holo)','CSGO_Tool_Sticker','sticker'],['Agent | Example','Type_CustomPlayer','agent'],['Charm | Example','CSGO_Tool_Keychain','charm'],
  ['Example Case','CSGO_Type_WeaponCase','container'],['Sealed Graffiti | Example','CSGO_Type_Spray','graffiti'],['Music Kit | Example','CSGO_Type_MusicKit','musickit'],
  ['Patch | Example','CSGO_Tool_Patch','patch'],['Zeus x27 | Example (Minimal Wear)','CSGO_Type_Equipment','equipment'],['Example Pin','CSGO_Type_Collectible','collectible'],
  ['Name Tag','CSGO_Tool_Name_TagTag','tool'],['Example Case Key','CSGO_Tool_WeaponCase_KeyTag','tool'],['StatTrak™ Swap Tool','CSGO_Type_Tool','tool'],
  ['MP7 | Example (Field-Tested)','CSGO_Type_SMG','smg'],['Nova | Example (Field-Tested)','CSGO_Type_Shotgun','shotgun'],['Negev | Example (Field-Tested)','CSGO_Type_Machinegun','machinegun'],
  ['C4 Explosive','CSGO_Type_C4','other'],['Something new','CSGO_Type_FutureThing','other']];
 const p=parseInventoryPage(page(types.map((_,i)=>asset(String(10+i),String(1+i))),types.map(([name,type],i)=>desc(String(1+i),name,type,/\(/.test(name)?'WearCategory2':null))))!;
 assert.deepEqual(p.items.map(i=>[i.marketHashName,i.category]),types.map(([name,,category])=>[name,category]));
});

test('S07-H: sticker names with a comma inside parentheses are not split (Marc\'s AWP)',()=>{
 const src='https://cdn.steamstatic.com/apps/730/icons/econ/stickers/cologne2026/thun_ranking_holo.25307304e077a3a2.png';
 const name='THUNDERdOWNUNDER (Holo, Ranked) | Cologne 2026';
 const img='<img width=64 height=48 src="'+src+'" title="Sticker: '+name+'">';
 const value='<br><div id="sticker_info" class="sticker_info" style="border: 2px solid rgb(102, 102, 102); border-radius: 6px; width=100%; margin:4px; padding:8px;"><center>'+img.repeat(4)+'<br>Sticker: '+Array(4).fill(name).join(', ')+'</center></div>';
 const item=parseInventoryPage(page([asset('10','1')],[{...desc('1','AWP | Chromatic Aberration (Field-Tested)','CSGO_Type_SniperRifle','WearCategory2'),descriptions:[{type:'html',name:'sticker_info',value}]}]))!.items[0]!;
 assert.deepEqual(item.stickers,Array(4).fill(name));
 assert.deepEqual(item.attachments?.stickers.map(s=>s.icon),Array(4).fill(src));
 // Mixed: a plain name next to one with a comma; an unbalanced parenthesis still yields a bounded list.
 const mixed=parseInventoryPage(page([asset('10','1')],[{...desc('1','AWP | Chromatic Aberration (Field-Tested)','CSGO_Type_SniperRifle','WearCategory2'),descriptions:[{type:'html',value:'Sticker: Kato 2014, '+name+', NiP (Holo)'}]}]))!.items[0]!;
 assert.deepEqual(mixed.stickers,['Kato 2014',name,'NiP (Holo)']);
});

test('S07-M: rarity with its colour and the collection come from the Steam tags; bad values are dropped',()=>{
 const tags=(rarity:unknown,set:unknown)=>[{category:'Type',internal_name:'CSGO_Type_Rifle'},{category:'Exterior',internal_name:'WearCategory2'},
  {category:'Rarity',internal_name:'Rarity_Ancient_Weapon',localized_tag_name:'Covert',...(rarity as object)},{category:'ItemSet',internal_name:'set_community_1',localized_tag_name:set}];
 const read=(t:unknown[])=>parseInventoryPage(page([asset('10','1')],[{...desc('1','AK-47 | Neon Rider (Field-Tested)','CSGO_Type_Rifle','WearCategory2'),tags:t}]))!.items[0]!;
 const ok=read(tags({color:'EB4B4B'},'The Phoenix Collection'));
 assert.deepEqual([ok.rarity,ok.rarityColor,ok.collection],['Covert','eb4b4b','The Phoenix Collection']);
 const bad=read(tags({color:'red;x',localized_tag_name:'<b>Covert</b>'},'x'.repeat(81)));
 assert.deepEqual([bad.rarity,bad.rarityColor,bad.collection],[undefined,undefined,undefined]);
});
