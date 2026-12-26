'use client';
// S26-Q: news about skins (what you look for, what you saved). On unless someone turns it off.
import {useEffect,useState} from 'react';
import {tr} from '../i18n';
import type {Api} from '../api-types';
export default function SkinAlertsSetting({api}:{api:Api}){
 const [on,setOn]=useState<boolean|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;api<{on:boolean}>('/me/skin-alerts').then(r=>{if(live)setOn(r.on)}).catch(()=>{});return()=>{live=false}},[api]);
 async function save(next:boolean){const before=on;setOn(next);setError('');try{setOn((await api<{on:boolean}>('/me/skin-alerts','PUT',{on:next})).on)}catch(e){setOn(before);setError(e instanceof Error?e.message:tr('Could not save'))}}
 return <div className="set-row"><div><label htmlFor="set-skin-alerts"><strong>{tr('Tell me about skins')}</strong></label><small role={error?'alert':undefined}>{error||tr('When someone lists a skin you are looking for, or one you saved gets cheaper or goes away.')}</small></div><input id="set-skin-alerts" type="checkbox" checked={on??true} disabled={on===null} onChange={e=>void save(e.target.checked)}/></div>;
}
