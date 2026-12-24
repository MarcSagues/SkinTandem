'use client';
// S15-B (ADR-014 phases 1–2): what the optional SkinTandem Helper does, what it never does, and how to install it.
import {tr,intl} from '../i18n';
import {useExtension,installedText,useLinkState,setBackgroundCheck,EXTENSION_STORE_URL,type ExtensionLink} from '../extension';
import './extension-page.css';

const ART=[
 <svg key="0" viewBox="0 0 200 104"><rect x="28" y="22" width="60" height="60" rx="6"/><rect x="112" y="22" width="60" height="60" rx="6"/><path d="M28 42h60M28 62h60M48 22v60M68 22v60M112 42h60M112 62h60M132 22v60M152 22v60"/><rect className="on fill" x="48" y="42" width="20" height="20"/><rect className="on fill" x="132" y="22" width="20" height="20"/><rect className="on fill" x="152" y="42" width="20" height="20"/></svg>,
 <svg key="1" viewBox="0 0 200 104"><path className="on fill" d="M38 28h124a8 8 0 0 1 8 8v28a8 8 0 0 1-8 8H82L62 86V72H38a8 8 0 0 1-8-8V36a8 8 0 0 1 8-8Z"/><text x="100" y="55">ST-1A2B3C4D</text></svg>,
 <svg key="2" viewBox="0 0 200 104"><rect x="22" y="32" width="58" height="40" rx="6"/><rect className="on fill" x="120" y="32" width="58" height="40" rx="6"/><path className="on" d="M88 52h22m-7-7 7 7-7 7M133 46h32M133 58h20"/><path d="M34 46h34M34 58h22"/></svg>,
 <svg key="3" viewBox="0 0 200 104"><circle className="on fill" cx="72" cy="52" r="22"/><circle className="on fill" cx="128" cy="52" r="22"/><path className="on" d="m62 53 7 7 13-15M118 53l7 7 13-15"/></svg>,
];
export default function ExtensionPage(){
 const ext=useExtension(),link=useLinkState();
 return <section className="ext-page">
  <div className="pagehead"><div><h1>{tr('SkinTandem Helper')}</h1><p>{tr('Optional Chrome extension. SkinTandem works fully without it.')}</p></div>
   <span className={'status ext-status'+(ext?' ok':'')} role="status">{ext?installedText(ext):tr('Not installed in this browser')}</span></div>
  <h2>{tr('What it does in a trade')}</h2>
  <ol className="ext-flow">
   <li><div className="ext-art" aria-hidden="true">{ART[0]}</div><strong>{tr('Adds the agreed items')}</strong><p>{tr('In Steam\'s trade window, it adds exactly what you both accepted, on both sides.')}</p></li>
   <li><div className="ext-art" aria-hidden="true">{ART[1]}</div><strong>{tr('Labels the offer')}</strong><p>{tr('It adds the trade code to the offer message, so you both recognise it.')}</p></li>
   <li><div className="ext-art" aria-hidden="true">{ART[2]}</div><strong>{tr('Brings back the offer number')}</strong><p>{tr('You press Send on Steam. It then takes you to the trade room with the number filled in.')}</p></li>
   <li><div className="ext-art" aria-hidden="true">{ART[3]}</div><strong>{tr('Notices when it is done')}</strong><p>{tr('With Chrome open, it checks your agreed trades every few minutes, even without SkinTandem open. When the offer is accepted, the trade finishes by itself.')}</p></li>
  </ol>
  <section className="panel ext-install" aria-labelledby="ext-install">
   <h2 id="ext-install">{ext?tr('Installed'):tr('Install')}</h2>
   {ext?<p>{tr('It\'s active in this browser. Open an agreed trade and press')}{' '}<strong>{tr('Open trade offer on Steam')}</strong>.</p>
   :EXTENSION_STORE_URL?<p><a className="btn primary" href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer">{tr('Add to Chrome')}</a></p>
   :<><p>{tr('It isn\'t on the Chrome Web Store yet. To install it by hand in Chrome, Edge or Brave:')}</p>
    <ol>
     <li>{tr('Find the')}{' '}<span className="mono">{tr('apps/extension')}</span> {' '}{tr('folder in your copy of the SkinTandem repository.')}</li>
     <li>{tr('Open')}{' '}<span className="mono">{tr('chrome://extensions')}</span> {' '}{tr('and turn on')}{' '}<strong>{tr('Developer mode')}</strong> {' '}{tr('(top right).')}</li>
     <li>{tr('Press')}{' '}<strong>{tr('Load unpacked')}</strong> {' '}{tr('and choose that folder.')}</li>
     <li>{tr('Reload this page. It will say “Installed”.')}</li>
    </ol></>}
  </section>
  {ext&&link&&<BackgroundCheck link={link}/>}
  <div className="ext-cols">
   <section aria-labelledby="ext-never"><h2 id="ext-never">{tr('What it never does')}</h2><ul className="ext-list">
    <li>{tr('Send, accept or confirm an offer.')}<small>{tr('Steam\'s buttons and the confirmation in the Steam app stay yours.')}</small></li>
    <li>{tr('Read your Steam login, cookies, API key or Steam Guard codes.')}</li>
    <li>{tr('Work on a Steam link that you did not open from SkinTandem.')}<small>{tr('Forged links get a warning instead.')}</small></li>
   </ul></section>
   <section aria-labelledby="ext-limits"><h2 id="ext-limits">{tr('Good to know')}</h2><ul className="ext-list">
    <li>{tr('It reads your Steam trade offers page only while you have an agreed trade pending.')}<small>{tr('It tells SkinTandem the state of those offers and nothing about the rest.')}</small></li>
    <li>{tr('If an item is missing or Steam\'s page has changed, it selects nothing and tells you.')}<small>{tr('You add the items by hand, as without the extension.')}</small></li>
    <li>{tr('The other trader does not need it.')}<small>{tr('What your browser sees is checked against both public inventories. It never changes reputation.')}</small></li>
   </ul></section>
  </div>
 </section>;
}

/** S16-D: the check that runs with no SkinTandem page open. On by default; the user can turn it off here. */
function BackgroundCheck({link}:{link:ExtensionLink}){
 const r=link.lastCheck?.result,when=link.lastCheck?new Date(link.lastCheck.at).toLocaleTimeString(intl,{hour:'2-digit',minute:'2-digit'}):'';
 return <section className="panel ext-install ext-background" aria-labelledby="ext-background"><div><h2 id="ext-background">{tr('Automatic check')}</h2>
  <p role="status">{!link.on?tr('Off. Your trades update when you open SkinTandem or confirm them by hand.'):!link.lastCheck?tr('On. The first check runs in a moment.'):r==='OK'?tr('On. Last check at {0}.',when):r==='STEAM_SIGNED_OUT'?tr('Chrome is not signed in to Steam, so it cannot see your offers. Sign in at steamcommunity.com.'):tr('The last check at {0} did not work. It tries again by itself.',when)}</p></div>
  <button type="button" className="btn outline" onClick={()=>setBackgroundCheck(!link.on)}>{link.on?tr('Turn off'):tr('Turn on')}</button></section>;
}
