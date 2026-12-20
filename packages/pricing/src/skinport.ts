/** Public, credential-free catalog endpoint. Never send inventory IDs, SteamIDs or credentials.
 * Only enabled by the separately configured pricing worker after operator review.
 * Source: https://docs.skinport.com/items — current listing median, NOT a completed sale.
 */
import {MAX_PRICE_MINOR, MAX_QUOTE_AGE_MS, MAX_QUOTE_FUTURE_MS} from './index.ts';

export const SKINPORT_URL='https://api.skinport.com/v1/items?app_id=730&currency=EUR';
export const SKINPORT_LABEL='Skinport (listing median)';
const MAX_ROWS=50_000, MAX_BYTES=24*1024*1024;
const variations=new Set(['Phase 1','Phase 2','Phase 3','Phase 4','Ruby','Sapphire','Black Pearl','Emerald']);
export type CatalogQuote={marketHashName:string;variant:string;priceMinor:number|null;observedAt:string|null;quantity:number};
export type CatalogResult={kind:'OK';quotes:CatalogQuote[]}|{kind:'RATE_LIMITED';retryAfterSeconds:number}|{kind:'UNAVAILABLE'};
export type CatalogFetch=(input:string,init:{method:'GET';headers:Record<string,string>;redirect:'manual';signal:AbortSignal})=>Promise<Pick<Response,'status'|'headers'|'body'>>;
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const validName=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
export function parseSkinportCatalog(body:unknown,now=Date.now()):CatalogQuote[]|null {
 if(!Array.isArray(body)||!body.length||body.length>MAX_ROWS||!Number.isFinite(now))return null;
 const keys=new Set<string>(),quotes:CatalogQuote[]=[];
 for(const raw of body){
  if(!object(raw)||!validName(raw.market_hash_name)||raw.currency!=='EUR'||
    !(raw.version===null||typeof raw.version==='string'&&variations.has(raw.version))||
    typeof raw.quantity!=='number'||!Number.isSafeInteger(raw.quantity)||raw.quantity<0||raw.quantity>MAX_PRICE_MINOR)return null;
  const variant=raw.version??'',key=JSON.stringify([raw.market_hash_name,variant]);
  if(keys.has(key))return null;keys.add(key);
  // Preserve identities for unavailable rows, including variants: never fall back to a generic quote.
  const millis=typeof raw.updated_at==='number'&&Number.isSafeInteger(raw.updated_at)?raw.updated_at*1000:NaN;
  const validTime=Number.isFinite(millis)&&millis>=now-MAX_QUOTE_AGE_MS&&millis<=now+MAX_QUOTE_FUTURE_MS;
  const price=typeof raw.median_price==='number'&&Number.isFinite(raw.median_price)?Math.round(raw.median_price*100):0;
  const hasQuote=raw.quantity>0&&validTime&&price>0&&price<=MAX_PRICE_MINOR;
  quotes.push({marketHashName:raw.market_hash_name,variant,priceMinor:hasQuote?price:null,observedAt:hasQuote?new Date(millis).toISOString():null,quantity:raw.quantity});
 }
 return quotes;
}
function retryAfter(value:string|null,now:number){
 if(value&&/^\d+$/.test(value))return Math.min(86400,Math.max(600,Number(value)));
 const time=value?Date.parse(value):NaN;return Number.isFinite(time)?Math.min(86400,Math.max(600,Math.ceil((time-now)/1000))):600;
}
export class SkinportCatalogClient{
 constructor(private readonly request:CatalogFetch=fetch,private readonly timeoutMs=15_000,private readonly maxBytes=MAX_BYTES){}
 async fetchCatalog():Promise<CatalogResult>{
  const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),this.timeoutMs);
  try{
   const response=await this.request(SKINPORT_URL,{method:'GET',headers:{Accept:'application/json','Accept-Encoding':'br'},redirect:'manual',signal:abort.signal});
   if(response.status===429){void response.body?.cancel().catch(()=>{});return {kind:'RATE_LIMITED',retryAfterSeconds:retryAfter(response.headers.get('retry-after'),Date.now())}}
   const length=response.headers.get('content-length');
   if(response.status!==200||!response.body||(length!==null&&Number(length)>this.maxBytes)){void response.body?.cancel().catch(()=>{});return {kind:'UNAVAILABLE'}}
   // Node fetch yields decompressed bytes. Bound the decoded response as well as advertised size.
   const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,body='';
   try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>this.maxBytes){await reader.cancel();return {kind:'UNAVAILABLE'}}body+=decoder.decode(value,{stream:true})}
    body+=decoder.decode();
   }finally{reader.releaseLock()}
   const quotes=parseSkinportCatalog(JSON.parse(body));
   return quotes?{kind:'OK',quotes}:{kind:'UNAVAILABLE'};
  }catch{return {kind:'UNAVAILABLE'}}finally{clearTimeout(timer)}
 }
}
