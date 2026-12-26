// S26-AP: the 3D viewer can dress the scene with the gloves and agents you own. The viewer opens from many places, so the
// signed-in page leaves your inventory here; null for a visitor. It lives only in this tab's memory.
import type {Item} from './api-types';
type Own=Pick<Item,'id'|'title'|'category'|'wear'|'float'|'paint_seed'>;
let own:readonly Own[]|null=null;
export const setOwnItems=(items:readonly Own[]|null)=>{own=items};
export const ownItems=()=>own;
export type ViewerCatalog={prefix:string;agents:[number,string,'T'|'CT',string][];gloves:[string,number,string,string][]};
export type OwnChoice={id:string;name:string;detail:string;image:string};
const float=(v:Own['float'])=>{const n=v==null||v===''?NaN:Number(v);return n>=0&&n<=1?n:null};
/** Your gloves with their own float and pattern, or your agents. Two equal agents are one choice. */
export function ownChoices(kind:'agent'|'glove',items:readonly Own[],catalog:ViewerCatalog):OwnChoice[]{
 const found=new Map<string,OwnChoice>();
 if(kind==='agent'){const by=new Map(catalog.agents.map(a=>[a[1],a]));
  for(const x of items){const a=by.get(x.title);if(a)found.set(String(a[0]),{id:String(a[0]),name:a[1],detail:'',image:a[3]})}
 }else{const by=new Map(catalog.gloves.map(g=>[g[2],g]));
  for(const x of items){const g=by.get(x.title.replace(/^★\s*/,''));if(!g)continue;
   const f=float(x.float),id=[g[0],g[1],...(f===null?[]:[f,...(x.paint_seed==null?[]:[x.paint_seed])])].join(':');
   found.set(id,{id,name:g[2],detail:[x.wear,f===null?null:f.toFixed(4)].filter(Boolean).join(' · '),image:g[3]})}}
 return [...found.values()];
}
