// S26-AM: everything a person can change in SkinHub's viewer, and the messages that change it (their EMBED.md, protocol 2).
// Names, ranges and defaults are theirs. They were checked against the live viewer on 2026-12-26.
export const VIEWER_PROTOCOL=2;
export type ViewName='gun'|'hands'|'agent';
/** [name for SkinHub, its two colours in our picker] */
export const MAPS:readonly (readonly [string,string,string])[]=[
 ['Mirage','#d9b98a','#6fa6d6'],['Dust II','#d8b377','#8fb7d8'],['Inferno','#c9825a','#e8c79a'],['Nuke','#7fa3b8','#d6d9d4'],
 ['Ancient (Day)','#6f8f5a','#b9b48a'],['Ancient (Night)','#24433f','#5a7f86'],['Anubis','#c79a5b','#4f8f96'],['Overpass','#7d8f6a','#b8a58c'],
 ['Vertigo','#8fa9bd','#e0b45c'],['Train (Night)','#2b3446','#b9683f'],['Cache','#7c8a6a','#a9b6b9'],['Cobblestone','#8a7f8f','#e0a27c'],
 ['Italy','#c98f5f','#7d9a68'],['Office','#a9bccb','#c9a27a'],['Baggage','#6d7a86','#c7b06a'],['Warehouse','#6b5a4a','#c08a4e'],['Poseidon','#2f7fb0','#f0ede4']];
export type Glove=readonly [model:string,paint:number];
export type ViewerOptions={map:string|null;backdrop:boolean;agent:number;glove:Glove|null;bloom:number;shadows:boolean;rain:boolean;fov:number;zoom:number;sound:boolean;volume:number;vmFov:number;vmX:number;vmY:number;vmZ:number;left:boolean};
export const RANGES={bloom:[0,2,.1],fov:[10,70,1],zoom:[.4,3,.05],volume:[0,1,.05],vmFov:[60,68,1],vmX:[-2,2.5,.1],vmY:[-2,2,.1],vmZ:[-2,2,.1]} as const;
export type RangeKey=keyof typeof RANGES;
/** The two default agents are not items, so no catalogue has them. */
export const DEFAULT_AGENTS={T:5036,CT:5037} as const;
/** The background is a video of 30 to 60 MB: phones and people who save data start in the studio, and choosing a map brings its background. */
export const defaults=(light:boolean):ViewerOptions=>({map:light?null:'Mirage',backdrop:true,agent:DEFAULT_AGENTS.T,glove:null,bloom:1,shadows:true,rain:true,fov:26,zoom:1,sound:true,volume:.2,vmFov:60,vmX:1,vmY:1,vmZ:-1,left:false});
/** What this browser remembered; anything out of range goes back to its default. */
export function readOptions(text:string|null,light:boolean):ViewerOptions{
 const base=defaults(light);let x:Record<string,unknown>;
 try{x=JSON.parse(text??'') as Record<string,unknown>}catch{return base}
 if(!x||typeof x!=='object')return base;
 const out:ViewerOptions={...base};
 for(const k of Object.keys(RANGES) as RangeKey[]){const v=x[k],[min,max]=RANGES[k];if(typeof v==='number'&&v>=min&&v<=max)out[k]=v}
 for(const k of ['backdrop','shadows','rain','sound','left'] as const)if(typeof x[k]==='boolean')out[k]=x[k];
 if(x.map===null||MAPS.some(m=>m[0]===x.map))out.map=x.map as string|null;
 if(Number.isInteger(x.agent)&&Number(x.agent)>0)out.agent=Number(x.agent);
 const g=x.glove;if(Array.isArray(g)&&/^[a-z_]{5,40}$/.test(String(g[0]))&&Number.isInteger(g[1]))out.glove=[String(g[0]),Number(g[1])];
 return out;
}
/** Every option at once: SkinHub ignores what did not change, and merges the rest without reloading the item. */
export const optionsPatch=(o:ViewerOptions)=>({
 agent:{id:o.agent},gloves:o.glove?{type:o.glove[0],paintIndex:o.glove[1]}:null,
 settings:{environment:{map:o.map,background:o.map&&o.backdrop?o.map:'transparent',rain:o.rain},quality:{bloom:o.bloom,shadows:o.shadows},
  camera:{fov:o.fov,defaultZoom:o.zoom},sound:{enabled:o.sound,volume:o.volume}},
 viewmodel:{fov:o.vmFov,x:o.vmX,y:o.vmY,z:o.vmZ,leftHanded:o.left}});
export type Subject='gun'|'knife'|'glove';
export const subjectOf=(title:string):Subject=>/^★.*(Gloves|Hand Wraps)/.test(title)?'glove':title.startsWith('★')?'knife':'gun';
/** The sides you can ask for; the first is the one the viewer opens with. First person has none. */
export const sidesOf=(view:ViewName,subject:Subject):readonly string[]=>view==='hands'?[]:view==='agent'?['front','right','back','left']:
 subject==='glove'?['back','palm','top','bottom']:subject==='knife'?['right','left','top','bottom','tip','handle']:['left','right','top','bottom','muzzle','stock'];
/** A chosen side stays pinned over there, so a change of view has to put its own first side. */
export const viewPatch=(view:ViewName,subject:Subject,pinned:boolean)=>{const side=pinned?sidesOf(view,subject)[0]:undefined;return side?{view,settings:{camera:{side}}}:{view}};
