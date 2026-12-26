// S26-AM: everything a person can change in SkinHub's viewer, and the messages that change it (their EMBED.md, protocol 2).
// Names, ranges and defaults are theirs. They were checked against the live viewer on 2026-12-26.
export const VIEWER_PROTOCOL=2;
export type ViewName='gun'|'hands'|'agent';
/** S26-AP (Marc): the weapon first; after that, whatever this person had open last. */
export const readMode=(text:string|null):ViewName=>text==='hands'||text==='agent'?text:'gun';
/** [name for SkinHub, its two colours in our picker] */
export const MAPS:readonly (readonly [string,string,string])[]=[
 ['Mirage','#d9b98a','#6fa6d6'],['Dust II','#d8b377','#8fb7d8'],['Inferno','#c9825a','#e8c79a'],['Nuke','#7fa3b8','#d6d9d4'],
 ['Ancient (Day)','#6f8f5a','#b9b48a'],['Ancient (Night)','#24433f','#5a7f86'],['Anubis','#c79a5b','#4f8f96'],['Overpass','#7d8f6a','#b8a58c'],
 ['Vertigo','#8fa9bd','#e0b45c'],['Train (Night)','#2b3446','#b9683f'],['Cache','#7c8a6a','#a9b6b9'],['Cobblestone','#8a7f8f','#e0a27c'],
 ['Italy','#c98f5f','#7d9a68'],['Office','#a9bccb','#c9a27a'],['Baggage','#6d7a86','#c7b06a'],['Warehouse','#6b5a4a','#c08a4e'],['Poseidon','#2f7fb0','#f0ede4']];
/** A pair from the list, or one of yours with its own float and pattern. */
export type Glove=readonly [model:string,paint:number,float?:number,seed?:number];
/** "sporty_gloves:10048:0.31:77", as the choices name them. */
export function parseGlove(text:string):Glove|null{
 const [model,paint,float,seed]=text.split(':');
 if(!/^[a-z_]{5,40}$/.test(model??'')||!/^\d{1,6}$/.test(paint??''))return null;
 const f=Number(float),s=Number(seed);
 if(!float||!(f>=0&&f<=1))return [model!,Number(paint)];
 return seed&&Number.isInteger(s)&&s>=0&&s<=1000?[model!,Number(paint),f,s]:[model!,Number(paint),f];
}
/** Resolution and extras. SkinHub draws at 1.5 whatever the screen: blurred on a phone, whose screen is 3. */
export const QUALITIES=['ultra','high','balanced','saver'] as const;
export type Quality=(typeof QUALITIES)[number];
export type ViewerOptions={quality:Quality|'auto';motion:boolean;spin:boolean;map:string|null;backdrop:boolean;agent:number;glove:Glove|null;bloom:number;shadows:boolean;rain:boolean;fov:number;zoom:number;sound:boolean;volume:number;vmFov:number;vmX:number;vmY:number;vmZ:number;left:boolean};
export const RANGES={bloom:[0,2,.1],fov:[10,70,1],zoom:[.4,3,.05],volume:[0,1,.05],vmFov:[60,68,1],vmX:[-2,2.5,.1],vmY:[-2,2,.1],vmZ:[-2,2,.1]} as const;
export type RangeKey=keyof typeof RANGES;
/** The two default agents are not items, so no catalogue has them. */
export const DEFAULT_AGENTS={T:5036,CT:5037} as const;
/**
 * A map's background is a still picture of 80 KB or a video of 30 to 60 MB, 2560 wide, that keeps the computer busy all the
 * time. S26-AS: everybody starts with the picture; the video is for whoever asks for it.
 */
export const defaults=():ViewerOptions=>({quality:'auto',motion:false,spin:false,map:'Mirage',backdrop:true,agent:DEFAULT_AGENTS.T,glove:null,bloom:1,shadows:true,rain:true,fov:26,zoom:1,sound:true,volume:.2,vmFov:60,vmX:1,vmY:1,vmZ:-1,left:false});
const SAVED=2;
export const writeOptions=(o:ViewerOptions)=>JSON.stringify({...o,saved:SAVED});
/** What this browser remembered; anything out of range goes back to its default. */
export function readOptions(text:string|null):ViewerOptions{
 const base=defaults();let x:Record<string,unknown>;
 try{x=JSON.parse(text??'') as Record<string,unknown>}catch{return base}
 // Without a quality it was saved before S26-AN, when phones had no maps.
 if(!x||typeof x!=='object'||!(x.quality==='auto'||QUALITIES.includes(x.quality as Quality)))return base;
 const out:ViewerOptions={...base,quality:x.quality as ViewerOptions['quality']};
 for(const k of Object.keys(RANGES) as RangeKey[]){const v=x[k],[min,max]=RANGES[k];if(typeof v==='number'&&v>=min&&v<=max)out[k]=v}
 for(const k of ['backdrop','motion','spin','shadows','rain','sound','left'] as const)if(typeof x[k]==='boolean')out[k]=x[k];
 // Saved before S26-AS, the video was on because it was the default, not because somebody chose it.
 if(x.saved!==SAVED)out.motion=false;
 if(x.map===null||MAPS.some(m=>m[0]===x.map))out.map=x.map as string|null;
 if(Number.isInteger(x.agent)&&Number(x.agent)>0)out.agent=Number(x.agent);
 if(Array.isArray(x.glove))out.glove=parseGlove(x.glove.join(':'));
 return out;
}
const gloveText=(g:Glove)=>g.join(':');
/**
 * S26-AS: the first address already names the map, the agent and the gloves. Otherwise SkinHub starts with its own (Dust II,
 * its default agent) and downloads everything twice. The background stays out: in the address it is always the video.
 */
export function withScene(src:string,o:ViewerOptions):string{
 const u=new URL(src);
 u.searchParams.set('map',o.map??'none');u.searchParams.set('agent',String(o.agent));
 if(o.glove)u.searchParams.set('glove',gloveText(o.glove));
 return u.toString().replace(/\+/g,'%20');
}
/**
 * S26-AT: when to wake SkinHub up after a change of agent or gloves in first person, in ms. It loads them and then waits for
 * something else to draw them (a shot does it). A thousandth of a unit in the position of the hands does it too, and nobody
 * sees it. Often at first, then for half a minute, for slow connections. An even number, so the last one leaves the real value.
 */
export const NUDGES:readonly number[]=[300,600,1000,1500,2000,2700,3500,4500,6000,8000,11_000,15_000,20_000,30_000];
export const nudgePatch=(x:number,i:number)=>({viewmodel:{x:i%2?x:x>RANGES.vmX[0]?x-.001:x+.001}});
/** Every option at once: SkinHub ignores what did not change, and merges the rest without reloading the item. */
export const optionsPatch=(o:ViewerOptions&{quality:Quality},scale=1.5)=>({
 agent:{id:o.agent},gloves:o.glove?{type:o.glove[0],paintIndex:o.glove[1],...(o.glove[2]===undefined?{}:{float:o.glove[2]}),...(o.glove[3]===undefined?{}:{seed:o.glove[3]})}:null,
 settings:{environment:{map:o.map,background:o.map&&o.backdrop?o.map:'transparent',rain:o.rain,motion:o.motion&&o.quality!=='saver'},
  // The glow may leave the skin's outline only over a map; over our page it would be a halo.
  quality:{renderScale:scale,bloom:o.quality==='saver'?0:o.bloom,bloomSpill:o.map&&o.backdrop?1:0,shadows:o.shadows&&o.quality!=='saver',compositeQuality:o.quality==='ultra'||o.quality==='high'?'full':'half'},
  autoRotation:{enabled:o.spin,speed:1,direction:'Right'},
  camera:{fov:o.fov,defaultZoom:o.zoom},sound:{enabled:o.sound,volume:o.volume}},
 viewmodel:{fov:o.vmFov,x:o.vmX,y:o.vmY,z:o.vmZ,leftHanded:o.left}});
export type Subject='gun'|'knife'|'glove';
export const subjectOf=(title:string):Subject=>/^★.*(Gloves|Hand Wraps)/.test(title)?'glove':title.startsWith('★')?'knife':'gun';
/** The sides you can ask for; the first is the one the viewer opens with. First person has none. */
export const sidesOf=(view:ViewName,subject:Subject):readonly string[]=>view==='hands'?[]:view==='agent'?['front','right','back','left']:
 subject==='glove'?['back','palm','top','bottom']:subject==='knife'?['right','left','top','bottom','tip','handle']:['left','right','top','bottom','muzzle','stock'];
/** A chosen side stays pinned over there, so a change of view has to put its own first side. */
export const viewPatch=(view:ViewName,subject:Subject,pinned:boolean)=>{const side=pinned?sidesOf(view,subject)[0]:undefined;return side?{view,settings:{camera:{side}}}:{view}};
/**
 * The best quality this device draws with time to spare (16 ms is 60 frames a second). `speed` comes from gpu-speed.ts.
 * Measured together on an RTX 3060: 2.5 in our test, and the viewer took about 1.2 ms plus 0.2 per million pixels. Its
 * test runs with the card half asleep, so slower ones are judged a little worse than they are. `down`: steps lost to
 * real stutter.
 */
export function autoQuality(speed:number|null,width:number,height:number,density:number,light:boolean,down=0):Quality{
 const takes=(q:Quality)=>(speed??0)*(.5+.09*width*height*renderScale(q,width,height,density,light)**2/1e6);
 // «Ultra» is only by hand (S26-AS): it draws four times the pixels for a difference that is hard to see.
 const best:Quality=speed===null?'balanced':takes('high')<=(light?14:9)?'high':takes('balanced')<=14?'balanced':'saver';
 return QUALITIES[Math.min(QUALITIES.length-1,QUALITIES.indexOf(best)+down)]!;
}
/** Real stutter: under 25 frames a second on a phone (saving battery it goes at 30 on purpose), under 40 on a computer. */
export const stutters=(times:readonly number[],light=true)=>{const gaps=times.slice(1).map((t,i)=>t-times[i]!).sort((a,b)=>a-b);return gaps.length>=8&&gaps[gaps.length>>1]!>(light?40:25)};
/**
 * How sharp to draw a box of this size: what the screen can show and a little more, within a budget of pixels, so a big
 * monitor in full screen does not get slow. Measured on 2026-12-26: 7 million pixels take 2.7 ms on an RTX 3060.
 */
export function renderScale(quality:Quality,width:number,height:number,density:number,light:boolean):number{
 const [want,budget]=({ultra:[3,light?5e6:16e6],high:[light?density:Math.max(density,1.5),light?3.5e6:5e6],balanced:[1.5,light?1.6e6:4e6],saver:[1,1.2e6]} as const satisfies Record<Quality,readonly [number,number]>)[quality];
 const most=Math.sqrt(budget/Math.max(1,width*height));
 return Math.round(Math.min(3,Math.max(.75,Math.min(want,most)))*20)/20;
}
