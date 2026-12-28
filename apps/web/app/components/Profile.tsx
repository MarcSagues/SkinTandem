'use client';
// S10-M (Marc, 2026-12-21): a compact trader profile. Only facts that exist are shown; listings are visible at once
// as Market cards; the Steam trading setup lives in Settings.
import {tr,intl} from '../i18n';
import Info from './Info';
import Avatar from './Avatar';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {ReportDialog} from './ModerationDialogs';
import {MarketCard,LocalModal,type Listing,type Item,type MarketPage} from './Market';
import EditListing from './EditListing';
import {useMore} from '../use-more';
import {type Api,type Profile as ProfileInfo,type Prefill} from '../api-types';
import {estimateText} from '../trade-view';
import {CardSkeleton,RowSkeleton} from './Skeleton';
import {RepBadge,RepBadgeRequest,repBadgeText} from './RepBadge';
import './profile.css';

/** The facts worth showing: never a row of dashes for data SkinTandem does not have. */
export function profileFacts(p:ProfileInfo):{label:string;value:string;tone?:'red'}[]{
 const facts:{label:string;value:string;tone?:'red'}[]=[
  {label:p.listed_count===1?tr('skin listed'):tr('skins listed'),value:String(p.listed_count)},
 ];
 // S25-C: only skins with a known price count, and nothing is shown for what is not known.
 if(p.listed_count&&p.listed_estimate_minor)facts.push({label:tr('listed value'),value:estimateText(p.listed_estimate_minor)});
 if(p.completed_trades)facts.push({label:p.completed_trades===1?tr('completed trade'):tr('completed trades'),value:String(p.completed_trades)});
 if(p.reversals_last_90_days!=null)facts.push({label:tr('reversals (90 days)'),value:String(p.reversals_last_90_days),tone:p.reversals_last_90_days>0?'red':undefined});
 if(p.steam_account_age_days!=null)facts.push({label:tr('Steam account age'),value:p.steam_account_age_days>=365?Math.floor(p.steam_account_age_days/365)+' y':p.steam_account_age_days+' d'});
 if(p.member_since)facts.push({label:tr('member since'),value:new Date(p.member_since).toLocaleDateString(intl,{month:'short',year:'numeric'})});
 return facts;
}

type Props={id:string;actor:string;api:Api;onOwnInventory:()=>void;onMakeOffer:(prefill:Prefill)=>void;/** This account decides on the badges. */moderator:boolean;onSettings?:()=>void};
export default function Profile({id,actor,api,onOwnInventory,onMakeOffer,onSettings,moderator}:Props){
 const own=actor===id;
 const [profile,setProfile]=useState<ProfileInfo|null>(null),[err,setErr]=useState(''),[reporting,setReporting]=useState(false),[blocking,setBlocking]=useState(false),[busy,setBusy]=useState(false);
 const [page,setPage]=useState<MarketPage|null>(null),[all,setAll]=useState<Item[]|null>(null),[loading,setLoading]=useState(false),[editing,setEditing]=useState<Listing|null>(null);
 useEffect(()=>{let active=true;api<ProfileInfo>('/traders/'+encodeURIComponent(id)).then(p=>{if(active)setProfile(p)}).catch(e=>{if(active)setErr(e instanceof Error?e.message:tr('Profile unavailable'))});return()=>{active=false}},[id,api]);
 const load=useCallback(async(cursor?:string|null)=>{
  setLoading(true);
  try{const p=await api<MarketPage>('/market?owner='+encodeURIComponent(id)+'&sort=value-high'+(cursor?'&cursor='+cursor:''));setPage(old=>cursor&&old?{...p,items:[...old.items,...p.items]}:p)}
  catch(e){setErr(e instanceof Error?e.message:tr('Listings unavailable'))}finally{setLoading(false)}
 },[api,id]);
 useEffect(()=>{void load()},[load]);
 // S20-B: a block works in both directions; only the person who set it can lift it.
 async function setBlocked(on:boolean){setBusy(true);setErr('');try{await api('/me/blocks/'+encodeURIComponent(id),on?'PUT':'DELETE');setProfile(p=>p&&{...p,blocked_by_me:on});setBlocking(false);setAll(null);await load()}catch(e){setErr(e instanceof Error?e.message:tr('Could not save'));setBlocking(false)}finally{setBusy(false)}}
 // S25-C (Marc: "I don't understand On the Market and All tradable"): one page. First what they offer; below, the rest of their
 // skins, only if there are any.
 const blocked=!!profile?.blocked_by_me;
 useEffect(()=>{if(own||!profile||blocked)return;let live=true;api<Item[]>('/traders/'+encodeURIComponent(id)+'/inventory').then(x=>{if(live)setAll(x)},()=>{});return()=>{live=false}},[api,id,own,blocked,!!profile]);
 const name=profile?.display_name??'';
 // S10-P: only a steamcommunity.com profile URL is ever linked.
 const steamUrl=profile?.steam_profile_url&&/^https:\/\/steamcommunity\.com\/profiles\/7656119\d{10}$/.test(profile.steam_profile_url)?profile.steam_profile_url:null;
 const offer=(itemId?:string)=>onMakeOffer({recipientId:id,recipientName:name,offeredAssetIds:[],requestedAssetIds:itemId?[itemId]:[]});
 const asListing=(x:Item):Listing=>({...x,listing_id:x.id,owner_name:name,accepts_items_i_own:false,mine:own});
 const listed=page?.items??[],rest=useMemo(()=>(all??[]).filter(x=>!x.listed&&!x.reserved&&x.tradable!==false).sort((a,b)=>b.price_minor-a.price_minor),[all]),more=useMore(rest.length,40,id);
 const [mark,setMark]=useState<HTMLElement|null>(null);
 useEffect(()=>{if(!mark||!page?.nextCursor||loading||typeof IntersectionObserver==='undefined')return;const next=page.nextCursor,o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))void load(next)},{rootMargin:'800px 0px'});o.observe(mark);return()=>o.disconnect()},[mark,page,loading,load]);
 const grid=(items:Listing[])=>items.map(l=><MarketCard key={l.listing_id} listing={l} listMode={false} onEdit={own?()=>setEditing(l):undefined} onDetail={()=>{if(own)setEditing(l);else offer(l.id)}} onOffer={()=>offer(l.id)}/>);
 return <>
  {err&&<div className="safety-notice" role="alert">{err}</div>}
  {!profile?(!err&&<RowSkeleton count={1} label={tr('Loading profile…')}/>):<section className="profile-page">
   <header className="panel profile-card">
    <Avatar className="profile-avatar" name={name} hash={profile.avatar_hash} size="full"/>
    <div className="profile-id">
     <h1>{name}</h1>
     <span className={'profile-badge'+(profile.identity_verified?' verified':'')}>{profile.identity_verified?tr('✓ Steam verified'):tr('Demo account')}</span>
     <RepBadge at={profile.rep_badge_at}/>
    </div>
    <div className="profile-actions">
     {steamUrl&&<a className="btn outline" href={steamUrl} target="_blank" rel="noopener noreferrer">{tr('Steam profile ↗')}</a>}
     {own?<><button className="btn" onClick={onOwnInventory}>{tr('Manage inventory')}</button>{onSettings&&<button className="btn outline" onClick={onSettings}>{tr('Settings')}</button>}</>
      :<>{profile.blocked_by_me?<button className="btn" disabled={busy} onClick={()=>void setBlocked(false)}>{tr('Unblock')}</button>:<button className="btn primary" onClick={()=>offer()}>{tr('Make offer')}</button>}{!profile.blocked_by_me&&<button className="textbtn profile-report" onClick={()=>setBlocking(true)}>{tr('Block')}</button>}<button className="textbtn profile-report" aria-label={tr('Report trader')} onClick={()=>setReporting(true)}>{tr('Report')}</button></>}
    </div>
    <dl className="profile-facts">{profileFacts(profile).map(f=><div key={f.label}><dt>{f.label}</dt><dd className={f.tone}>{f.value}</dd></div>)}</dl>
    {profile.rep_badge_at&&<small className="rep-note">{repBadgeText(profile.rep_badge_at)}</small>}
   </header>
   {own&&<RepBadgeRequest api={api} moderator={moderator} onChanged={()=>{api<ProfileInfo>('/traders/'+encodeURIComponent(id)).then(setProfile,()=>{})}}/>}
   <h2 className="profile-listed">{own?tr('Your skins on the Market'):tr('Skins on offer')}{page?.total?<span>{page.total}</span>:null}</h2>
   {listed.length?<div className="marketgrid profile-grid">{grid(listed)}</div>
    :!page&&loading?<CardSkeleton count={5} label={tr('Loading skins…')}/>
    :<div className="empty compact">{blocked?tr('You blocked this trader.'):own?tr('You have no listings yet.'):tr('{0} has no listings right now.',name)}</div>}
   {page?.nextCursor&&<div className="market-more" ref={setMark}><button className="btn" disabled={loading} onClick={()=>void load(page.nextCursor)}>{loading?tr('Loading…'):tr('Load more')}</button></div>}
   {!blocked&&!!page&&!page.nextCursor&&rest.length>0&&<><h2 className="profile-listed">{tr('Also has')}<span>{rest.length}</span><Info about={tr('Also has')}>{tr('Not listed, but you can ask for them in an offer.')}</Info></h2><div className="marketgrid profile-grid">{grid(rest.slice(0,more.shown).map(asListing))}{more.shown<rest.length&&<div ref={more.ref} className="more-mark" aria-hidden="true"/>}</div></>}
  </section>}
  {editing&&<EditListing key={editing.listing_id} item={{...editing,listed:true}} api={api} onClose={()=>setEditing(null)} onSaved={async()=>{setEditing(null);await load()}}/>}
  {blocking&&profile&&<LocalModal title={tr('Block {0}?',name)} onClose={()=>!busy&&setBlocking(false)} footer={<><button className="btn outline" disabled={busy} onClick={()=>setBlocking(false)}>{tr('Cancel')}</button><button className="btn danger" disabled={busy} onClick={()=>void setBlocked(true)}>{tr('Block')}</button></>}><p>{tr('You will not see each other\'s listings or requests, and neither can send offers or messages. Open offers between you are closed.')}</p><p className="muted">{tr('They are not told. You can undo it here or in Settings.')}</p></LocalModal>}
  {reporting&&profile&&<ReportDialog api={api} targetKind="USER" targetId={id} subject={name} onClose={()=>setReporting(false)}/>}
 </>;
}
