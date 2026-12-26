'use client';
import {useCallback,useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {tr} from '../i18n';
import {VIEWER_ORIGIN,viewerEvent} from '../preview';
import {ownChoices,ownItems,type ViewerCatalog as Catalog} from '../own-items';
import {gpuSpeed} from '../gpu-speed';
import {DEFAULT_AGENTS,MAPS,QUALITIES,autoQuality,stutters,RANGES,VIEWER_PROTOCOL,defaults,losesGloves,withScene,writeOptions,optionsPatch,parseGlove,readOptions,renderScale,sidesOf,subjectOf,viewPatch,type Quality,type RangeKey,type Subject,type ViewName,type ViewerOptions} from '../viewer-options';
/** The viewer says hello as soon as its page runs: past this, it is down or blocked. */
const HELLO_MS=15_000;
/** Models and textures are heavy the first time. The photo is on screen meanwhile. */
const READY_MS=60_000;
const STORE='skintandem.viewer3d';
type Panel='map'|'agent'|'glove'|'side'|'more';
let catalog:Promise<Catalog>|null=null;
const loadCatalog=()=>catalog??=fetch('/assets/viewer-catalog.json').then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json() as Promise<Catalog>}).catch(e=>{catalog=null;throw e});
/** Phones and people who save data. */
const lightDevice=()=>typeof window!=='undefined'&&(typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches||!!(navigator as {connection?:{saveData?:boolean}}).connection?.saveData);
const Icon=({d}:{d:string})=><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
const ICONS={map:'M9 4 3 6.5v13L9 17l6 2.5 6-2.500v-13L15 6.5 9 4Zm0 0v13m6-10.500v13',agent:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8c.6-3.6 3.8-5.5 8-5.500s7.4 1.9 8 5.5',
 glove:'M7 20v-5l-2.5-4a1.4 1.4 0 0 1 2.3-1.600L8 11V5.500a1.3 1.3 0 0 1 2.6 0V10V4.300a1.3 1.3 0 0 1 2.6 0V10V5.300a1.3 1.3 0 0 1 2.6 0V11V7.500a1.3 1.3 0 0 1 2.6 0V15l-1.4 5Z',
 side:'M4 12a8 8 0 0 1 14-5.300L20 9m0-5v5h-5M20 12a8 8 0 0 1-14 5.300L4 15m0 5v-5h5',more:'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 9.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm-7 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
 full:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5'};
/** Weapon, in hands or with an agent. */
function ModeBar({mode,subject,pick,only}:{mode:ViewName;subject:Subject;pick:(m:ViewName)=>void;only?:readonly ViewName[]}){
 const all:[ViewName,string][]=[['gun',subject==='gun'?tr('Weapon'):subject==='knife'?tr('Knife'):tr('Gloves')],['hands',tr('In hands')],['agent',tr('Agent')]];
 return <div className="segment" role="group" aria-label={tr('View')}>{all.filter(([m])=>!only||only.includes(m)).map(([m,label])=><button key={m} type="button" className={mode===m?'active':''} aria-pressed={mode===m} onClick={()=>pick(m)}>{label}</button>)}</div>;
}
/**
 * SkinHub's 3D viewer in a frame (S26-AL) with our controls over it (S26-AM). It only mounts after a click, so the
 * listener is there before its first message. `src` already names the first view. `onFail`: it did not answer or cannot draw it.
 */
export default function Viewer3D({src,title,poster,mode,onMode,onFail}:{src:string;title:string;poster:string|null;mode:ViewName;onMode:(m:ViewName)=>void;onFail:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null),stage=useRef<HTMLDivElement>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),fail=useRef(onFail),drawn=useRef(false);
 const [shown,setShown]=useState(false),[busy,setBusy]=useState(true),[linked,setLinked]=useState(false);
 const [view,setView]=useState<ViewName>(mode),[side,setSide]=useState<string|null>(null),[panel,setPanel]=useState<Panel|null>(null),[full,setFull]=useState(false);
 const [light]=useState(lightDevice),[size,setSize]=useState<[number,number]>([0,0]);
 const [options,setOptions]=useState<ViewerOptions>(()=>{let saved=null;try{saved=localStorage.getItem(STORE)}catch{/* private window */}return readOptions(saved)});
 const [address,setAddress]=useState(()=>withScene(src,options)),bare=useRef(src),/** The view to go to once the one in between is on screen. */next=useRef<object|null>(null);
 const dressed=useRef({agent:options.agent,glove:options.glove?.join(':')??'',at:-Infinity});
 const subject=subjectOf(title),sides=sidesOf(view,subject);
 useEffect(()=>{fail.current=onFail},[onFail]);
 const send=useCallback((patch:object)=>frame.current?.contentWindow?.postMessage({channel:'skinhub-viewer',v:VIEWER_PROTOCOL,from:'host',type:'set',patch},VIEWER_ORIGIN),[]);
 const wait=useCallback(()=>{clearTimeout(timer.current);setBusy(true);timer.current=setTimeout(()=>{if(drawn.current)setBusy(false);else fail.current()},READY_MS)},[]);
 useEffect(()=>{
  timer.current=setTimeout(()=>fail.current(),HELLO_MS);
  let greeted=false,scene=true;
  const listen=(e:MessageEvent)=>{
   if(e.origin!==VIEWER_ORIGIN||e.source!==frame.current?.contentWindow)return;
   const event=viewerEvent(e.data);if(!event)return;
   // It does not know our map, agent or gloves any more: the skin on its own, before giving up.
   if(event==='failed'&&!greeted&&scene){scene=false;clearTimeout(timer.current);timer.current=setTimeout(()=>fail.current(),HELLO_MS);setAddress(bare.current);return}
   if(event==='hello'){
    if(greeted)return;
    greeted=true;wait();
    // Another version would blank the viewer at our first message: then the skin is shown without controls.
    if((e.data as {v?:unknown}).v===VIEWER_PROTOCOL)setLinked(true);
   }else if(event==='ready'&&next.current){const patch=next.current;next.current=null;wait();send(patch);
   }else{clearTimeout(timer.current);if(event==='failed'){if(!greeted||(e.data as {type?:unknown}).type==='error')fail.current()}else{drawn.current=true;setShown(true);setBusy(false)}}
  };
  window.addEventListener('message',listen);
  return()=>{clearTimeout(timer.current);window.removeEventListener('message',listen)};
 },[wait,send]);
 // Sharpness follows the box: turning the phone or going full screen changes it.
 useEffect(()=>{
  const box=stage.current;if(!box||typeof ResizeObserver==='undefined')return;let later:ReturnType<typeof setTimeout>|undefined;
  const seen=new ResizeObserver(([e])=>{const {width,height}=e!.contentRect;if(!width||!height)return;clearTimeout(later);later=setTimeout(()=>setSize([Math.round(width),Math.round(height)]),150)});
  seen.observe(box);return()=>{clearTimeout(later);seen.disconnect()};
 },[]);
 // S26-AN (Marc): the quality picks itself, from a test of the graphics card and from how it really goes.
 const [speed,setSpeed]=useState<number|null>(null),[down,setDown]=useState(0);
 useEffect(()=>{setSpeed(gpuSpeed())},[]);
 const density=typeof window==='undefined'?1:window.devicePixelRatio||1;
 const quality:Quality=options.quality==='auto'?autoQuality(speed,size[0]||800,size[1]||600,density,light,down):options.quality;
 const scale=renderScale(quality,size[0]||800,size[1]||600,density,light);
 useEffect(()=>{
  if(options.quality!=='auto'||busy||down>1||quality==='saver')return;
  let id=0;const times:number[]=[],late=setTimeout(()=>{const from=performance.now(),tick=(t:number)=>{times.push(t);if(document.hidden)return;if(t-from<2500)id=requestAnimationFrame(tick);else if(stutters(times,light))setDown(d=>d+1)};id=requestAnimationFrame(tick)},1500);
  return()=>{clearTimeout(late);cancelAnimationFrame(id)};
 },[options.quality,options.map,options.motion,view,light,busy,down,quality]);
 // The video goes first when the computer cannot keep up.
 const motion=options.motion&&!(options.quality==='auto'&&down>0);
 useEffect(()=>{
  if(!linked)return;
  const patch=optionsPatch({...options,quality,motion},scale),was=dressed.current,glove=options.glove?.join(':')??'',now=performance.now(),agent=was.agent!==options.agent;
  const lost=losesGloves(view,options.glove,agent,was.glove!==glove,now-was.at);
  dressed.current={agent:options.agent,glove,at:agent?now:was.at};
  if(!lost){send(patch);return}
  // Leaving first person and coming back puts them on again. It has to be drawn in between: going back sooner, SkinHub stays
  // behind its own loading sign for ever.
  next.current={view:'hands'};wait();send({...patch,view:'gun'});
 },[linked,options,quality,motion,scale,view,send,wait]);
 useEffect(()=>{try{localStorage.setItem(STORE,writeOptions(options))}catch{/* private window */}},[options]);
 // A view chosen while it loads waits for the viewer to answer.
 useEffect(()=>{if(!linked||mode===view)return;const patch=viewPatch(mode,subject,side!==null);if(next.current)next.current=mode==='gun'?null:patch;else{wait();send(patch)}if(side!==null&&mode!=='hands')setSide(sidesOf(mode,subject)[0]!);setView(mode)},[linked,mode,view,side,subject,send,wait]);
 useEffect(()=>{const on=()=>setFull(!!stage.current&&document.fullscreenElement===stage.current);document.addEventListener('fullscreenchange',on);return()=>document.removeEventListener('fullscreenchange',on)},[]);
 // Escape closes the panel first; the dialog leaves it to us while there is one.
 useEffect(()=>{if(!panel)return;const k=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setPanel(null)}};window.addEventListener('keydown',k,true);return()=>window.removeEventListener('keydown',k,true)},[panel]);
 const change=(x:Partial<ViewerOptions>)=>setOptions(o=>({...o,...x}));
 const turn=(s:string)=>{setSide(s);send({settings:{camera:{side:s}}})};
 const toggle=(p:Panel)=>setPanel(x=>x===p?null:p);
 const sideNames:Record<string,string>={left:tr('Left'),right:tr('Right'),top:tr('Top'),bottom:tr('Bottom'),muzzle:tr('Muzzle'),stock:tr('Stock'),tip:tr('Tip'),handle:tr('Handle'),front:tr('Front'),back:tr('Rear'),palm:tr('Palm')};
 const names:Record<Panel,string>={map:tr('Map'),agent:tr('Agents'),glove:tr('Gloves'),side:tr('Angle'),more:tr('Settings')};
 const qualityNames:Record<Quality,string>={ultra:'Ultra',high:tr('High'),balanced:tr('Balanced'),saver:tr('Saver')};
 const tools:Panel[]=['map','agent',...(subject==='glove'?[]:['glove' as const]),...(sides.length?['side' as const]:[]),'more'];
 const open=panel&&tools.includes(panel)?panel:null;
 const range=(k:RangeKey,label:string)=><label className="v3-range"><span>{label}</span><output>{Math.round(options[k]*100)/100}</output><input type="range" min={RANGES[k][0]} max={RANGES[k][1]} step={RANGES[k][2]} value={options[k]} onChange={e=>change({[k]:Number(e.target.value)})}/></label>;
 const check=(k:'backdrop'|'motion'|'spin'|'shadows'|'rain'|'sound'|'left',label:string)=><label className="v3-check"><input type="checkbox" checked={options[k]} onChange={e=>change({[k]:e.target.checked})}/><span>{label}</span></label>;
 return <div ref={stage} className={'ld-viewer-stage live v3'+(open?' v3-open':'')}>
  {/* The sandbox stops the frame from taking this tab elsewhere; its logo still opens in a new one. */}
  <iframe ref={frame} className={'ld-viewer-frame'+(shown?' ready':'')} src={address} title={tr('3D view of ')+title} allow="autoplay; fullscreen"
   sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-pointer-lock"/>
  {!shown&&poster&&<img src={poster} alt="" referrerPolicy="no-referrer"/>}
  {busy&&<span className="v3-loading" role="status">{tr('Loading 3D view…')}</span>}
  <div className="v3-corner">
   {typeof document!=='undefined'&&document.fullscreenEnabled&&<button type="button" aria-pressed={full} title={tr('Full screen')} aria-label={tr('Full screen')} onClick={()=>{void(full?document.exitFullscreen():stage.current?.requestFullscreen())?.catch(()=>{})}}><Icon d={ICONS.full}/></button>}
  </div>
  {linked&&<>
   {open&&<section className={'v3-panel v3-'+open} aria-label={names[open]}>
    <header><strong>{names[open]}</strong><button type="button" aria-label={tr('Close')} onClick={()=>setPanel(null)}>×</button></header>
    <div className="v3-body">
     {open==='map'&&<>{check('backdrop',tr('Show the map behind the skin'))}{options.map&&options.backdrop&&quality!=='saver'&&<>{check('motion',tr('Moving background'))}<p>{tr('It is a video of 30 to 60 MB. Without it, the map is a still picture.')}</p></>}
      <div className="v3-maps"><button type="button" aria-pressed={options.map===null} onClick={()=>change({map:null})}><i/>{tr('Studio light')}</button>
       {MAPS.map(([name,a,b])=><button key={name} type="button" aria-pressed={options.map===name} onClick={()=>change({map:name})}><i style={{'--a':a,'--b':b} as CSSProperties}/>{name}</button>)}</div></>}
     {open==='agent'&&<Choices kind="agent" value={String(options.agent)} pick={v=>{setPanel(null);change({agent:Number(v)});if(view==='gun')onMode('agent');else if(view==='agent'&&Number(v)!==options.agent)wait()}}/>}
     {open==='glove'&&<Choices kind="glove" value={options.glove?options.glove.join(':'):''} pick={v=>{setPanel(null);change({glove:parseGlove(v)});if(view==='gun')onMode('hands')}}/>}
     {open==='side'&&<div className="v3-sides">{sides.map(s=><button key={s} type="button" aria-pressed={side===s} onClick={()=>turn(s)}>{sideNames[s]}</button>)}</div>}
     {open==='more'&&<>
      <Group name={tr('Graphics')}><div className="v3-quality"><button type="button" className="v3-auto" aria-pressed={options.quality==='auto'} onClick={()=>{setDown(0);change({quality:'auto'})}}>{options.quality==='auto'?tr('Automatic for your device: {0}',qualityNames[quality]):tr('Automatic for your device')}</button>{QUALITIES.map(q=><button key={q} type="button" aria-pressed={options.quality===q} onClick={()=>change({quality:q})}>{qualityNames[q]}</button>)}</div>{quality==='saver'&&<p>{tr('No glow, shadows or video: for slow devices.')}</p>}</Group>
      <Group name={tr('Lighting')}>{quality!=='saver'&&<>{range('bloom',tr('Glow'))}{check('shadows',tr('Shadows'))}</>}{check('rain',tr('Rain on the maps where it rains'))}</Group>
      {view!=='hands'&&<Group name={tr('Camera')}>{check('spin',tr('Turn by itself'))}{range('zoom',tr('Zoom'))}{range('fov',tr('Field of view'))}</Group>}
      {view==='hands'&&<><Group name={tr('Hands')}>{range('vmFov','viewmodel_fov')}{range('vmX','viewmodel_offset_x')}{range('vmY','viewmodel_offset_y')}{range('vmZ','viewmodel_offset_z')}{check('left',tr('Left hand'))}</Group>
       <Group name={tr('Sound')}>{check('sound',tr('Shots and reloads'))}{options.sound&&range('volume',tr('Volume'))}</Group></>}
      <button type="button" className="btn sm" onClick={()=>setOptions(defaults())}>{tr('Reset everything')}</button></>}
    </div></section>}
   {view==='hands'&&!open&&subject!=='glove'&&<p className="v3-keys">{subject==='knife'?tr('Click the view first: click to attack, F to inspect'):tr('Click the view first: click to shoot, R to reload, F to inspect')}</p>}
  </>}
  <div className="v3-bar">
   {/* Shown but not linked: it speaks another version, and only the first view can be seen. */}
   <ModeBar mode={mode} subject={subject} pick={onMode} only={shown&&!linked?[view]:undefined}/>
   {linked&&<div className="v3-tools">{tools.map(p=><button key={p} type="button" aria-expanded={open===p} onClick={()=>toggle(p)}><Icon d={ICONS[p]}/><span>{names[p]}</span></button>)}</div>}
  </div>
 </div>;
}
const Group=({name,children}:{name:string;children:ReactNode})=><fieldset className="v3-group"><legend>{name}</legend>{children}</fieldset>;
/** Which of the two lists was open last, for as long as the page lives. */
let lastList:'all'|'own'='all';
/** Agents by team, or gloves, with Steam's pictures: all of them, or the ones in your inventory (S26-AP). */
function Choices({kind,value,pick}:{kind:'agent'|'glove';value:string;pick:(v:string)=>void}){
 const [data,setData]=useState<Catalog|null>(null),[failed,setFailed]=useState(false),[query,setQuery]=useState(''),[list,setList]=useState(lastList);
 useEffect(()=>{let on=true;loadCatalog().then(x=>{if(on)setData(x)},()=>{if(on)setFailed(true)});return()=>{on=false}},[]);
 const items=ownItems(),own=items&&data?ownChoices(kind,items,data):[],mine=!!items&&list==='own';
 const icon=(x:string)=>'https://community.cloudflare.steamstatic.com/economy/image/'+(x.startsWith('~')?data!.prefix+x.slice(1):x)+'/128fx128f';
 type Row={id:string;name:string;team:string;detail?:string;image:string|null};
 const rows:Row[]=mine?own.map(x=>({...x,team:'',image:icon(x.image)})):kind==='agent'
  ?[{id:String(DEFAULT_AGENTS.T),name:tr('Default agent (T)'),team:'T',image:null},{id:String(DEFAULT_AGENTS.CT),name:tr('Default agent (CT)'),team:'CT',image:null},...(data?.agents??[]).map(([id,name,team,x])=>({id:String(id),name,team,image:icon(x)}))]
  :[{id:'',name:tr('The agent’s own gloves'),team:'',image:null},...(data?.gloves??[]).map(([m,p,name,x])=>({id:m+':'+p,name,team:'',image:icon(x)}))];
 const words=query.toLowerCase().split(/\s+/).filter(Boolean),found=rows.filter(r=>words.every(w=>r.name.toLowerCase().includes(w)));
 const show=(l:'all'|'own')=>{lastList=l;setList(l);setQuery('')};
 return <>
  {items&&<div className="segment v3-lists" role="group" aria-label={tr('Which ones')}><button type="button" className={mine?'':'active'} aria-pressed={!mine} onClick={()=>show('all')}>{tr('All of them')}</button><button type="button" className={mine?'active':''} aria-pressed={mine} onClick={()=>show('own')}>{tr('Mine')}{data&&<span>{own.length}</span>}</button></div>}
  {rows.length>6&&<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr('Search by name')} aria-label={tr('Search by name')}/>}
  {failed&&<p role="status">{tr('The list could not be loaded. Close this panel and open it again.')}</p>}
  {(kind==='agent'&&!mine?['T','CT']:['']).map(team=>{const some=found.filter(r=>r.team===team);return some.length>0&&<div key={team} className="v3-choices">{team&&<h4>{team==='T'?tr('Terrorists'):tr('Counter-Terrorists')}</h4>}
   {some.map(r=><button key={r.id} type="button" aria-pressed={r.id===value} title={r.name} onClick={()=>pick(r.id)}>{r.image?<img src={r.image} loading="lazy" alt="" referrerPolicy="no-referrer"/>:<i aria-hidden="true">{team||'—'}</i>}<span>{r.name}</span>{r.detail&&<small>{r.detail}</small>}</button>)}</div>})}
  {!found.length&&!failed&&(data||!mine)&&<p>{mine&&!own.length?(kind==='agent'?tr('There are no agents in your inventory.'):tr('There are no gloves in your inventory.')):tr('Nothing with that name.')}</p>}
 </>;
}
