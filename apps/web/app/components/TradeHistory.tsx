'use client';
// S06-P (Marc, 2026-12-23): the history as one line of plain sentences. What you give is red with a minus; what you get, green with a plus.
import {tr,intl} from '../i18n';
import {nameOf,money,type HistoryItem,type TradeDetail} from '../api-types';
import {estimateText,revisionDiff} from '../trade-view';
import {eventText,eventTone,offersVersion} from '../history-events';
import './trade-history.css';

/** The skins of one version. From the second on, says what changed. */
export function VersionItems({history,revision,actor}:{history:HistoryItem[];revision:number;actor:string}){
 const diff=revisionDiff(history,revision,actor),fresh=new Set(diff.added.map(x=>x.side+x.asset_id)),later=revision>1;
 const rows=history.filter(x=>x.revision===revision).sort((a,b)=>Number(b.snapshot_owner_id===actor)-Number(a.snapshot_owner_id===actor));
 const line=(x:HistoryItem,gone:boolean)=>{const give=x.snapshot_owner_id===actor;return <li key={(gone?'r':'a')+x.side+x.asset_id} className={gone?'gone':give?'give':'get'}><b aria-hidden="true">{gone?'':give?'−':'+'}</b><span className="sr-only">{give?tr('You offer'):tr('You receive')}</span><span className="vi-title">{x.snapshot_title}{gone?<small>{tr('removed')}</small>:later&&fresh.has(x.side+x.asset_id)?<small>{tr('new')}</small>:null}</span><span className="vi-price">{estimateText(x.snapshot_price_minor>0?x.snapshot_price_minor:null)}</span></li>};
 return <><ul className="version-items">{rows.map(x=>line(x,false))}{later&&diff.removed.map(x=>line(x,true))}</ul>{later&&diff.balanceChange!==null&&<small className="muted">{tr('Balance change:')}{' '}{(diff.balanceChange>0?'+':'')+money(diff.balanceChange)}</small>}</>;
}
export default function TradeHistory({trade,actor}:{trade:TradeDetail;actor:string}){
 /* Written in the same instant as the last confirmation, the ending still goes on top. */
 const end=(k:string)=>Number(k==='EXCHANGE_COMPLETED'||k==='STEAM_ACCEPTED_BY_BOTH');
 const events=[...trade.events].reverse().sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||end(b.kind)-end(a.kind)),shown=new Set(events.filter(e=>offersVersion(e.kind)).map(e=>Number(e.payload?.revision)));
 const left=Array.from({length:trade.revision.number},(_,i)=>trade.revision.number-i).filter(n=>!shown.has(n));
 const when=(iso:string)=>new Date(iso).toLocaleString(intl,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 return <ol className="trade-history">
  {events.map(e=>{const n=Number(e.payload?.revision);return <li key={e.id} className={eventTone(e.kind)}><strong>{eventText(e,actor,nameOf)}</strong><time dateTime={e.created_at}>{when(e.created_at)}</time>{offersVersion(e.kind)&&n>0&&<VersionItems history={trade.history} revision={n} actor={actor}/>}</li>})}
  {left.map(n=><li key={'v'+n}><strong>{tr('Revision')} {n}</strong><VersionItems history={trade.history} revision={n} actor={actor}/></li>)}
 </ol>;
}
