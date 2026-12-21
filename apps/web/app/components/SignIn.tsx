'use client';
// S06-E: what a visitor sees before signing in. Says what SkinTandem is in one screen; the demo keeps its account list.
import {nameOf} from '../api-types';
import SiteFooter from './SiteFooter';

export type LoginCapabilities={mode:'local-demo'|'steam';demoSignIn:boolean;steamSignIn:{available:boolean;reason:string;startPath?:string}};
const STEPS=[['Find a trader','List your skins or say what you want. Matches show who has it and what they accept.'],
 ['Agree the exact items','Offer, counter and chat until you both accept the same items, with reference prices on both sides.'],
 ['Swap on Steam','Send the offer from your own Steam account. SkinTandem never holds skins or money.']] as const;

export default function SignIn({capabilities,error,busy,demoAccounts,steamHref,onDemo,onRetry}:{capabilities:LoginCapabilities|null|undefined;error:string;busy:boolean;demoAccounts:readonly string[];steamHref:string|null;onDemo:(actor:string)=>void;onRetry:()=>void}){
 const demo=capabilities?.demoSignIn===true;
 return <><header className="topbar"><span className="brand"><span className="brandmark"><i/><i/></span><span className="wordmark">SKIN<em>TANDEM</em></span></span></header>
  <main className="main landing">
   <section className="landing-copy"><h1>Trade CS2 skins, skin for skin</h1>
    <p>Agree a swap directly with another player and complete it on Steam. No deposits, no balance, no fees.</p>
    <ol>{STEPS.map(([t,d],i)=><li key={t}><span aria-hidden="true">{i+1}</span><div><h2>{t}</h2><p>{d}</p></div></li>)}</ol></section>
   <section className="panel landing-card" aria-labelledby="signin-title">
    <h2 id="signin-title">Sign in</h2>
    {error&&<div role="alert" className="safety-notice">{error}</div>}
    {capabilities===undefined?<p className="muted" role="status">Connecting…</p>
     :capabilities===null?<><p className="muted">SkinTandem is not answering right now.</p><button className="btn outline full" onClick={onRetry}>Try again</button></>
     :<>{demo&&<><p className="muted">Local demo with fictional accounts and items.</p><div className="auth-accounts">{demoAccounts.map(actor=><button key={actor} className="btn outline auth-account" disabled={busy} onClick={()=>onDemo(actor)}><span className="avatar" aria-hidden="true">{nameOf(actor).slice(0,2).toUpperCase()}</span><strong>{nameOf(actor)}</strong><span>›</span></button>)}</div></>}
      {steamHref&&<><a className="btn primary full" href={steamHref}>Sign in with Steam</a>
       <ul className="landing-trust"><li>You sign in on Steam&apos;s own page. We never see your password or Steam Guard codes.</li><li>We only receive your SteamID and your public Steam name and avatar.</li><li>Check that the address starts with <span className="mono">https://steamcommunity.com</span>.</li></ul>
       <p className="small muted">By signing in you accept the <a href="/terms">Terms</a> and the <a href="/privacy">Privacy policy</a>.</p></>}</>}
   </section>
  </main><SiteFooter/></>;
}
