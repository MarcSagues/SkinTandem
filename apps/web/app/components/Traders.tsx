'use client';
// S20-C: every trader, by the estimated value of the skins they list, with a search.
import {useCallback,useEffect,useRef,useState} from 'react';
import {tr} from '../i18n';
import Info from './Info';
import {money,rememberName,type Api} from '../api-types';
import Avatar from './Avatar';
import {Pic,type Picture} from './Swap';
import {RowSkeleton} from './Skeleton';
import {RepBadge,RepBadgeHint} from './RepBadge';
import './traders.css';
type Trader={id:string;display_name:string;avatar_hash:string|null;value_minor:number;skins:number;items:Picture[];rank:number;mine:boolean;rep_badge_at?:string|null};
type Page={total:number;nextOffset:number|null;items:Trader[]};
/** Rows in one page of the API. */
const FIRST=30;
export type TradersMemory={query:string;confirmed:boolean;page:Page|null;at:number};
export default function Traders({api,onProfile,onBadge,memory}:{api:Api;/** Without it, this account cannot ask for the badge. */onBadge?:()=>void;onProfile:(id:string)=>void;memory:{current:TradersMemory|null}}){
 // Coming back from a profile finds the same search and the same rows.
 const [was]=useState(()=>memory.current&&Date.now()-memory.current.at<180_000?memory.current:null);
 const [query,setQuery]=useState(was?.query??''),[confirmed,setConfirmed]=useState(was?.confirmed??false),[page,setPage]=useState<Page|null>(was?.page??null),[error,setError]=useState(''),[more,setMore]=useState(false);
 const turn=useRef(0),skip=useRef(!!was?.page);// S26-BB: the rows come back at once, and are read again behind them.
 useEffect(()=>{memory.current={query,confirmed,page,at:Date.now()}});
 const load=useCallback(async(q:string,offset:number,keep=false)=>{
  const mine=++turn.current;if(offset)setMore(true);
  try{const p=await api<Page>('/traders?offset='+offset+(q?'&q='+encodeURIComponent(q):'')+(confirmed?'&confirmed=true':''));if(mine!==turn.current)return;p.items.forEach(t=>rememberName(t.id,t.display_name,t.avatar_hash));setError('');
   setPage(old=>!old?p:offset?{...p,items:[...old.items,...p.items.filter(x=>!old.items.some(y=>y.id===x.id))]}:keep&&old.items.length>FIRST?{...old,total:p.total,items:[...p.items,...old.items.slice(FIRST).filter(x=>!x.mine&&!p.items.some(y=>y.id===x.id))]}:p)}
  catch(e){if(mine===turn.current)setError(e instanceof Error?e.message:tr('Traders unavailable'))}finally{if(mine===turn.current)setMore(false)}
 },[api,confirmed]);
 const [listed,setListed]=useState<boolean|null>(null),[joining,setJoining]=useState(false);
 useEffect(()=>{let live=true;api<{visible:boolean}>('/me/directory').then(r=>{if(live)setListed(r.visible)}).catch(()=>{});return()=>{live=false}},[api]);
 async function join(){setJoining(true);try{await api('/me/directory','PATCH',{visible:true});setListed(true);await load(query.trim(),0)}catch(e){setError(e instanceof Error?e.message:tr('Could not save'))}finally{setJoining(false)}}
 useEffect(()=>{if(skip.current){skip.current=false;void load(query.trim(),0,true);return}const t=setTimeout(()=>void load(query.trim(),0),query?250:0);return()=>clearTimeout(t)},[query,load]);
 return <section className="traders-page">
  <h1 className="sr-only">{tr('Traders')}</h1><div className="pagebar traders-bar"><div className="segment" role="group" aria-label={tr('Traders')}>{([[false,tr('Everyone')],[true,tr('Confirmed traders')]] as const).map(([on,label])=><button key={label} type="button" aria-pressed={confirmed===on} className={confirmed===on?'active':''} onClick={()=>setConfirmed(on)}>{label}</button>)}</div>
   <label className="search traders-search"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" value={query} maxLength={64} aria-label={tr('Search traders')} placeholder={tr('Search by name or SteamID')} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="actions">{onBadge&&<RepBadgeHint api={api} onOpen={onBadge}/>}<Info about={tr('Traders')}><span>{tr('Traders with skins on the Market, by the estimated value of what they list.')}</span><span>{tr('A high value does not mean a trader is trustworthy.')}</span><span>{tr('Confirmed: SkinTandem looked at their public reputation. It does not guarantee any trade.')}</span></Info></div></div>
  {listed===false&&<div className="traders-join" role="note"><div><strong>{tr('You are not on this list.')}<Info about={tr('Show me here')}>{tr('If you turn it on, anyone signed in sees you here while you have skins on the Market, with their estimated value. The rest of your inventory is not counted.')}</Info></strong></div><button type="button" className="btn sm outline" disabled={joining} onClick={()=>void join()}>{tr('Show me here')}</button></div>}
  {error&&<div className="safety-notice" role="alert">{error} <button className="btn sm" onClick={()=>void load(query.trim(),0)}>{tr('Retry')}</button></div>}
  {!page?!error&&<RowSkeleton label={tr('Loading traders…')}/>:page.items.length?<>
   <ol className="trader-list">{page.items.map(t=><li key={t.id}><button type="button" className={'trader-row'+(t.mine?' mine':'')} onClick={()=>onProfile(t.id)}>
    <span className="trader-head"><Avatar name={t.display_name} hash={t.avatar_hash}/>
     <span className="trader-who"><strong>{t.display_name}{t.mine&&<em>{tr('You')}</em>}</strong><small>{tr('{0} on the Market',t.skins)}</small></span>
     <span className="trader-rank">{t.rank}</span></span>
    <span className={'trader-pics n'+t.items.length}>{t.items.length?t.items.map((x,i)=><Pic key={i} item={x}/>):<small>{tr('Nothing to show yet')}</small>}</span>
    <span className="trader-foot"><span className="trader-value">{t.value_minor>0?money(t.value_minor):'—'}</span><RepBadge at={t.rep_badge_at}/></span>
   </button></li>)}</ol>
   {page.nextOffset!==null&&<div className="market-more"><button className="btn" disabled={more} onClick={()=>void load(query.trim(),page.nextOffset!)}>{more?tr('Loading…'):tr('Load more')}</button></div>}
  </>:<div className="empty"><h3>{query.trim()?tr('No trader matches that search'):confirmed?tr('No confirmed trader appears here yet'):tr('Nobody appears here yet')}</h3></div>}
 </section>;
}
