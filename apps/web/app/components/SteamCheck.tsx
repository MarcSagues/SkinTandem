'use client';
// S26-K (ADR-019): the extension opens Steam only when this is pressed. It looks once for the offer of the agreed trades and says how it went.
import {useEffect,useRef,useState} from 'react';
import {tr,intl} from '../i18n';
import {checkOnSteam,SIGHTINGS_EVENT,useLinkState,type ExtensionLink} from '../extension';

export const checkText=(r:NonNullable<ExtensionLink['lastCheck']>):string=>{
 const at=new Date(r.at).toLocaleTimeString(intl,{hour:'2-digit',minute:'2-digit'});
 return r.result==='OK'?tr('Checked at {0}.',at):r.result==='STEAM_SIGNED_OUT'?tr('Chrome is not signed in to Steam, so it cannot see your offers. Sign in at steamcommunity.com.'):r.result==='STEAM_BUSY'?tr('Steam is limiting requests right now. Try again in a few minutes.'):tr('It could not check. Try again in a moment.');
};
export default function SteamCheck(){
 const link=useLinkState(),[since,setSince]=useState(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const last=link?.lastCheck,done=!!since&&!!last?.looked&&last.at>=since,waiting=!!since&&!done;
 // The extension has already told SkinTandem what it saw: read the trade again.
 useEffect(()=>{if(done)window.dispatchEvent(new Event(SIGHTINGS_EVENT))},[done]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
 if(!link?.on||!link.account||!link.canCheck)return null;
 // Pressed again within a few seconds, it does not go to Steam: the last answer still holds.
 const press=()=>{setSince(Date.now()-20_000);checkOnSteam();if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>setSince(0),15_000)};
 return <p className="steam-check"><button type="button" className="btn outline sm" disabled={waiting} onClick={press}>{waiting?tr('Checking…'):tr('Check on Steam')}</button>{done&&last&&<small role="status">{checkText(last)}</small>}</p>;
}
