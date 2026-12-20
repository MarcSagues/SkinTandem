/** Optional, separately approved CS2.SPACE inventory metadata (not ownership).
 * https://cs2.space/docs/cs2-inventory. Public SteamID only, app operator key; no user credentials.
 */
import {normalizeFloat,wearMatches} from './asset-properties.ts';
import {phaseForFinish,type Phase} from './finish-catalog.ts';
import type {SteamInventoryItem} from './inventory.ts';
export const INSPECTION_SOURCE='CS2.SPACE';
type Metadata={float:number|null;paintSeed:number|null;paintIndex:number|null;phase:Phase|null;observedAt:string};
type InspectionResult={kind:'OK';items:ReadonlyMap<string,Metadata>}|{kind:'RATE_LIMITED';retryAfterSeconds:number}|{kind:'UNAVAILABLE'};
export type InspectionFetch=(url:string,init:{method:'GET';headers:Record<string,string>;redirect:'manual';signal:AbortSignal})=>Promise<Pick<Response,'status'|'headers'|'body'>>;
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const maxAge=30*60*1000,MAX_BYTES=16*1024*1024;
const canonicalId=(id:unknown):id is string=>typeof id==='string'&&/^[1-9][0-9]{0,19}$/.test(id)&&BigInt(id)<=18446744073709551615n;
const sameSteamId=(s:string)=>/^7656[0-9]{13}$/.test(s)&&BigInt(s)>76561197960265728n&&BigInt(s)<=76561202255233023n;
const boundedInt=(v:unknown,max:number):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
/** Return only observations for current exact assets. Never store provider prices, names, profiles or links. */
export function parseInspection(body:unknown,steamId:string,assets:readonly SteamInventoryItem[],now=Date.now()):ReadonlyMap<string,Metadata>|null{
 if(!record(body)||body.steamId!==steamId||body.stale!==false||!Array.isArray(body.items)||body.items.length>1000||typeof body.cachedAt!=='string')return null;
 const observed=Date.parse(body.cachedAt);
 if(!Number.isFinite(observed)||observed<now-maxAge||observed>now+60_000)return null;
 // One bounded page, partial coverage is expected; never treat it as inventory completeness.
 const byId=new Map(assets.map(a=>[a.assetId,a])),seen=new Set<string>(),duplicate=new Set<string>(),out=new Map<string,Metadata>();
 for(const row of body.items){
  if(!record(row)||!canonicalId(row.assetId))continue;
  const asset=byId.get(row.assetId);if(!asset)continue;
  if(seen.has(row.assetId)){duplicate.add(row.assetId);continue}seen.add(row.assetId);
  if(row.marketHashName!==asset.marketHashName||row.amount!==1)continue;
  const f=normalizeFloat(row.floatValue),float=f!==null&&wearMatches(f,asset.wear)?f:null;
  const paintSeed=asset.wear!=='No wear'?boundedInt(row.paintSeed,1000):null;
  const paintIndex=asset.wear!=='No wear'?boundedInt(row.paintIndex,2147483647):null;
  // Direct source takes precedence. A disagreement means this provider observation is untrusted.
  if((asset.details?.float!=null&&float!==null&&Math.fround(asset.details.float)!==Math.fround(float))||
    (asset.details?.paintSeed!=null&&paintSeed!==null&&asset.details.paintSeed!==paintSeed))continue;
  const mapped=paintIndex===null?null:phaseForFinish(asset.marketHashName,paintIndex);
  const phase=mapped!==null&&(row.phase==null||row.phase===mapped)?mapped:null;
  // For a Doppler, the phase and finish must agree with the catalog or neither is accepted.
  const verifiedIndex=/\| (?:Gamma )?Doppler \(/.test(asset.marketHashName)&&phase===null?null:paintIndex;
  if(float!==null||paintSeed!==null||verifiedIndex!==null)out.set(asset.assetId,{float,paintSeed,paintIndex:verifiedIndex,phase,observedAt:new Date(observed).toISOString()});
 }
 for(const key of duplicate)out.delete(key);
 return out;
}
export class Cs2SpaceInspectionClient{
 constructor(private readonly apiKey:string,private readonly request:InspectionFetch=fetch,private readonly timeoutMs=15000){
  if(!apiKey||apiKey.length>512||/[^\x21-\x7e]/.test(apiKey))throw Error('Invalid inspection provider configuration');
 }
 async fetchDetails(steamId:string,assets:readonly SteamInventoryItem[]):Promise<InspectionResult>{
  if(!sameSteamId(steamId))return {kind:'UNAVAILABLE'};
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),this.timeoutMs);
  try{
   const url=new URL('https://cs2.space/api/inventory/'+steamId);
   url.searchParams.set('limit','1000');url.searchParams.set('offset','0');
   const res=await this.request(url.href,{method:'GET',headers:{Accept:'application/json','x-api-key':this.apiKey},redirect:'manual',signal:abort.signal});
   if(res.status===429){void res.body?.cancel().catch(()=>{});const value=res.headers.get('retry-after');const sec=value&&/^\d+$/.test(value)?Number(value):value?Math.ceil((Date.parse(value)-Date.now())/1000):NaN;return {kind:'RATE_LIMITED',retryAfterSeconds:Number.isFinite(sec)?Math.max(600,Math.min(86400,sec)):600}}
   if(res.status!==200||!res.body||Number(res.headers.get('content-length'))>MAX_BYTES){void res.body?.cancel().catch(()=>{});return {kind:'UNAVAILABLE'}}
   const reader=res.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let text='',bytes=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BYTES){await reader.cancel();return {kind:'UNAVAILABLE'}}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{reader.releaseLock()}
   const items=parseInspection(JSON.parse(text),steamId,assets);
   return items?{kind:'OK',items}:{kind:'UNAVAILABLE'};
  }catch{return {kind:'UNAVAILABLE'}}finally{clearTimeout(timer)}
 }
}
export type {InspectionResult,Metadata};
