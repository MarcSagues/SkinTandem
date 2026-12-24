// S26-B: where a visit came from, for the launch. Read from the link itself and kept only while the page is open: no cookie, nothing
// saved on the device. The API counts it (launch-metrics.ts).
import {apiBase} from './api-base';
const HOSTS:[RegExp,string][]=[[/(^|\.)(x\.com|twitter\.com|t\.co)$/,'x'],[/(^|\.)reddit\.com$/,'reddit'],[/(^|\.)(discord\.com|discordapp\.com)$/,'discord'],[/(^|\.)(youtube\.com|youtu\.be)$/,'youtube'],[/(^|\.)tiktok\.com$/,'tiktok'],[/(^|\.)instagram\.com$/,'instagram'],[/(^|\.)steamcommunity\.com$/,'steam'],[/(^|\.)(google|bing|duckduckgo|ecosia|yahoo)\./,'search']];
export function sourceOf(search:string,referrer:string,own:string):string{
 const q=new URLSearchParams(search),clean=(v:string|null)=>(v??'').toLowerCase().replace(/[^a-z0-9_.-]+/g,'-').replace(/^-+|-+$/g,'');
 const utm=clean(q.get('utm_source')||q.get('ref')),campaign=clean(q.get('utm_campaign'));
 if(utm)return (utm.slice(0,18)+(campaign?'.'+campaign.slice(0,20):'')).slice(0,40);
 try{const h=new URL(referrer).hostname;if(h===own)return 'direct';return HOSTS.find(([re])=>re.test(h))?.[1]??'other-site'}catch{return 'direct'}
}
export const arrival=typeof window==='undefined'?'direct':sourceOf(window.location.search,document.referrer,window.location.hostname);
const post=(path:string,body:unknown)=>{try{void fetch(apiBase()+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),keepalive:true,credentials:'omit'}).catch(()=>{})}catch{/* never in the way */}};
let counted=false;
export function countVisit(){if(counted)return;counted=true;post('/public/visit',{source:arrival})}
let sent=0;
/** Errors in people's browsers, without who they are: the API also removes numbers, ids and queries. */
export function reportError(kind:'error'|'promise'|'render',error:unknown,at=''){
 if(sent>=5)return;
 const e=error as {name?:unknown;message?:unknown;stack?:unknown}|null,message=String(e?.name??'Error')+': '+String(e?.message??error);
 // Extensions and a lost network are not ours.
 if(/NetworkError|Failed to fetch|Load failed|AbortError|ResizeObserver|ChunkLoadError/.test(message)||/(chrome|moz|safari-web)-extension:/.test(String(e?.stack??'')+at))return;
 sent++;post('/public/client-error',{kind,message:message.slice(0,300),at:(at||String(e?.stack??'').split('\n')[1]?.trim()||'').slice(0,200),screen:(window.location.pathname.split('/')[1]||'home').slice(0,40)});
}
export function watchErrors(){
 const onError=(e:ErrorEvent)=>reportError('error',e.error??e.message,e.filename+':'+e.lineno),onPromise=(e:PromiseRejectionEvent)=>reportError('promise',e.reason);
 window.addEventListener('error',onError);window.addEventListener('unhandledrejection',onPromise);
 return()=>{window.removeEventListener('error',onError);window.removeEventListener('unhandledrejection',onPromise)};
}
