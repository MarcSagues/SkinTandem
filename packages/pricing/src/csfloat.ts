import {MAX_PRICE_MINOR} from './index.ts';
import {phaseForFinish} from '../../steam-adapter/src/finish-catalog.ts';

export type Target={name:string;variant:string;index:number|null};
export type FX={rate:number;date:string};
export type Estimate={usd:number;eur:number};
const ECB='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0&&x<=MAX_PRICE_MINOR;
export function validTarget(t:Target){
 if(!t.name||t.name.length>200||t.name.trim()!==t.name||/[\x00-\x1f\x7f]/.test(t.name))return false;
 if(!/\| (Gamma )?Doppler( |$)/i.test(t.name))return t.index===null&&t.variant==='';
 return t.index!==null&&phaseForFinish(t.name,t.index)===t.variant;
}
export function parseRate(xml:string,now:number):FX{
 const date=/<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]/.exec(xml)?.[1];
 const rate=Number(/<Cube\s+currency=['"]USD['"]\s+rate=['"](\d+(?:\.\d{1,8})?)['"]/.exec(xml)?.[1]);
 const day=Date.parse(date??'');
 if(!date||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date||day>now||now-day>6*86400000||!(rate>0&&rate<100))throw new Error('Invalid FX');
 return {date,rate};
}
// Never use a starting auction bid, a different exterior or a different Doppler phase.
function validPrices(body:unknown,target:Target):number[]{
 const rows=record(body)?body.data:body;
 if(!validTarget(target)||!Array.isArray(rows)||rows.length>50)throw new Error('Invalid listings');
 const seen=new Set<string>(),assets=new Set<string>(),prices:number[]=[];
 for(const row of rows){
  if(!record(row)||row.type!=='buy_now'||row.state!=='listed'||!positive(row.price)||
   typeof row.id!=='string'||!/^\d{1,24}$/.test(row.id)||seen.has(row.id))continue;
  const item=row.item;
  if(!record(item)||item.market_hash_name!==target.name||(target.index!==null&&item.paint_index!==target.index)||
   typeof item.asset_id!=='string'||!/^\d{1,20}$/.test(item.asset_id)||assets.has(item.asset_id))continue;
  seen.add(row.id);assets.add(item.asset_id);prices.push(row.price);
 }
 return prices;
}
/** S08-C: how many valid buy-now listings back (or fail to back) an estimate. */
export const listingCount=(body:unknown,target:Target)=>validPrices(body,target).length;
export function estimate(body:unknown,target:Target,fx:FX):Estimate|null{
 const prices=validPrices(body,target);
 if(prices.length<3)return null;
 const usd=prices.sort((a,b)=>a-b)[1]!;
 const eur=Math.round(usd/fx.rate);
 return positive(eur)?{usd,eur}:null;
}
/** S08-C: CSFloat quota from x-ratelimit-* response headers. Reset may be epoch seconds or seconds from now. */
export type RateInfo={limit:number;remaining:number;resetAt:string};
export function readRate(headers:Pick<Headers,'get'>,now=Date.now()):RateInfo|null{
 const int=(name:string)=>{const v=headers.get(name)?.trim();return v&&/^\d{1,12}$/.test(v)?Number(v):null};
 const limit=int('x-ratelimit-limit'),remaining=int('x-ratelimit-remaining'),reset=int('x-ratelimit-reset');
 if(limit===null||remaining===null||reset===null||limit<1||limit>10_000_000||remaining>limit)return null;
 const at=reset>1e12?reset:reset>1e9?reset*1000:now+reset*1000;
 if(!(at>=now-60_000&&at<=now+7*86400_000))return null;
 return {limit,remaining,resetAt:new Date(at).toISOString()};
}
/** Keep a reserve so players and listed items never run the key dry. */
export const quotaLow=(r:RateInfo|null|undefined,now=Date.now())=>Boolean(r&&Date.parse(r.resetAt)>now&&r.remaining<=Math.max(2,Math.ceil(r.limit*0.05)));
export class FeedError extends Error{
 constructor(readonly kind:'UNAVAILABLE'|'RATE_LIMITED'|'ACCESS_DENIED',readonly delay:number,readonly status?:number){super(kind)}
}
/** S08-B: 401/403 and 429 are about the account or the provider, not one item: stop the batch and pause globally. */
export const stopsBatch=(e:unknown):e is FeedError=>e instanceof FeedError&&(e.kind==='ACCESS_DENIED'||e.kind==='RATE_LIMITED');
async function read(response:Response,limit:number){
 if(response.status!==200||!response.body){
  await response.body?.cancel();
  const after=response.headers.get('retry-after');
  const seconds=after&&/^\d+$/.test(after)?Number(after):Math.ceil((Date.parse(after??'')-Date.now())/1000);
  if(response.status===429)throw new FeedError('RATE_LIMITED',Math.min(86400,Math.max(60,seconds||900)),429);
  if([401,403].includes(response.status))throw new FeedError('ACCESS_DENIED',1800,response.status);
  throw new FeedError('UNAVAILABLE',120,response.status);
 }
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let text='',size=0;
 for(;;){
  const part=await reader.read();
  if(part.done)return text+decoder.decode();
  size+=part.value.byteLength;
  if(size>limit){await reader.cancel();throw new Error('Response too large')}
  text+=decoder.decode(part.value,{stream:true});
 }
}
export class CSFloatClient{
 private cached?:{fx:FX;until:number};
 /** What the last quote() saw: valid listings (null after an error) and the latest quota headers. */
 observed:{listings:number|null;rate:RateInfo|null}={listings:null,rate:null};
 constructor(private readonly key='',private readonly request:typeof fetch=fetch){}
 get hasKey(){return Boolean(this.key.trim())}
 async rate(){
  if(this.cached&&this.cached.until>Date.now())return this.cached.fx;
  const xml=await read(await this.request(ECB,{redirect:'error',signal:AbortSignal.timeout(5000)}),65536);
  const fx=parseRate(xml,Date.now());
  this.cached={fx,until:Math.min(Date.now()+3600000,Date.parse(fx.date)+6*86400000)};
  return fx;
 }
 async quote(target:Target,fx:FX){
  if(!validTarget(target))throw new Error('Unsupported finish');
  const url=new URL('https://csfloat.com/api/v1/listings');
  url.search=new URLSearchParams({market_hash_name:target.name,type:'buy_now',sort_by:'lowest_price',limit:'10'}).toString();
  if(target.index!==null)url.searchParams.set('paint_index',String(target.index));
  const headers:Record<string,string>={Accept:'application/json'};
  if(this.hasKey)headers.Authorization=this.key.trim();
  this.observed={listings:null,rate:this.observed.rate};
  const response=await this.request(url,{headers,redirect:'error',signal:AbortSignal.timeout(5000)});
  this.observed.rate=readRate(response.headers)??this.observed.rate;
  const body=JSON.parse(await read(response,1024*1024));
  const value=estimate(body,target,fx);
  this.observed.listings=listingCount(body,target);
  return value;
 }
}
