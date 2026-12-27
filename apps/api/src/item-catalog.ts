// S24-H (Marc, 2026-12-22): every tradable CS2 item can be looked for, also the ones no trader here has ever had.
// The list is a file in the repository (scripts/update-catalog.mjs), so a search never depends on another service.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
export type CatalogRow={catalog_key:string;title:string;category:string;wears:string[];icons:Record<string,string>|null;rarity_color?:string|null};
type Raw=[title:string,category:string,wears:string,flags:string,icon:string|Record<string,string|null>|null,color:string|null];
type Entry={row:CatalogRow;words:string[];flat:string;rank:number};
export const slug=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,120);
const plain=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Two titles are the same item whether or not they carry the ★ (the demo data has none). */
export const itemKey=(title:string)=>title.replace(/★\s*/g,'').toLowerCase().trim();
// What players call things.
const NICKNAMES:Record<string,string>={deagle:'desert eagle',dlore:'dragon lore',bfk:'butterfly knife',scout:'ssg 08',krieg:'sg 553',cz:'cz75'};
const queryWords=(q:string)=>plain(q).split(' ').filter(Boolean).flatMap(w=>(NICKNAMES[w]??w).split(' '));
const WEAPONS=new Set(['knife','glove','rifle','sniper','pistol','smg','shotgun','machinegun','equipment']);
const PHASES=/\| (?:Gamma )?Doppler$/i;
function entry(row:CatalogRow):Entry{
 const t=plain(row.title),words=[...new Set([...t.split(' '),...(PHASES.test(row.title)?plain(Object.keys(row.icons??{}).join(' ')).split(' '):[])])].filter(Boolean);
 // Normal version first, then StatTrak™ and Souvenir; weapons before stickers, cases and the rest.
 return {row,words,flat:words.join(''),rank:(WEAPONS.has(row.category)?0:10)+(row.title.includes('StatTrak™')?1:row.title.startsWith('Souvenir ')?2:0)};
}
let all:{entries:Entry[];byKey:Map<string,CatalogRow>;bySlug:Map<string,CatalogRow>}|null=null;
function load(){
 if(all)return all;
 const file=JSON.parse(readFileSync(resolve('apps/api/data/cs2-catalog.json'),'utf8')) as {prefix:string;items:Raw[]};
 const full=(i:string)=>i.startsWith('~')?file.prefix+i.slice(1):i;
 const rows:CatalogRow[]=[];
 const add=(title:string,category:string,wears:string,icons:Record<string,string>|null,color:string|null)=>rows.push({catalog_key:slug(title),title,category,wears:wears?wears.split(' '):['No wear'],icons,rarity_color:color});
 for(const [title,category,wears,flags,icon,color] of file.items){
  const icons=icon===null?null:typeof icon==='string'?{'':full(icon)}:Object.fromEntries(Object.entries(icon).flatMap(([k,v])=>v?[[k,full(v)]]:[]));
  add(title,category,wears,icons,color);
  if(flags.includes('s'))add(title.startsWith('★ ')?'★ StatTrak™ '+title.slice(2):'StatTrak™ '+title,category,wears,icons,color);
  if(flags.includes('v'))add('Souvenir '+title,category,wears,icons,color);
  if(category==='sticker')add(title.replace(/^Sticker \|/,'Sticker Slab |'),'charm','',null,color);
 }
 return all={entries:rows.map(entry),byKey:new Map(rows.map(r=>[itemKey(r.title),r])),bySlug:new Map(rows.filter(r=>!/^(★ )?(StatTrak™|Souvenir) /.test(r.title)).map(r=>[slug(r.title),r]))};
}
export const catalogItem=(title:string)=>load().byKey.get(itemKey(title));
const WEAR_FROM:Record<string,number>={FN:0,MW:.07,FT:.15,WW:.38,BS:.45};
/** S26-AW: the conditions a skin exists in ("AWP | Asiimov": FT, WW, BS). [] has none, like a sticker; null is not in the list yet. */
export const wearsOf=(title:string):string[]|null=>{const known=catalogItem(title);return known?known.wears.filter(w=>w in WEAR_FROM):null};
/** Why nobody can ever have this, or null. What the list does not know is allowed: new skins arrive before the list does. */
export function unobtainable(x:{title:string;wear:string|null;maxFloat:number}):string|null{
 const wears=wearsOf(x.title);if(!wears)return null;
 if(x.wear&&!wears.includes(x.wear))return wears.length?`${x.title} only exists in ${wears.join(', ')}`:`${x.title} has no condition`;
 if(wears.length&&x.maxFloat<=WEAR_FROM[wears[0]!]!&&wears[0]!=='FN')return `${x.title} only exists in ${wears.join(', ')}`;
 return null;
}
/** The plain version of a skin by its address: "ak-47-redline". */
export const skinBySlug=(key:string)=>load().bySlug.get(key);
function distance(a:string,b:string){let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]!+1,prev[j]!+1,prev[j-1]!+(a[i-1]===b[j-1]?0:1));prev=next}return prev[b.length]!}
/** Lower is better; Infinity does not match. Every typed word must start a word of the name, or be inside it. */
function score(e:Entry,terms:string[],flat:string):number{
 let n=0;for(const t of terms){if(e.words.includes(t))continue;if(e.words.some(w=>w.startsWith(t)))n+=1;else if(t.length>=3&&e.flat.includes(t))n+=2;else return flat.length>=3&&e.flat.includes(flat)?1:Infinity}
 return n;
}
const typo=(e:Entry,terms:string[])=>{let n=20;for(const t of terms){if(e.words.some(w=>w.startsWith(t)))continue;const max=t.length>=7?2:t.length>=4?1:0;let best=Infinity;if(max)for(const w of e.words)if(Math.abs(w.length-t.length)<=max)best=Math.min(best,distance(w,t));if(best>max)return Infinity;n+=best}return n};
/** `seen`: what traders here have or had. Their title and pictures win, and items newer than the file still appear. */
export function searchCatalog(query:string,seen:readonly CatalogRow[],limit=80):CatalogRow[]{
 const terms=queryWords(query),flat=terms.join('');if(!terms.length)return seen.slice(0,limit);
 const {entries,byKey}=load(),have=new Set(seen.map(r=>itemKey(r.title)));
 const merged=seen.map(r=>{const known=byKey.get(itemKey(r.title));return entry(known?{...r,icons:{...known.icons,...r.icons},wears:known.wears,rarity_color:known.rarity_color}:r)});
 const pool=[...merged,...entries.filter(e=>!have.has(itemKey(e.row.title)))];
 const pick=(f:(e:Entry)=>number)=>pool.map(e=>({e,n:f(e)})).filter(x=>Number.isFinite(x.n));
 let hits=pick(e=>score(e,terms,flat));if(!hits.length)hits=pick(e=>typo(e,terms));
 return hits.sort((a,b)=>a.e.rank-b.e.rank||a.n-b.n||a.e.row.title.length-b.e.row.title.length||a.e.row.title.localeCompare(b.e.row.title)).slice(0,limit).map(x=>x.e.row);
}
