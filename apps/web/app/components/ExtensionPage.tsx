'use client';
// S15-B (ADR-014 phases 1–2): what the optional SkinTandem Helper does, what it never does, and how to install it.
import {tr} from '../i18n';
import {useExtension,installedText,useLinkState,setBackgroundCheck,setSteamAuto,EXTENSION_STORE_URL,type ExtensionLink} from '../extension';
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
   <li><div className="ext-art" aria-hidden="true">{ART[0]}</div><strong>{tr('Adds the agreed items')}</strong><p>{tr('Press its button in Steam\'s trade window and it adds exactly what you both accepted, on both sides.')}</p></li>
   <li><div className="ext-art" aria-hidden="true">{ART[1]}</div><strong>{tr('Labels the offer')}</strong><p>{tr('It adds the trade code to the offer message, so you both recognise it.')}</p></li>
   <li><div className="ext-art" aria-hidden="true">{ART[2]}</div><strong>{tr('Brings back the offer number')}</strong><p>{tr('You press Send on Steam. It then takes you to the trade room with the number filled in.')}</p></li>
   <li><div className="ext-art" aria-hidden="true">{ART[3]}</div><strong>{tr('SkinTandem marks it as done')}</strong><p>{tr('It sees the skins change hands in both public inventories, in a few minutes. You press nothing.')}</p></li>
  </ol>
  <aside className="safety-notice ext-risk" role="note"><strong>{tr('Valve has not authorised this extension.')}</strong> {tr('The Steam Subscriber Agreement forbids programs that automate actions on Steam, and Valve could restrict your account for using it. If you do not want that risk, make the trade by hand: everything works without it.')} <a href="https://store.steampowered.com/subscriber_agreement/" target="_blank" rel="noopener noreferrer">{tr('Steam Subscriber Agreement')}</a></aside>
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
  {ext&&link?.on&&link.account&&link.canAuto&&<SteamWatch link={link}/>}
  <div className="ext-cols">
   <section aria-labelledby="ext-never"><h2 id="ext-never">{tr('What it never does')}</h2><ul className="ext-list">
    <li>{tr('Send, accept or confirm an offer.')}<small>{tr('Steam\'s buttons and the confirmation in the Steam app stay yours.')}</small></li>
    <li>{tr('Read your Steam login, cookies, API key or Steam Guard codes.')}</li>
    <li>{tr('Work on a Steam link that you did not open from SkinTandem.')}<small>{tr('Forged links get a warning instead.')}</small></li>
   </ul></section>
   <section aria-labelledby="ext-limits"><h2 id="ext-limits">{tr('Good to know')}</h2><ul className="ext-list">
    <li>{tr('You do not have to check anything on Steam.')}<small>{tr('In a hurry, or is an inventory private? Press “Check on Steam” in the trade and the extension looks once at your own offers.')}</small></li>
    <li>{tr('The extension reads your Steam trade offers page only when you ask, when you open it yourself, or if you turn on “Watch my offer on Steam”.')}<small>{tr('It tells SkinTandem the state of the offers in your agreed trades. The rest are neither kept nor sent.')}</small></li>
    <li>{tr('If an item is missing or Steam\'s page has changed, it selects nothing and tells you.')}<small>{tr('You add the items by hand, as without the extension.')}</small></li>
    <li>{tr('The other trader does not need it.')}<small>{tr('What your browser sees is checked against both public inventories. It never changes reputation.')}</small></li>
   </ul></section>
  </div>
 </section>;
}

/** S16-D, S26-K: connected, it asks SkinTandem (never Steam) whether a trade is done, to tell you. The user can turn it off here. */
function BackgroundCheck({link}:{link:ExtensionLink}){
 return <section className="panel ext-install ext-background" aria-labelledby="ext-background"><div><h2 id="ext-background">{tr('Notices and “Check on Steam”')}</h2>
  <p role="status">{!link.on?tr('Off. The extension only adds the agreed items.'):tr('On. Every 15 minutes it asks SkinTandem, not Steam, whether a trade is done, to tell you.')}</p></div>
  <button type="button" className="btn outline" onClick={()=>setBackgroundCheck(!link.on)}>{link.on?tr('Turn off'):tr('Turn on')}</button></section>;
}
/** S26-AR (ADR-022): reading Steam without a press is a choice of each person, explained before the switch and off until then. */
function SteamWatch({link}:{link:ExtensionLink}){
 return <section className="panel ext-install ext-background" aria-labelledby="ext-watch"><div><h2 id="ext-watch">{tr('Watch my offer on Steam')}</h2>
  <p>{tr('Tells you if they accept, decline or cancel your offer, without you pressing anything. While you have an agreed trade pending and Chrome open, the extension reads your Steam trade offers page every few minutes. Only the state of the offers in your agreements leaves your browser.')}</p>
  <p>{tr('Steam does not authorise programs that act by themselves and could restrict your account. If you prefer not to risk it, leave it off: trades that go well are marked as done anyway.')}</p>
  <p role="status">{link.steamAuto?tr('On. You can turn it off at any time.'):tr('Off')}</p></div>
  <button type="button" className={'btn'+(link.steamAuto?' outline':' primary')} onClick={()=>setSteamAuto(!link.steamAuto)}>{link.steamAuto?tr('Turn off'):tr('Turn on')}</button></section>;
}
