'use client';
// S26-B: the launch in numbers, for moderators. Internal, like the rest of Moderation.
import {useEffect,useState} from 'react';
import type {Api} from '../api-types';
import './launch-view.css';
type Day={day:string;visitors:number;signups:number;active:number;listings:number;offers:number;agreements:number;completed:number};
type Overview={days:Day[];sources:{source:string;visitors:number;signups:number}[];totals:Record<'users'|'withTradeUrl'|'withInventory'|'withListings'|'withOffers'|'listings',number>;checks:{id:string;ok:boolean;detail:string}[]};
const COLUMNS:[keyof Day,string][]=[['visitors','Visitors'],['signups','New accounts'],['active','Active'],['listings','Listed'],['offers','Offers'],['agreements','Agreed'],['completed','Completed']];
const pct=(a:number,b:number)=>b?(100*a/b).toFixed(1)+' %':'—';
const CHECK:Record<string,string>={database:'Database',errors:'API errors',web:'Browser errors',prices:'Prices',steam:'Steam',disk:'Disk',memory:'Memory',backup:'Backup',moderation:'Moderation'};
export default function LaunchView({api}:{api:Api}){
 const [o,setO]=useState<Overview|null>(null),[err,setErr]=useState(''),[chart,setChart]=useState<keyof Day>('visitors');
 useEffect(()=>{let live=true;const load=()=>api<Overview>('/admin/launch').then(x=>{if(live){setO(x);setErr('')}},e=>{if(live)setErr(e instanceof Error?e.message:'Unavailable')});void load();const t=setInterval(()=>{if(!document.hidden)void load()},60_000);return()=>{live=false;clearInterval(t)}},[api]);
 if(!o)return err?<div className="safety-notice" role="alert">{err}</div>:<div className="empty">Loading…</div>;
 const sum=(k:keyof Day,n=7)=>o.days.slice(-n).reduce((a,d)=>a+Number(d[k]),0),max=Math.max(1,...o.days.map(d=>Number(d[chart]))),t=o.totals;
 const funnel:[string,number][]=[['Accounts',t.users],['With Trade URL',t.withTradeUrl],['With inventory',t.withInventory],['With listings',t.withListings],['With offers',t.withOffers]];
 return <div className="launch">
  <ul className="launch-checks" aria-label="Health">{o.checks.map(c=><li key={c.id} className={c.ok?'ok':'bad'} title={c.detail}><strong>{CHECK[c.id]??c.id}</strong><small>{c.detail}</small></li>)}{!o.checks.length&&<li><small>Checks start a minute after the API.</small></li>}</ul>
  <section className="panel launch-panel"><h2>Last 7 days</h2><div className="launch-tiles" role="group" aria-label="Chart">{COLUMNS.map(([k,l])=><button type="button" key={k} aria-pressed={chart===k} onClick={()=>setChart(k)}><strong>{sum(k)}</strong><small>{l}</small></button>)}<div><strong>{pct(sum('signups'),sum('visitors'))}</strong><small>Visitor → account</small></div></div>
   <div className="launch-bars" role="img" aria-label={COLUMNS.find(c=>c[0]===chart)![1]+' per day, last 30 days'}>{o.days.map(d=><i key={d.day} style={{height:Math.max(2,100*Number(d[chart])/max)+'%'}} title={d.day+': '+d[chart]}/>)}</div><div className="launch-axis"><small>{o.days[0]?.day.slice(5)}</small><small>{o.days.at(-1)?.day.slice(5)}</small></div></section>
  <div className="launch-two"><section className="panel launch-panel"><h2>How far people get</h2><table><tbody>{funnel.map(([l,n])=><tr key={l}><th scope="row">{l}</th><td>{n}</td><td>{pct(n,t.users)}</td></tr>)}</tbody></table></section>
  <section className="panel launch-panel"><h2>Where they come from (30 days)</h2>{o.sources.length?<table><thead><tr><th scope="col">Source</th><td>Visitors</td><td>Accounts</td></tr></thead><tbody>{o.sources.map(s=><tr key={s.source}><th scope="row">{s.source}</th><td>{s.visitors}</td><td>{s.signups}</td></tr>)}</tbody></table>:<p className="muted">No visits counted yet.</p>}</section></div>
 </div>;
}
