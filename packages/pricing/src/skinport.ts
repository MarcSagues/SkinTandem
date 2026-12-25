/** Public, credential-free catalog endpoint. Never send inventory IDs, SteamIDs or credentials.
 * Only enabled by the separately configured pricing worker after operator review.
 * Source: https://docs.skinport.com/items — current listing median, NOT a completed sale.
 */
import {MAX_PRICE_MINOR, MAX_QUOTE_AGE_MS, MAX_QUOTE_FUTURE_MS} from './index.ts';

export const SKINPORT_URL='https://api.skinport.com/v1/items?app_id=730&currency=EUR';
/** https://docs.skinport.com/sales/history — completed sales on Skinport, by item. Only asked for with PRICE_SALES=1 (ADR-020). */
export const SKINPORT_SALES_URL='https://api.skinport.com/v1/sales/history?app_id=730&currency=EUR';
export const SKINPORT_LABEL='Skinport (listing median)';
/** With fewer sales than this in a window, one odd sale could move the price: a longer window is used. */
export const MIN_SALES=5;
const MAX_ROWS=50_000, MAX_BYTES=24*1024*1024;
const variations=new Set(['Phase 1','Phase 2','Phase 3','Phase 4','Ruby','Sapphire','Black Pearl','Emerald']);
export type PriceBasis='listing'|'sale_7'|'sale_30'|'sale_90';
export type CatalogQuote={basis?:PriceBasis;marketHashName:string;variant:string;priceMinor:number|null;observedAt:string|null;quantity:number};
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
export type SalesQuote={marketHashName:string;variant:string;priceMinor:number;basis:PriceBasis};
/** One bad row is left out, not the whole answer; an answer without the agreed shape is refused. Skinport documents `version` as
 * null: if a Doppler phase never comes, that phase keeps its listing median, and a generic Doppler sale never prices a phase. */
export function parseSkinportSales(body:unknown):SalesQuote[]|null {
 if(!Array.isArray(body)||!body.length||body.length>MAX_ROWS)return null;
 const seen=new Set<string>(),out:SalesQuote[]=[];let known=0;
 for(const raw of body){
  if(!object(raw)||!validName(raw.market_hash_name)||raw.currency!=='EUR'||!(raw.version==null||typeof raw.version==='string'&&variations.has(raw.version)))continue;
  const variant=raw.version==null?'':String(raw.version),key=JSON.stringify([raw.market_hash_name,variant]);
  if(seen.has(key))return null;seen.add(key);known++;
  for(const [field,basis] of [['last_7_days','sale_7'],['last_30_days','sale_30'],['last_90_days','sale_90']] as const){
   const w=raw[field];if(!object(w)||typeof w.volume!=='number'||!Number.isSafeInteger(w.volume)||w.volume<MIN_SALES)continue;
   const price=typeof w.median==='number'&&Number.isFinite(w.median)?Math.round(w.median*100):0;
   if(price>0&&price<=MAX_PRICE_MINOR){out.push({marketHashName:raw.market_hash_name,variant,priceMinor:price,basis});break}
  }
 }
 return known*2>=body.length?out:null;
}
/** Sales first; where there are too few, the listing median stays, with its own label. */
export function withSales(quotes:CatalogQuote[],sales:SalesQuote[],now=Date.now()):CatalogQuote[]{
 const key=(x:{marketHashName:string;variant:string})=>JSON.stringify([x.marketHashName,x.variant]),by=new Map(sales.map(x=>[key(x),x])),at=new Date(now).toISOString();
 const merged=quotes.map(q=>{const x=by.get(key(q));if(!x)return q;by.delete(key(q));return {...q,priceMinor:x.priceMinor,observedAt:at,basis:x.basis}});
 return [...merged,...[...by.values()].map(x=>({marketHashName:x.marketHashName,variant:x.variant,priceMinor:x.priceMinor,observedAt:at,quantity:0,basis:x.basis}))];
}
function retryAfter(value:string|null,now:number){
 if(value&&/^\d+$/.test(value))return Math.min(86400,Math.max(600,Number(value)));
 const time=value?Date.parse(value):NaN;return Number.isFinite(time)?Math.min(86400,Math.max(600,Math.ceil((time-now)/1000))):600;
}
export class SkinportCatalogClient{
 constructor(private readonly request:CatalogFetch=fetch,private readonly timeoutMs=15_000,private readonly maxBytes=MAX_BYTES,private readonly sales=false){}
 /** With sales on, both answers or nothing: a price must not jump between sales and listings because one request failed. */
 async fetchCatalog():Promise<CatalogResult>{
  const catalog=await this.read(SKINPORT_URL,this.maxBytes,parseSkinportCatalog);
  if(catalog.kind!=='OK')return catalog;
  if(!this.sales)return {kind:'OK',quotes:catalog.data};
  // Its rows are longer (four windows each).
  const sold=await this.read(SKINPORT_SALES_URL,this.maxBytes*2,parseSkinportSales);
  return sold.kind==='OK'?{kind:'OK',quotes:withSales(catalog.data,sold.data)}:sold;
 }
 private async read<T>(url:string,maxBytes:number,parse:(body:unknown)=>T|null):Promise<{kind:'OK';data:T}|Exclude<CatalogResult,{kind:'OK'}>>{
  const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),this.timeoutMs);
  try{
   const response=await this.request(url,{method:'GET',headers:{Accept:'application/json','Accept-Encoding':'br'},redirect:'manual',signal:abort.signal});
   if(response.status===429){void response.body?.cancel().catch(()=>{});return {kind:'RATE_LIMITED',retryAfterSeconds:retryAfter(response.headers.get('retry-after'),Date.now())}}
   const length=response.headers.get('content-length');
   if(response.status!==200||!response.body||(length!==null&&Number(length)>maxBytes)){void response.body?.cancel().catch(()=>{});return {kind:'UNAVAILABLE'}}
   // Node fetch yields decompressed bytes. Bound the decoded response as well as advertised size.
   const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,body='';
   try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return {kind:'UNAVAILABLE'}}body+=decoder.decode(value,{stream:true})}
    body+=decoder.decode();
   }finally{reader.releaseLock()}
   const data=parse(JSON.parse(body));
   return data?{kind:'OK',data}:{kind:'UNAVAILABLE'};
  }catch{return {kind:'UNAVAILABLE'}}finally{clearTimeout(timer)}
 }
}
