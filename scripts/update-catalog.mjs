// S24-H: rebuilds apps/api/data/cs2-catalog.json, every tradable CS2 item, from the public ByMykel/CSGO-API (MIT).
// S26-AM: and apps/web/public/assets/viewer-catalog.json, the agents and gloves of the 3D viewer, by the numbers SkinHub uses.
//   node scripts/update-catalog.mjs [folder with the downloaded json files]
// Run it after Valve ships a case or collection, review the diff and commit it. The app never calls GitHub itself.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const SOURCE='https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/',folder=process.argv[2];
const read=async name=>{
 if(folder)return JSON.parse(await readFile(join(folder,name+'.json'),'utf8'));
 const r=await fetch(SOURCE+name+'.json');if(!r.ok)throw new Error(name+': HTTP '+r.status);return r.json();
};
// Every Steam icon id in this set starts the same way; storing it once keeps the file small.
const PREFIX='i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocG';
const icon=url=>{const id=/\/economy\/image\/([A-Za-z0-9_-]{1,2048})$/.exec(url??'')?.[1];return id?id.startsWith(PREFIX)?'~'+id.slice(PREFIX.length):id:null};
const color=x=>/^#[0-9a-f]{6}$/i.test(x.rarity?.color??'')?x.rarity.color.slice(1).toLowerCase():null;
const WEARS={'Factory New':'FN','Minimal Wear':'MW','Field-Tested':'FT','Well-Worn':'WW','Battle-Scarred':'BS'};
const KIND={Knives:'knife',Gloves:'glove',Pistols:'pistol',Rifles:'rifle',SMGs:'smg',Equipment:'equipment'};
const SNIPERS=new Set(['AWP','SSG 08','SCAR-20','G3SG1']),MACHINEGUNS=new Set(['M249','Negev']);
const kind=x=>{const c=x.category?.name,w=x.weapon?.name;return c==='Heavy'?(MACHINEGUNS.has(w)?'machinegun':'shotgun'):c==='Rifles'&&SNIPERS.has(w)?'sniper':KIND[c]};

const items=new Map(); // title -> [title, category, wears, flags, icon | {phase: icon}, colour]
for(const x of await read('skins')){
 const category=kind(x);if(!category)throw new Error('Unknown category: '+x.name+' '+x.category?.name);
 const wears=(x.wears??[]).map(w=>WEARS[w.name]).filter(Boolean).join(' '),flags=(x.stattrak?'s':'')+(x.souvenir?'v':'');
 const old=items.get(x.name);
 if(x.phase){const icons=old?.[4]??{};icons[x.phase]=icon(x.image);items.set(x.name,[x.name,category,wears,flags,icons,color(x)])}
 else if(!old)items.set(x.name,[x.name,category,wears,flags,icon(x.image),color(x)]);
}
const OTHER={stickers:'sticker',agents:'agent',crates:'container',keychains:'charm',highlights:'charm',music_kits:'musickit',graffiti:'graffiti',patches:'patch',keys:'tool',collectibles:'collectible'};
// Items without a market name cannot be traded, so nobody can look for them.
for(const [file,category] of Object.entries(OTHER))for(const x of await read(file)){const name=x.market_hash_name?.trim();if(name&&!items.has(name))items.set(name,[name,category,'','',icon(x.image),color(x)])}
const rows=[...items.values()].sort((a,b)=>a[0]<b[0]?-1:1);
if(rows.length<10_000)throw new Error('Only '+rows.length+' items: refusing to shrink the catalogue');
await writeFile(new URL('../apps/api/data/cs2-catalog.json',import.meta.url),'{"prefix":'+JSON.stringify(PREFIX)+',"items":[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]}\n');
console.log(rows.length+' items');

// S26-AM: [def index, name, T or CT, icon] and [model, finish, name, icon].
const short=(await read('agents')).map(x=>[Number(x.def_index),x.name,x.team?.id==='terrorists'?'T':'CT',icon(x.image)]).filter(x=>x[0]&&x[3]);
const gloves=(await read('skins')).filter(x=>x.category?.name==='Gloves').map(x=>[x.weapon.id,Number(x.paint_index),x.name.replace(/^★ /,''),icon(x.image)]).filter(x=>x[1]&&x[3]);
if(short.length<50||gloves.length<80)throw new Error('Too few agents or gloves');
const by=(a,b)=>a<b?-1:a>b?1:0,lines=list=>'[\n'+list.map(x=>JSON.stringify(x)).join(',\n')+'\n]';
await writeFile(new URL('../apps/web/public/assets/viewer-catalog.json',import.meta.url),'{"prefix":'+JSON.stringify(PREFIX)+',"agents":'+lines(short.sort((a,b)=>by(a[2]+a[1],b[2]+b[1])))+',"gloves":'+lines(gloves.sort((a,b)=>by(a[2],b[2])))+'}\n');
console.log(short.length+' agents, '+gloves.length+' gloves');
