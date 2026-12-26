'use client';
import {useCallback,useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {tr} from '../i18n';
import {VIEWER_ORIGIN,viewerEvent} from '../preview';
import {DEFAULT_AGENTS,MAPS,RANGES,VIEWER_PROTOCOL,defaults,optionsPatch,readOptions,sidesOf,subjectOf,viewPatch,type RangeKey,type ViewName,type ViewerOptions} from '../viewer-options';
/** The viewer says hello as soon as its page runs: past this, it is down or blocked. */
const HELLO_MS=15_000;
/** Models and textures are heavy the first time. The photo is on screen meanwhile. */
const READY_MS=60_000;
const STORE='skintandem.viewer3d';
type Panel='map'|'agent'|'glove'|'side'|'more';
type Catalog={prefix:string;agents:[number,string,'T'|'CT',string][];gloves:[string,number,string,string][]};
let catalog:Promise<Catalog>|null=null;
const loadCatalog=()=>catalog??=fetch('/assets/viewer-catalog.json').then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json() as Promise<Catalog>}).catch(e=>{catalog=null;throw e});
/** Phones and people who save data. */
const lightDevice=()=>typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches||!!(navigator as {connection?:{saveData?:boolean}}).connection?.saveData;
const Icon=({d}:{d:string})=><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
const ICONS={map:'M9 4 3 6.5v13L9 17l6 2.5 6-2.500v-13L15 6.5 9 4Zm0 0v13m6-10.500v13',agent:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8c.6-3.6 3.8-5.5 8-5.500s7.4 1.9 8 5.5',
 glove:'M7 20v-5l-2.5-4a1.4 1.4 0 0 1 2.3-1.600L8 11V5.500a1.3 1.3 0 0 1 2.6 0V10V4.300a1.3 1.3 0 0 1 2.6 0V10V5.300a1.3 1.3 0 0 1 2.6 0V11V7.500a1.3 1.3 0 0 1 2.6 0V15l-1.4 5Z',
 side:'M4 12a8 8 0 0 1 14-5.300L20 9m0-5v5h-5M20 12a8 8 0 0 1-14 5.300L4 15m0 5v-5h5',more:'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 9.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm-7 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
 photo:'M4 8h3l2-3h6l2 3h3v11H4V8Zm8 8.500a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',full:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5'};
/**
 * SkinHub's 3D viewer in a frame (S26-AL) with our controls over it (S26-AM). It only mounts after a click, so the
 * listener is there before its first message. `onFail`: it did not answer or cannot draw this item.
 */
export default function Viewer3D({src,title,poster,onPhoto,onView,onFail}:{src:string;title:string;poster:string|null;onPhoto:()=>void;onView:(v:ViewName)=>void;onFail:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null),stage=useRef<HTMLDivElement>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),fail=useRef(onFail),drawn=useRef(false);
 const [shown,setShown]=useState(false),[busy,setBusy]=useState(true),[linked,setLinked]=useState(false);
 const [view,setView]=useState<ViewName>('gun'),[side,setSide]=useState<string|null>(null),[panel,setPanel]=useState<Panel|null>(null),[full,setFull]=useState(false);
 const [options,setOptions]=useState<ViewerOptions>(()=>{let saved=null;try{saved=localStorage.getItem(STORE)}catch{/* private window */}return readOptions(saved,typeof window!=='undefined'&&lightDevice())});
 const subject=subjectOf(title),sides=sidesOf(view,subject);
 useEffect(()=>{fail.current=onFail},[onFail]);
 const send=useCallback((patch:object)=>frame.current?.contentWindow?.postMessage({channel:'skinhub-viewer',v:VIEWER_PROTOCOL,from:'host',type:'set',patch},VIEWER_ORIGIN),[]);
 const wait=useCallback(()=>{clearTimeout(timer.current);setBusy(true);timer.current=setTimeout(()=>{if(drawn.current)setBusy(false);else fail.current()},READY_MS)},[]);
 useEffect(()=>{
  timer.current=setTimeout(()=>fail.current(),HELLO_MS);
  let greeted=false;
  const listen=(e:MessageEvent)=>{
   if(e.origin!==VIEWER_ORIGIN||e.source!==frame.current?.contentWindow)return;
   const event=viewerEvent(e.data);if(!event)return;
   if(event==='hello'){
    if(greeted)return;
    greeted=true;wait();
    // Another version would blank the viewer at our first message: then the skin is shown without controls.
    if((e.data as {v?:unknown}).v===VIEWER_PROTOCOL)setLinked(true);
   }else{clearTimeout(timer.current);if(event==='failed'){if(!greeted||(e.data as {type?:unknown}).type==='error')fail.current()}else{drawn.current=true;setShown(true);setBusy(false)}}
  };
  window.addEventListener('message',listen);
  return()=>{clearTimeout(timer.current);window.removeEventListener('message',listen)};
 },[wait]);
 useEffect(()=>{if(linked)send(optionsPatch(options));try{localStorage.setItem(STORE,JSON.stringify(options))}catch{/* private window */}},[linked,options,send]);
 useEffect(()=>{const on=()=>setFull(!!stage.current&&document.fullscreenElement===stage.current);document.addEventListener('fullscreenchange',on);return()=>document.removeEventListener('fullscreenchange',on)},[]);
 // Escape closes the panel first; the dialog leaves it to us while there is one.
 useEffect(()=>{if(!panel)return;const k=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setPanel(null)}};window.addEventListener('keydown',k,true);return()=>window.removeEventListener('keydown',k,true)},[panel]);
 const change=(x:Partial<ViewerOptions>)=>setOptions(o=>({...o,...x}));
 const look=(v:ViewName)=>{if(v===view)return;wait();send(viewPatch(v,subject,side!==null));if(side!==null&&v!=='hands')setSide(sidesOf(v,subject)[0]!);setView(v);onView(v)};
 const turn=(s:string)=>{setSide(s);send({settings:{camera:{side:s}}})};
 const toggle=(p:Panel)=>setPanel(x=>x===p?null:p);
 const sideNames:Record<string,string>={left:tr('Left'),right:tr('Right'),top:tr('Top'),bottom:tr('Bottom'),muzzle:tr('Muzzle'),stock:tr('Stock'),tip:tr('Tip'),handle:tr('Handle'),front:tr('Front'),back:tr('Rear'),palm:tr('Palm')};
 const names:Record<Panel,string>={map:tr('Map'),agent:tr('Agent'),glove:tr('Gloves'),side:tr('Angle'),more:tr('Settings')};
 const tools:Panel[]=['map','agent',...(subject==='glove'?[]:['glove' as const]),...(sides.length?['side' as const]:[]),'more'];
 const open=panel&&tools.includes(panel)?panel:null;
 const range=(k:RangeKey,label:string)=><label className="v3-range"><span>{label}</span><output>{Math.round(options[k]*100)/100}</output><input type="range" min={RANGES[k][0]} max={RANGES[k][1]} step={RANGES[k][2]} value={options[k]} onChange={e=>change({[k]:Number(e.target.value)})}/></label>;
 const check=(k:'backdrop'|'shadows'|'rain'|'sound'|'left',label:string)=><label className="v3-check"><input type="checkbox" checked={options[k]} onChange={e=>change({[k]:e.target.checked})}/><span>{label}</span></label>;
 return <div ref={stage} className={'ld-viewer-stage live v3'+(open?' v3-open':'')}>
  {/* The sandbox stops the frame from taking this tab elsewhere; its logo still opens in a new one. */}
  <iframe ref={frame} className={'ld-viewer-frame'+(shown?' ready':'')} src={src} title={tr('3D view of ')+title} allow="autoplay; fullscreen"
   sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-pointer-lock"/>
  {!shown&&poster&&<img src={poster} alt="" referrerPolicy="no-referrer"/>}
  {busy&&<span className="v3-loading" role="status">{tr('Loading 3D view…')}</span>}
  <div className="v3-corner">
   <button type="button" onClick={onPhoto} title={tr('Photo')} aria-label={tr('Photo')}><Icon d={ICONS.photo}/></button>
   {typeof document!=='undefined'&&document.fullscreenEnabled&&<button type="button" aria-pressed={full} title={tr('Full screen')} aria-label={tr('Full screen')} onClick={()=>{void(full?document.exitFullscreen():stage.current?.requestFullscreen())?.catch(()=>{})}}><Icon d={ICONS.full}/></button>}
  </div>
  {linked&&<>
   {open&&<section className={'v3-panel v3-'+open} aria-label={names[open]}>
    <header><strong>{names[open]}</strong><button type="button" aria-label={tr('Close')} onClick={()=>setPanel(null)}>×</button></header>
    <div className="v3-body">
     {open==='map'&&<>{check('backdrop',tr('Show the map behind the skin'))}<p>{tr('Without it, the map only lights the skin. The background is a video and uses more data.')}</p>
      <div className="v3-maps"><button type="button" aria-pressed={options.map===null} onClick={()=>change({map:null})}><i/>{tr('Studio light')}</button>
       {MAPS.map(([name,a,b])=><button key={name} type="button" aria-pressed={options.map===name} onClick={()=>change({map:name})}><i style={{'--a':a,'--b':b} as CSSProperties}/>{name}</button>)}</div></>}
     {open==='agent'&&<Choices kind="agent" value={String(options.agent)} pick={v=>{change({agent:Number(v)});if(view==='gun')look('agent');else if(view==='agent'&&Number(v)!==options.agent)wait()}}/>}
     {open==='glove'&&<Choices kind="glove" value={options.glove?options.glove.join(':'):''} pick={v=>{const [m,p]=v.split(':');change({glove:m&&p?[m,Number(p)]:null});if(view==='gun')look('hands')}}/>}
     {open==='side'&&<div className="v3-sides">{sides.map(s=><button key={s} type="button" aria-pressed={side===s} onClick={()=>turn(s)}>{sideNames[s]}</button>)}</div>}
     {open==='more'&&<>
      <Group name={tr('Lighting')}>{range('bloom',tr('Glow'))}{check('shadows',tr('Shadows'))}{check('rain',tr('Rain on the maps where it rains'))}</Group>
      {view!=='hands'&&<Group name={tr('Camera')}>{range('zoom',tr('Zoom'))}{range('fov',tr('Field of view'))}</Group>}
      {view==='hands'&&<><Group name={tr('Hands')}>{range('vmFov','viewmodel_fov')}{range('vmX','viewmodel_offset_x')}{range('vmY','viewmodel_offset_y')}{range('vmZ','viewmodel_offset_z')}{check('left',tr('Left hand'))}</Group>
       <Group name={tr('Sound')}>{check('sound',tr('Shots and reloads'))}{options.sound&&range('volume',tr('Volume'))}</Group></>}
      <button type="button" className="btn sm" onClick={()=>setOptions(defaults(lightDevice()))}>{tr('Reset everything')}</button></>}
    </div></section>}
   {view==='hands'&&!open&&subject!=='glove'&&<p className="v3-keys">{subject==='knife'?tr('Click the view first: click to attack, F to inspect'):tr('Click the view first: click to shoot, R to reload, F to inspect')}</p>}
   <div className="v3-bar">
    <div className="segment" role="group" aria-label={tr('View')}>{([['gun',subject==='gun'?tr('Weapon'):subject==='knife'?tr('Knife'):tr('Gloves')],['hands',tr('In hands')],['agent',tr('With an agent')]] as [ViewName,string][]).map(([v,label])=><button key={v} type="button" className={view===v?'active':''} aria-pressed={view===v} onClick={()=>look(v)}>{label}</button>)}</div>
    <div className="v3-tools">{tools.map(p=><button key={p} type="button" aria-expanded={open===p} onClick={()=>toggle(p)}><Icon d={ICONS[p]}/><span>{names[p]}</span></button>)}</div>
   </div></>}
 </div>;
}
const Group=({name,children}:{name:string;children:ReactNode})=><fieldset className="v3-group"><legend>{name}</legend>{children}</fieldset>;
/** Agents by team, or gloves, with Steam's pictures. */
function Choices({kind,value,pick}:{kind:'agent'|'glove';value:string;pick:(v:string)=>void}){
 const [data,setData]=useState<Catalog|null>(null),[failed,setFailed]=useState(false),[query,setQuery]=useState('');
 useEffect(()=>{let on=true;loadCatalog().then(x=>{if(on)setData(x)},()=>{if(on)setFailed(true)});return()=>{on=false}},[]);
 const icon=(x:string)=>'https://community.cloudflare.steamstatic.com/economy/image/'+(x.startsWith('~')?data!.prefix+x.slice(1):x)+'/128fx128f';
 const rows:{id:string;name:string;team:string;image:string|null}[]=kind==='agent'
  ?[{id:String(DEFAULT_AGENTS.T),name:tr('Default agent (T)'),team:'T',image:null},{id:String(DEFAULT_AGENTS.CT),name:tr('Default agent (CT)'),team:'CT',image:null},...(data?.agents??[]).map(([id,name,team,x])=>({id:String(id),name,team,image:icon(x)}))]
  :[{id:'',name:tr('The agent’s own gloves'),team:'',image:null},...(data?.gloves??[]).map(([m,p,name,x])=>({id:m+':'+p,name,team:'',image:icon(x)}))];
 const words=query.toLowerCase().split(/\s+/).filter(Boolean),list=rows.filter(r=>words.every(w=>r.name.toLowerCase().includes(w)));
 return <>
  <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr('Search by name')} aria-label={tr('Search by name')}/>
  {failed&&<p role="status">{tr('The list could not be loaded. Close this panel and open it again.')}</p>}
  {(kind==='agent'?['T','CT']:['']).map(team=>{const some=list.filter(r=>r.team===team);return some.length>0&&<div key={team} className="v3-choices">{team&&<h4>{team==='T'?tr('Terrorists'):tr('Counter-Terrorists')}</h4>}
   {some.map(r=><button key={r.id} type="button" aria-pressed={r.id===value} title={r.name} onClick={()=>pick(r.id)}>{r.image?<img src={r.image} loading="lazy" alt="" referrerPolicy="no-referrer"/>:<i aria-hidden="true">{team||'—'}</i>}<span>{r.name}</span></button>)}</div>})}
  {!list.length&&<p>{tr('Nothing with that name.')}</p>}
 </>;
}
