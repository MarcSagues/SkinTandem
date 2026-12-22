'use client';
// S10-M (Marc, 2026-12-21): a compact trader profile. Only facts that exist are shown; listings are visible at once
// as Market cards; the Steam trading setup lives in Settings.
import {tr,intl} from '../i18n';
import Avatar from './Avatar';
import {useCallback,useEffect,useState} from 'react';
import {ReportDialog} from './ModerationDialogs';
import {MarketCard,LocalModal,type Listing,type Item,type MarketPage} from './Market';
import {type Api,type Profile as ProfileInfo,type Prefill} from '../api-types';
import {estimateText} from '../trade-view';
import {CardSkeleton,RowSkeleton} from './Skeleton';
import './profile.css';

/** The facts worth showing: never a row of dashes for data SkinTandem does not have. */
export function profileFacts(p:ProfileInfo):{label:string;value:string;tone?:'red'}[]{
 const facts:{label:string;value:string;tone?:'red'}[]=[
  {label:p.listed_count===1?tr('skin listed'):tr('skins listed'),value:String(p.listed_count)},
  {label:tr('listed value'),value:p.listed_count?estimateText(p.listed_estimate_minor):'—'},
  {label:p.completed_trades===1?tr('completed trade'):tr('completed trades'),value:String(p.completed_trades)},
 ];
 if(p.reversals_last_90_days!=null)facts.push({label:tr('reversals (90 days)'),value:String(p.reversals_last_90_days),tone:p.reversals_last_90_days>0?'red':undefined});
 if(p.steam_account_age_days!=null)facts.push({label:tr('Steam account age'),value:p.steam_account_age_days>=365?Math.floor(p.steam_account_age_days/365)+' y':p.steam_account_age_days+' d'});
 if(p.member_since)facts.push({label:tr('member since'),value:new Date(p.member_since).toLocaleDateString(intl,{month:'short',year:'numeric'})});
 return facts;
}

type Props={id:string;actor:string;api:Api;onBack:()=>void;onOwnInventory:()=>void;onMakeOffer:(prefill:Prefill)=>void;onSettings?:()=>void};
export default function Profile({id,actor,api,onBack,onOwnInventory,onMakeOffer,onSettings}:Props){
 const own=actor===id;
 const [profile,setProfile]=useState<ProfileInfo|null>(null),[err,setErr]=useState(''),[reporting,setReporting]=useState(false),[blocking,setBlocking]=useState(false),[busy,setBusy]=useState(false);
 const [view,setView]=useState<'listed'|'all'>('listed'),[page,setPage]=useState<MarketPage|null>(null),[all,setAll]=useState<Item[]|null>(null),[loading,setLoading]=useState(false);
 useEffect(()=>{let active=true;api<ProfileInfo>('/traders/'+encodeURIComponent(id)).then(p=>{if(active)setProfile(p)}).catch(e=>{if(active)setErr(e instanceof Error?e.message:tr('Profile unavailable'))});return()=>{active=false}},[id,api]);
 const load=useCallback(async(cursor?:string|null)=>{
  setLoading(true);
  try{const p=await api<MarketPage>('/market?owner='+encodeURIComponent(id)+(cursor?'&cursor='+cursor:''));setPage(old=>cursor&&old?{...p,items:[...old.items,...p.items]}:p)}
  catch(e){setErr(e instanceof Error?e.message:tr('Listings unavailable'))}finally{setLoading(false)}
 },[api,id]);
 useEffect(()=>{void load()},[load]);
 // S20-B: a block works in both directions; only the person who set it can lift it.
 async function setBlocked(on:boolean){setBusy(true);setErr('');try{await api('/me/blocks/'+encodeURIComponent(id),on?'PUT':'DELETE');setProfile(p=>p&&{...p,blocked_by_me:on});setBlocking(false);setView('listed');setAll(null);await load()}catch(e){setErr(e instanceof Error?e.message:tr('Could not save'));setBlocking(false)}finally{setBusy(false)}}
 async function showAll(){setView('all');if(all||own)return;try{setAll(await api<Item[]>('/traders/'+encodeURIComponent(id)+'/inventory'))}catch(e){setErr(e instanceof Error?e.message:tr('Inventory unavailable'))}}
 const name=profile?.display_name??'';
 // S10-P: only a steamcommunity.com profile URL is ever linked.
 const steamUrl=profile?.steam_profile_url&&/^https:\/\/steamcommunity\.com\/profiles\/7656119\d{10}$/.test(profile.steam_profile_url)?profile.steam_profile_url:null;
 const offer=(itemId?:string)=>onMakeOffer({recipientId:id,recipientName:name,offeredAssetIds:[],requestedAssetIds:itemId?[itemId]:[]});
 const asListing=(x:Item):Listing=>({...x,listing_id:x.id,owner_name:name,accepts_items_i_own:false,mine:own});
 const cards=view==='listed'?(page?.items??[]):(all??[]).map(asListing);
 return <>
  <div className="breadcrumb"><button onClick={onBack}>{tr('← Back')}</button></div>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {!profile?(!err&&<RowSkeleton count={1} label={tr('Loading profile…')}/>):<section className="profile-page">
   <header className="panel profile-card">
    <Avatar className="profile-avatar" name={name} hash={profile.avatar_hash} size="full"/>
    <div className="profile-id">
     <h1>{name}</h1>
     <span className={'profile-badge'+(profile.identity_verified?' verified':'')}>{profile.identity_verified?tr('✓ Steam verified'):tr('Demo account')}</span>
    </div>
    <div className="profile-actions">
     {steamUrl&&<a className="btn outline" href={steamUrl} target="_blank" rel="noopener noreferrer">{tr('Steam profile ↗')}</a>}
     {own?<><button className="btn" onClick={onOwnInventory}>{tr('Manage inventory')}</button>{onSettings&&<button className="btn outline" onClick={onSettings}>{tr('Settings')}</button>}</>
      :<>{profile.blocked_by_me?<button className="btn" disabled={busy} onClick={()=>void setBlocked(false)}>{tr('Unblock')}</button>:<button className="btn primary" onClick={()=>offer()}>{tr('Make offer')}</button>}{!profile.blocked_by_me&&<button className="textbtn profile-report" onClick={()=>setBlocking(true)}>{tr('Block')}</button>}<button className="textbtn profile-report" aria-label={tr('Report trader')} onClick={()=>setReporting(true)}>{tr('Report')}</button></>}
    </div>
    <dl className="profile-facts">{profileFacts(profile).map(f=><div key={f.label}><dt>{f.label}</dt><dd className={f.tone}>{f.value}</dd></div>)}</dl>
   </header>
   <div className="profile-tabs segment" role="tablist" aria-label={tr('Items')}>
    <button role="tab" aria-selected={view==='listed'} className={view==='listed'?'active':''} onClick={()=>setView('listed')}>{tr('Listed')}{page?` (${page.total})`:''}</button>
    {own?<button role="tab" aria-selected={false} onClick={onOwnInventory}>{tr('Whole inventory')}</button>
     :<button role="tab" aria-selected={view==='all'} className={view==='all'?'active':''} onClick={()=>void showAll()}>{tr('All tradable')}</button>}
   </div>
   {cards.length?<div className="marketgrid profile-grid">{cards.map(l=><MarketCard key={l.listing_id} listing={l} listMode={false} onDetail={()=>{if(own)onOwnInventory();else offer(l.id)}} onOffer={()=>offer(l.id)}/>)}</div>
    :(view==='listed'?!page&&loading:!all&&!err)?<CardSkeleton count={5} label={tr('Loading skins…')}/>
    :<div className="empty compact">{profile.blocked_by_me?tr('You blocked this trader.'):view==='listed'?(own?tr('You have no listings yet.'):tr('{0} has no listings right now.',name)):tr('No tradable items.')}</div>}
   {view==='listed'&&page?.nextCursor&&<div className="market-more"><button className="btn" disabled={loading} onClick={()=>void load(page.nextCursor)}>{loading?tr('Loading…'):tr('Load more')}</button></div>}
  </section>}
  {blocking&&profile&&<LocalModal title={tr('Block {0}?',name)} onClose={()=>!busy&&setBlocking(false)} footer={<><button className="btn outline" disabled={busy} onClick={()=>setBlocking(false)}>{tr('Cancel')}</button><button className="btn danger" disabled={busy} onClick={()=>void setBlocked(true)}>{tr('Block')}</button></>}><p>{tr('You will not see each other\'s listings or requests, and neither can send offers or messages. Open offers between you are closed.')}</p><p className="muted">{tr('They are not told. You can undo it here or in Settings.')}</p></LocalModal>}
  {reporting&&profile&&<ReportDialog api={api} targetKind="USER" targetId={id} subject={name} onClose={()=>setReporting(false)}/>}
 </>;
}
