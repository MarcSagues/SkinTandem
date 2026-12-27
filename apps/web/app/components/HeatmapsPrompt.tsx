'use client';
import {useEffect,useState} from 'react';
import {locale,tr} from '../i18n';
import Info from './Info';
import {answer,heatmapsAvailable,setAnswer,startHeatmaps} from '../heatmaps';
import './heatmaps-prompt.css';
/** Both answers weigh the same, and closing the question is one of them. */
export default function HeatmapsPrompt(){
 const [ask,setAsk]=useState(false);
 useEffect(()=>{if(!heatmapsAvailable())return;startHeatmaps();setAsk(answer()===null)},[]);
 if(!ask)return null;
 const say=(on:boolean)=>{setAnswer(on);setAsk(false)};
 return <aside className="heatmaps-prompt" aria-label={tr('Usage recordings')}><p>{tr('Can we record how you use the site, to improve it? Microsoft Clarity does it with cookies. Your messages and your account data are hidden.')} <a href={'/privacy?lang='+locale}>{tr('Privacy')}</a></p>
  <div><button type="button" className="btn" onClick={()=>say(false)}>{tr('No')}</button><button type="button" className="btn" onClick={()=>say(true)}>{tr('Yes, you can')}</button></div></aside>;
}
/** Settings: change your mind whenever you like. */
export function HeatmapsSetting({checked,onChange}:{checked:boolean;onChange:(on:boolean)=>void}){
 if(!heatmapsAvailable())return null;
 return <div className="set-row"><div><span className="set-name"><label htmlFor="set-heatmaps"><strong>{tr('Usage recordings')}</strong></label><Info about={tr('Usage recordings')}>{tr('Microsoft Clarity records clicks and movements to improve the site, with your text hidden. In this browser only.')}</Info></span></div>
  <input id="set-heatmaps" type="checkbox" role="switch" checked={checked} onChange={e=>onChange(e.target.checked)}/></div>;
}
