'use client';
// S15-B (ADR-014 phases 1–2): what the optional SkinTandem Helper does, what it never does, and how to install it.
import {tr} from '../i18n';
import {useExtension,EXTENSION_STORE_URL} from '../extension';
import './extension-page.css';

export default function ExtensionPage(){
 const ext=useExtension();
 return <section className="ext-page">
  <div className="pagehead"><div><h1>{tr('SkinTandem Helper')}</h1><p>{tr('Optional Chrome extension. SkinTandem works fully without it.')}</p></div>
   <span className={'status ext-status'+(ext?' ok':'')} role="status">{ext?tr('Installed · v{0}',ext):tr('Not installed in this browser')}</span></div>
  <div className="ext-grid">
   <section className="panel ext-card" aria-labelledby="ext-does">
    <h2 id="ext-does">{tr('What it does')}</h2>
    <ol className="ext-steps">
     <li><strong>{tr('Selects the agreed items.')}</strong> {' '}{tr('When you open an agreed trade on Steam from SkinTandem, its panel picks exactly the items of the accepted offer, on both sides, with one click.')}</li>
     <li><strong>{tr('Labels the offer.')}</strong> {' '}{tr('It adds the trade code (for example')}{' '}<span className="mono">{tr('ST-1A2B3C4D')}</span>{tr(') to the offer message so both of you can match it.')}</li>
     <li><strong>{tr('Passes back the offer number.')}</strong> {' '}{tr('After you press Send on Steam, a button takes you to the trade room with the number filled in. You confirm it with Report offer ID.')}</li>
     <li><strong>{tr('Tells the trade what Steam shows.')}</strong> {' '}{tr('When you open your Steam trade offers page, it notes whether SkinTandem offers are waiting, accepted, declined or countered, and passes that on the next time you open SkinTandem. It\'s shown as “seen by your browser · not verified”. When both of you see the same offer accepted, the trade is marked completed and both are notified; it never changes reputation.')}</li>
    </ol>
    <p className="small">{tr('If an agreed item is not in either inventory, or Steam\'s page has changed, it selects nothing and tells you. You then add the items by hand, as without the extension.')}</p>
   </section>
   <section className="panel ext-card" aria-labelledby="ext-never">
    <h2 id="ext-never">{tr('What it never does')}</h2>
    <ul className="ext-never">
     <li>{tr('Work on a Steam link that you did not open from SkinTandem. Forged links get a warning instead.')}</li>
     <li>{tr('Send, accept or confirm a trade offer. Steam\'s buttons and the Steam app\'s confirmation stay yours.')}</li>
     <li>{tr('Read or send your Steam login, cookies, API key or Steam Guard codes.')}</li>
     <li>{tr('Talk to any server, including SkinTandem\'s. Its only permission is to keep a short list of seen offers in this browser; the SkinTandem page records them with your own session.')}</li>
     <li>{tr('Run anywhere except Steam\'s trade offer pages and SkinTandem.')}</li>
    </ul>
   </section>
  </div>
  <section className="panel ext-card ext-install" aria-labelledby="ext-install">
   <h2 id="ext-install">{ext?tr('Installed'):tr('Install')}</h2>
   {ext?<p>{tr('It\'s active in this browser. Open an agreed trade and press')}{' '}<strong>{tr('Open trade offer on Steam')}</strong>.</p>
   :EXTENSION_STORE_URL?<p><a className="btn primary" href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer">{tr('Add to Chrome')}</a></p>
   :<><p>{tr('It isn\'t on the Chrome Web Store yet. To install it by hand in Chrome, Edge or Brave:')}</p>
    <ol className="ext-steps">
     <li>{tr('Find the')}{' '}<span className="mono">{tr('apps/extension')}</span> {' '}{tr('folder in your copy of the SkinTandem repository.')}</li>
     <li>{tr('Open')}{' '}<span className="mono">{tr('chrome://extensions')}</span> {' '}{tr('and turn on')}{' '}<strong>{tr('Developer mode')}</strong> {' '}{tr('(top right).')}</li>
     <li>{tr('Press')}{' '}<strong>{tr('Load unpacked')}</strong> {' '}{tr('and choose that folder.')}</li>
     <li>{tr('Reload this page. It will say “Installed”.')}</li>
    </ol></>}
  </section>
 </section>;
}
