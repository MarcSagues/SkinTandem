/** Fade percentage from the pattern seed (S07-D).
 * Port of chescos/csgo-fade-percentage-calculator 2.0.0 (MIT, © 2022 chescos; see THIRD_PARTY_NOTICES.md).
 * Valve's open-source uniform random stream, seeded with the paint seed, gives the texture offset and
 * rotation; the seed range is normalised to the community-standard 80–100 % scale.
 * Gloves and Marble Fade are not Fades and stay unsupported. Display only: never priced.
 */
import {tr} from './i18n';
type Config={x:[number,number];y:[number,number];r:[number,number]};
export type FadeFinish='Fade'|'Amber Fade'|'Acid Fade';
export type FadeResult={finish:FadeFinish;percentage:number;ranking:number};

const DEFAULT:Config={x:[-0.7,-0.7],y:[-0.7,-0.7],r:[-55,-65]};
const FADE=new Set(['AWP','Bayonet','Bowie Knife','Butterfly Knife','Classic Knife','Falchion Knife','Flip Knife','Glock-18','Gut Knife','Huntsman Knife','Karambit','Kukri Knife','M4A1-S','M9 Bayonet','MAC-10','MP7','Navaja Knife','Nomad Knife','Paracord Knife','R8 Revolver','Shadow Daggers','Skeleton Knife','Stiletto Knife','Survival Knife','Talon Knife','UMP-45','Ursus Knife']);
const AMBER=new Set(['AUG','Galil AR','MAC-10','P2000','R8 Revolver','Sawed-Off']);
const ACID=new Set(['SSG 08']);
const REVERSED:Record<FadeFinish,ReadonlySet<string>>={'Fade':new Set(['AWP','Karambit','MP7','Talon Knife']),'Amber Fade':new Set(),'Acid Fade':new Set(['SSG 08'])};
const SPECIAL:Record<string,Config>={
 'Fade:MP7':{x:[-0.9,-0.3],y:[-0.7,-0.5],r:[-55,-65]},
 'Fade:M4A1-S':{x:[-0.14,0.05],y:[0,0],r:[-45,-45]},
 'Acid Fade:SSG 08':{x:[-2.4,-2.1],y:[0,0],r:[-55,-65]},
};
const MAX_SEED=1000;

/** Valve's UniformRandomStream (Numerical Recipes ran1), as in the original package. */
class Random{
 private idum=0;private iy=0;private readonly iv:number[]=[];
 constructor(seed:number){this.idum=seed>=0?-seed:seed}
 private next(){
  const IA=16807,IM=2147483647,IQ=127773,IR=2836,NTAB=32,NDIV=1+(IM-1)/NTAB;
  let k:number;
  if(this.idum<=0||this.iy===0){
   this.idum=-this.idum<1?1:-this.idum;
   for(let j=NTAB+7;j>=0;j--){k=Math.floor(this.idum/IQ);this.idum=Math.floor(IA*(this.idum-k*IQ)-IR*k);if(this.idum<0)this.idum+=IM;if(j<NTAB)this.iv[j]=this.idum}
   this.iy=this.iv[0]!;
  }
  k=Math.floor(this.idum/IQ);this.idum=Math.floor(IA*(this.idum-k*IQ)-IR*k);if(this.idum<0)this.idum+=IM;
  const j=Math.floor(this.iy/NDIV);this.iy=Math.floor(this.iv[j]!);this.iv[j]=this.idum;
  return this.iy;
 }
 float(low:number,high:number){return Math.min(this.next()/2147483647,1-1.2e-7)*(high-low)+low}
}

const tables=new Map<string,{percentage:number;ranking:number}[]>();
function table(finish:FadeFinish,weapon:string){
 const key=finish+':'+weapon;
 const cached=tables.get(key);if(cached)return cached;
 const c=SPECIAL[key]??DEFAULT,raw:number[]=[];
 for(let seed=0;seed<=MAX_SEED;seed++){
  const r=new Random(seed),x=r.float(c.x[0],c.x[1]);r.float(c.y[0],c.y[1]);const rot=r.float(c.r[0],c.r[1]);
  const usesR=c.r[0]!==c.r[1],usesX=c.x[0]!==c.x[1];
  raw.push(usesR&&usesX?rot*x:usesR?rot:x);
 }
 const reversed=REVERSED[finish].has(weapon);
 const best=reversed?Math.min(...raw):Math.max(...raw),worst=reversed?Math.max(...raw):Math.min(...raw);
 const share=raw.map(v=>(worst-v)/(worst-best)),sorted=[...share].sort((a,b)=>a-b);
 const rows=share.map(s=>({percentage:80+s*20,ranking:Math.min(sorted.indexOf(s)+1,sorted.length-sorted.indexOf(s))}));
 tables.set(key,rows);
 return rows;
}
/** Finish and weapon from a market name, e.g. "★ StatTrak™ Karambit | Fade (Factory New)". */
export function fadeFinish(title:string):{finish:FadeFinish;weapon:string}|null{
 const m=/^(?:★ )?(?:StatTrak™ |Souvenir )?(.+?) \| (Fade|Amber Fade|Acid Fade)(?: \((?:Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\))?$/.exec(title.trim());
 if(!m)return null;
 const weapon=m[1]!,finish=m[2] as FadeFinish;
 return (finish==='Fade'?FADE:finish==='Amber Fade'?AMBER:ACID).has(weapon)?{finish,weapon}:null;
}
export function fadeFor(title:string,seed:number|null|undefined):FadeResult|null{
 const f=fadeFinish(title);
 if(!f||seed==null||!Number.isSafeInteger(seed)||seed<0||seed>MAX_SEED)return null;
 return {finish:f.finish,...table(f.finish,f.weapon)[seed]!};
}
/** "Fade 93.4%" (rounded down so only a true 100 % reads 100.0 %), "Fade % unknown" without a seed, or null. */
export function fadeLabel(title:string|undefined,seed:number|null|undefined):string|null{
 const f=title?fadeFinish(title):null;
 if(!f)return null;
 const r=fadeFor(title!,seed);
 return r?f.finish+' '+(Math.floor(r.percentage*10)/10).toFixed(1)+'%':tr('{0} % unknown',f.finish);
}

/** S10-I: the coloured Fade badge on the card image (CSFloat style): "98.0" plus a tooltip. Null without a known %. */
export type FadeBadge={value:string;tone:'fade'|'amber'|'acid';label:string;title:string};
export function fadeBadge(title:string|undefined,seed:number|null|undefined):FadeBadge|null{
 const r=title?fadeFor(title,seed):null;
 if(!r)return null;
 const value=(Math.floor(r.percentage*10)/10).toFixed(1);
 return {value,tone:r.finish==='Fade'?'fade':r.finish==='Amber Fade'?'amber':'acid',label:`${r.finish} ${value}%`,
  title:`${r.finish} ${value}% · pattern #${seed} ranks ${r.ranking.toLocaleString('en-GB')} of ${(MAX_SEED+1).toLocaleString('en-GB')} for this weapon`};
}
