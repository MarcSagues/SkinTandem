import {tr} from './i18n';
// S06-E: every call to the API goes through here: a time limit, one readable message when the network fails, and no crash
// when a proxy answers with an HTML error page.
export const NETWORK_ERROR=tr('We can\'t reach SkinTandem. Check your connection and try again.');
const TIMEOUT_MS=30_000,SLOW_TIMEOUT_MS=120_000;
/** Reading an inventory waits for Steam, so those calls get longer. */
export const timeoutFor=(url:string,method='GET')=>method!=='GET'&&/\/(inventory\/sync(-details)?|trades(\/precheck)?)$/.test(url)?SLOW_TIMEOUT_MS:TIMEOUT_MS;
export type JsonResult={ok:boolean;status:number;data:{error?:string;message?:string}&Record<string,unknown>};
export async function requestJson(url:string,init:RequestInit={},fetcher:typeof fetch=fetch):Promise<JsonResult>{
 let res:Response;
 try{res=await fetcher(url,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(timeoutFor(url,init.method)),...init})}
 catch(e){throw Error(e instanceof DOMException&&e.name==='TimeoutError'?tr('SkinTandem is taking too long to answer. Try again.'):NETWORK_ERROR)}
 try{return {ok:res.ok,status:res.status,data:await res.json()}}
 catch{return {ok:false,status:res.status,data:{error:'BAD_GATEWAY',message:res.status===413?tr('That is too large to send.'):tr('SkinTandem is restarting or busy. Try again in a moment.')}}}
}
