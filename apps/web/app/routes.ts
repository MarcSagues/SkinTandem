// S10-O (Marc, 2026-12-21): every screen has its own URL, so the browser's Back/Forward and links work.
import {tr} from './i18n';
export type Tab='Market'|'Looking for'|'Inventory'|'Trades'|'Traders'|'Moderation'|'Settings'|'Extension';
export type Route={tab:Tab;profile?:string;trade?:string;draft?:boolean};
const SLUGS:Record<Tab,string>={'Market':'market','Looking for':'looking-for','Inventory':'inventory','Trades':'trades','Traders':'traders','Moderation':'moderation','Settings':'settings','Extension':'extension'};
const BY_SLUG=Object.fromEntries(Object.entries(SLUGS).map(([t,s])=>[s,t as Tab])) as Record<string,Tab>;
// Same shape the API accepts for ids (no slashes, bounded): anything else falls back to the list it belongs to.
const ID=/^[A-Za-z0-9_.:-]{1,80}$/;
const decode=(s:string|undefined)=>{if(!s)return undefined;try{const v=decodeURIComponent(s);return ID.test(v)?v:undefined}catch{return undefined}};

/** URL path → screen. Unknown paths open the Market. */
export function parseRoute(pathname:string):Route{
 const [first,second,...rest]=pathname.split('/').filter(Boolean);
 if(!first||rest.length)return {tab:'Market'};
 if(first==='profile'){const id=decode(second);return id?{tab:'Market',profile:id}:{tab:'Market'}}
 const tab=BY_SLUG[first];
 if(!tab)return {tab:'Market'};
 if(tab==='Trades'&&second==='new')return {tab:'Trades',draft:true};
 if(tab==='Trades'&&second){const id=decode(second);return id?{tab,trade:id}:{tab}}
 return second?{tab}:{tab};
}
/** Screen → URL path. A profile keeps no tab in its URL; a new offer is /trades/new. */
export function routePath(r:Route):string{
 if(r.profile)return '/profile/'+encodeURIComponent(r.profile);
 if(r.trade)return '/trades/'+encodeURIComponent(r.trade);
 if(r.draft)return '/trades/new';
 return '/'+SLUGS[r.tab];
}
export const sameRoute=(a:Route,b:Route)=>routePath(a)===routePath(b);

/** S06-F: false for an address no screen answers to, so the server can say 404 instead of showing the Market. */
export function isKnownPath(pathname:string):boolean{
 const [first,second,...rest]=pathname.split('/').filter(Boolean);
 if(!first)return true;
 if(rest.length)return false;
 if(first==='profile')return !!decode(second);
 if(!Object.hasOwn(BY_SLUG,first))return false;
 return !second||(first==='trades'&&!!decode(second));
}
/** Browser tab title. The number is what needs the user's decision, visible while they are in another tab. */
export function pageTitle(r:{tab:Tab;profileName?:string;inTrade?:boolean;tradeWith?:string},actionCount:number):string{
 const screen=r.profileName??(r.inTrade?(r.tradeWith?tr('Trade with {0}',r.tradeWith):tr('Trade')):tr(r.tab));
 return (actionCount>0?`(${actionCount}) `:'')+screen+' · SkinTandem';
}
