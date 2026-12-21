'use client';
// S15-B (ADR-014 phases 1–2): what the optional SkinTandem Helper does, what it never does, and how to install it.
import {useExtension,EXTENSION_STORE_URL} from '../extension';
import './extension-page.css';

export default function ExtensionPage(){
 const ext=useExtension();
 return <section className="ext-page">
  <div className="pagehead"><div><h1>SkinTandem Helper</h1><p>Optional Chrome extension. SkinTandem works fully without it.</p></div>
   <span className={'status ext-status'+(ext?' ok':'')} role="status">{ext?`Installed · v${ext}`:'Not installed in this browser'}</span></div>
  <div className="ext-grid">
   <section className="panel ext-card" aria-labelledby="ext-does">
    <h2 id="ext-does">What it does</h2>
    <ol className="ext-steps">
     <li><strong>Selects the agreed items.</strong> When you open an agreed trade on Steam from SkinTandem, its panel picks exactly the items of the accepted offer, on both sides, with one click.</li>
     <li><strong>Labels the offer.</strong> It adds the trade code (for example <span className="mono">ST-1A2B3C4D</span>) to the offer message so both of you can match it.</li>
     <li><strong>Passes back the offer number.</strong> After you press Send on Steam, a button takes you to the trade room with the number filled in. You confirm it with Report offer ID.</li>
     <li><strong>Tells the trade what Steam shows.</strong> When you open your Steam trade offers page, it notes whether SkinTandem offers are waiting, accepted, declined or countered, and passes that on the next time you open SkinTandem. It's shown as “seen by your browser · not verified”. When both of you see the same offer accepted, the trade is marked completed and both are notified; it never changes reputation.</li>
    </ol>
    <p className="small">If an agreed item is not in either inventory, or Steam's page has changed, it selects nothing and tells you. You then add the items by hand, as without the extension.</p>
   </section>
   <section className="panel ext-card" aria-labelledby="ext-never">
    <h2 id="ext-never">What it never does</h2>
    <ul className="ext-never">
     <li>Work on a Steam link that you did not open from SkinTandem. Forged links get a warning instead.</li>
     <li>Send, accept or confirm a trade offer. Steam's buttons and the Steam app's confirmation stay yours.</li>
     <li>Read or send your Steam login, cookies, API key or Steam Guard codes.</li>
     <li>Talk to any server, including SkinTandem's. Its only permission is to keep a short list of seen offers in this browser; the SkinTandem page records them with your own session.</li>
     <li>Run anywhere except Steam's trade offer pages and SkinTandem.</li>
    </ul>
   </section>
  </div>
  <section className="panel ext-card ext-install" aria-labelledby="ext-install">
   <h2 id="ext-install">{ext?'Installed':'Install'}</h2>
   {ext?<p>It's active in this browser. Open an agreed trade and press <strong>Open trade offer on Steam</strong>.</p>
   :EXTENSION_STORE_URL?<p><a className="btn primary" href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer">Add to Chrome</a></p>
   :<><p>It isn't on the Chrome Web Store yet. To install it by hand in Chrome, Edge or Brave:</p>
    <ol className="ext-steps">
     <li>Find the <span className="mono">apps/extension</span> folder in your copy of the SkinTandem repository.</li>
     <li>Open <span className="mono">chrome://extensions</span> and turn on <strong>Developer mode</strong> (top right).</li>
     <li>Press <strong>Load unpacked</strong> and choose that folder.</li>
     <li>Reload this page. It will say “Installed”.</li>
    </ol></>}
  </section>
 </section>;
}
