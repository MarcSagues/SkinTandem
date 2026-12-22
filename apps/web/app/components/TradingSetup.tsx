'use client';
import {tr} from '../i18n';
import {useCallback,useEffect,useState} from 'react';
import {type Api,type TradingSetupStatus,type Handoff} from '../api-types';
import {canHaveExtension,useExtension,handoffFragment} from '../extension';
import './settings.css';

const STEAM_PRIVACY_URL='https://steamcommunity.com/my/tradeoffers/privacy';

/** Steam trading setup: Trade URL (offers without being Steam friends) + inventory visibility. */
export function TradingSetupPanel({api,onChanged}:{api:Api;onChanged?:()=>void}){
 const [s,setS]=useState<TradingSetupStatus|null>(null),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[ok,setOk]=useState(''),[replacing,setReplacing]=useState(false);
 const load=useCallback(async()=>{try{setS(await api<TradingSetupStatus>('/me/trading-setup'));setErr('')}catch(e){setErr(e instanceof Error?e.message:'Unavailable')}},[api]);
 useEffect(()=>{void load()},[load]);
 async function save(){setBusy(true);setErr('');setOk('');try{await api('/me/trading-setup/trade-url','PUT',{url});setUrl('');setReplacing(false);setOk(tr('Trade URL saved.'));await load();onChanged?.()}catch(e){setErr(e instanceof Error?e.message:tr('Could not save'))}finally{setBusy(false)}}
 async function remove(){setBusy(true);setErr('');setOk('');try{await api('/me/trading-setup/trade-url','DELETE');setOk(tr('Trade URL removed. You cannot list or trade until you add one.'));await load();onChanged?.()}catch(e){setErr(e instanceof Error?e.message:tr('Could not remove'))}finally{setBusy(false)}}
 if(!s)return err?<div className="safety-notice" role="alert">{err}</div>:<p>{tr('Loading…')}</p>;
 const t=s.tradeUrl,editing=!t.configured||replacing;
 // S10-M: once saved, only the masked URL and its actions; the how-to and the field return on Replace.
 return <div className="trading-setup">
  <section className="setup-step"><div className="setup-step-head"><h3>{tr('Steam Trade URL')}</h3><span className={'status '+(t.configured?'success':'warning')}>{t.configured?tr('Saved'):tr('Required')}</span></div>
   {editing&&<p className="small">{tr('Lets the other trader send you an offer on Steam without being Steam friends. Required to list skins, post requests and trade.')}</p>}
   {t.configured&&<div className="setup-saved"><span className="small mono setup-masked">{t.maskedUrl}</span>{!editing&&<div className="decision-actions"><button className="btn sm outline" disabled={busy} onClick={()=>setReplacing(true)}>{tr('Replace')}</button><button className="btn sm outline" disabled={busy} onClick={()=>void remove()}>{tr('Remove')}</button></div>}</div>}
   {t.configured&&<p className="small">{t.boundToVerifiedSteam?tr('Linked to your verified Steam account.'):tr('Not linked to a verified Steam account, so it is never shown to anyone.')}</p>}
   {editing&&<><ol className="small setup-howto"><li>{tr('Open')}{' '}<a href={STEAM_PRIVACY_URL} target="_blank" rel="noopener noreferrer">{tr('Steam › Trade Offers › Who can send me Trade Offers?')}</a></li><li>{tr('Under “Third-Party Sites”, copy the full Trade URL (with')}{' '}<span className="mono">{tr('partner=')}</span> {' '}{tr('and')}{' '}<span className="mono">{tr('token=')}</span>).</li><li>{tr('Paste it here. Only the trader who sends you an agreed offer receives it. Never post it in chat.')}</li></ol>
   <label className="field">{t.configured?tr('Replace Trade URL'):tr('Trade URL')}<input className="input mono" value={url} onChange={e=>setUrl(e.target.value)} placeholder={tr('https://steamcommunity.com/tradeoffer/new/?partner=…&token=…')} autoComplete="off" spellCheck={false} maxLength={200}/></label>
   <div className="decision-actions"><button className="btn sm primary" disabled={busy||!url.trim()} onClick={()=>void save()}>{tr('Save Trade URL')}</button>{t.configured&&<button className="btn sm outline" disabled={busy} onClick={()=>{setReplacing(false);setUrl('')}}>{tr('Cancel')}</button>}</div></>}
  </section>
  <section className="setup-step"><div className="setup-step-head"><h3>{tr('Public Steam inventory')}</h3><span className="status">{s.inventory.visibility==='PUBLIC'?tr('Public'):s.inventory.visibility==='NOT_PUBLIC'?tr('Not public'):tr('Not checked')}</span></div>
   {s.inventory.visibility!=='PUBLIC'&&<p className="small">{tr('Your Trade URL does not make your inventory visible. In Steam, set')}{' '}<strong>{tr('Edit Profile › Privacy Settings › Inventory')}</strong> {' '}{tr('to')}{' '}<strong>{tr('Public')}</strong> {' '}{tr('so your skins can sync. We check it each time your inventory syncs from Steam.')}</p>}
  </section>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {ok&&<div className="mod-flash" role="status">{ok}</div>}
 </div>;
}

export function TradingSetupDialog({api,onClose,onChanged}:{api:Api;onClose:()=>void;onChanged:()=>void}){
 useEffect(()=>{const h=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[onClose]);
 return <div className="modalback" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={tr('Steam trading setup')} onClick={e=>e.stopPropagation()}><div className="modalhead"><h2>{tr('Steam trading setup')}</h2><button className="iconbtn" aria-label={tr('Close')} onClick={onClose}>×</button></div><div className="modalbody"><TradingSetupPanel api={api} onChanged={onChanged}/></div><div className="modalfoot"><button className="btn primary" onClick={onClose}>{tr('Done')}</button></div></section></div>;
}

const REASONS:Record<string,(other:string)=>string>={
 OTHER_SENDS:o=>tr('{0} sends the offer from Steam. Check the exact items there before accepting.',o),
 RECIPIENT_NOT_VERIFIED:o=>tr('{0}\'s Trade URL is saved but not linked to a verified Steam account, so it stays hidden.',o),
 RECIPIENT_NOT_CONFIGURED:o=>tr('{0} removed their Trade URL. Ask them in chat to add it again in their Steam trading setup.',o),
 RECIPIENT_LINK_INVALID:o=>tr('{0}\'s Trade URL no longer matches their verified Steam account. Ask them to update it.',o),
 NOT_AGREED:()=>tr('Available once both players accept the same revision.'),
 CLOSURE_PENDING:()=>tr('Handoff paused while closure is requested.'),
 OFFER_REPORTED:()=>tr('An offer was already reported. Review it in Steam instead of creating another.'),
};

/** Opens the recipient's Steam trade offer page, only for the sender and only with a verified link. */
export function SteamHandoffAction({api,tradeId,otherName,version,onExtension}:{api:Api;tradeId:string;otherName:string;version:number;onExtension?:()=>void}){
 const ext=useExtension();
 const [result,setResult]=useState<{tradeId:string;version:number;handoff:Handoff}|null>(null);
 useEffect(()=>{let live=true;api<Handoff>(`/trades/${tradeId}/handoff`).then(x=>{if(live)setResult({tradeId,version,handoff:x})}).catch(()=>{if(live)setResult(null)});return()=>{live=false}},[api,tradeId,version]);
 const h=result?.tradeId===tradeId&&result.version===version?result.handoff:null;
 if(h?.available&&h.url){
  const helped=!!(ext&&h.prefill);
  const href=helped?h.url+handoffFragment(h.prefill!,tradeId,window.location.origin):h.url;
  return <><a className="btn primary full" href={href} target="_blank" rel="noopener noreferrer">{tr('Open trade offer on Steam')}</a>
   <p className="small">{tr('Opens {0}\'s trade window on Steam (SteamID',otherName)}{' '}{h.recipientSteamId64}).{helped?'':tr(' Add exactly the agreed items below; Steam does not pre-fill them.')}</p>
   {helped?<p className="small ext-note ext-on" role="note"><strong>{tr('SkinTandem Helper is on.')}</strong> {' '}{tr('In Steam, press')}{' '}<em>{tr('Select agreed items')}</em> {' '}{tr('in its panel: it picks exactly these items and adds the code')}{' '}<span className="mono">{h.prefill!.code}</span> {' '}{tr('to the offer message. You still check them and press Send.')}</p>
   :ext?<p className="small ext-note" role="note">{tr('SkinTandem Helper can\'t pre-select this trade because not every item is synced from Steam. Add them by hand.')}</p>
   :canHaveExtension()&&<p className="small ext-note" role="note">{tr('Optional: the')}{' '}<button type="button" className="textbtn" onClick={onExtension}>{tr('SkinTandem Helper')}</button> {' '}{tr('browser extension selects the agreed items for you in Steam\'s window.')}</p>}</>;
 }
 // S06-M: whoever receives the offer has nothing to press here, so no dead button.
 return <>{h?.reason!=='OTHER_SENDS'&&<button className="btn primary full" disabled>{tr('Open trade offer on Steam')}</button>}{h&&h.reason&&<p className="small handoff-reason">{REASONS[h.reason]?.(otherName)}</p>}</>;
}
