import {safeInspectLink} from './api-types';
// Send only an item certificate, never an account, asset ID, or trade URL.
export function inspectURL(value?:string|null){
 const link=safeInspectLink(value);
 return link?link.replace('steam://run/730//','steam://rungame/730/76561202255233023/'):null;
}
export function renderURL(value:string|null,view:'front'|'back',key?:string){
 const inspect=inspectURL(value);
 if(!inspect||!key||!/^cs2pk_[a-zA-Z0-9_-]{1,58}$/.test(key))return null;
 const params=new URLSearchParams({inspect:inspect.replace('%20',' '),view,bg:'transparent',w:'1600',h:'1000',key});
 return 'https://inspekt.gg/api/still?'+params.toString().replace(/\+/g,'%20');
}
/** S26-AL: SkinHub's free 3D viewer (https://skinhub.gg/docs/embed). The only site the CSP lets us frame. */
export const VIEWER_ORIGIN='https://skinhub.gg';
type Viewable={title:string;wear?:string|null;inspect_link?:string|null;view_code?:string|null;float?:number|string|null;paint_seed?:number|null;paint_index?:number|null};
/** What tells the viewer everything that is on the weapon, stickers and charm included. */
export function viewCode(item:Pick<Viewable,'inspect_link'|'view_code'>):string|null{
 const link=safeInspectLink(item.inspect_link);
 return link?link.slice(link.indexOf('%20')+3):/^(?:[0-9A-F]{2}){8,2048}$/.test(item.view_code??'')?item.view_code!:null;
}
/**
 * The address of the 3D view of one weapon, knife or pair of gloves, or null when it could show something else.
 * With an inspect link the certificate says it all (stickers, charm, name tag). Visitors without an account never get
 * the link: they get a copy without the item's number (S26-AV). With neither, name, finish, float and pattern.
 * Only the item and the first view go here: the rest is sent once the viewer answers, so a setting it rejects never hides the skin.
 */
export function viewerURL(item:Viewable,view:'gun'|'hands'|'agent'='gun'):string|null{
 if(!/^(FN|MW|FT|WW|BS)$/.test(item.wear??'')&&!item.title.startsWith('★'))return null; // cases, stickers, agents…
 const params=new URLSearchParams();
 const code=viewCode(item);
 if(code)params.set('i',code);
 else{
  // Every Doppler phase has the same name: without the finish number the viewer would pick one.
  if(/Doppler/.test(item.title)&&item.paint_index==null)return null;
  if(!item.title.includes(' | '))return null; // vanilla knives do not resolve well by name
  params.set('hash',item.title.replace(/(StatTrak™|Souvenir)\s+/,'').replace(/\s*\((?:Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/,''));
  if(item.paint_index!=null)params.set('paint',String(item.paint_index));
  const float=item.float==null||item.float===''?NaN:Number(item.float);
  if(float>=0&&float<=1)params.set('float',String(float));
  if(item.paint_seed!=null)params.set('seed',String(item.paint_seed));
 }
 if(view!=='gun')params.set('view',view); // straight to it, instead of loading two views
 params.set('hostloading','1');
 return VIEWER_ORIGIN+'/frame?'+params.toString().replace(/\+/g,'%20');
}
/** What a message from the viewer means for us. An item it could not read is a failure: it would draw its default AK-47. */
export function viewerEvent(data:unknown):'hello'|'ready'|'failed'|null{
 const m=data as {channel?:unknown;from?:unknown;type?:unknown;problems?:unknown;error?:unknown}|null;
 if(!m||typeof m!=='object'||m.channel!=='skinhub-viewer'||m.from!=='viewer')return null;
 // It refused one setting and kept drawing.
 if(m.type==='error')return (m.error as {code?:unknown}|undefined)?.code==='bad-message'?null:'failed';
 if(m.type==='hello')return Array.isArray(m.problems)&&m.problems.length?'failed':'hello';
 return m.type==='ready'?'ready':null;
}
