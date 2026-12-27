import type {Metadata} from 'next';
import LegalPage,{Mail,Operator,legalLocale,type LegalProps} from '../components/LegalPage';
import {languages} from '../sitemap';
import {CLARITY_ID,PRIVACY_DATE} from '../site';
import Spanish from './es';
export async function generateMetadata(props:LegalProps):Promise<Metadata>{return {title:await legalLocale(props)==='es'?'Privacidad':'Privacy',alternates:{canonical:'/privacy',languages:languages('/privacy')}}}
export default async function Page(props:LegalProps){
 if(await legalLocale(props)==='es')return <LegalPage title="Privacidad" lang="es" path="/privacy" date={PRIVACY_DATE}><Spanish/></LegalPage>;
 return <LegalPage title="Privacy" lang="en" path="/privacy" date={PRIVACY_DATE}>
 <Operator lang="en" controller/>
 <p>We do not sell your data or use it for advertising. We never see your Steam password, API key or Steam Guard codes.</p>
 <h2>What data we use and why</h2>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Data</th><th>Why</th><th>Legal basis</th><th>How long</th></tr></thead><tbody>
  <tr><td>Your public SteamID, Steam name and avatar</td><td>To open your account and let other traders recognise you</td><td>Contract</td><td>Until you delete your account</td></tr>
  <tr><td>Date and version of the terms you accepted, and your confirmation that you are 18</td><td>To show that you accepted them</td><td>Legitimate interest</td><td>Until you delete your account</td></tr>
  <tr><td>Trade URL. Its private token is stored encrypted</td><td>So that a trader who has an agreement with you can send you the offer</td><td>Contract</td><td>Until you remove it or delete your account</td></tr>
  <tr><td>Public CS2 inventory</td><td>To show, value and check skins</td><td>Contract</td><td>Until you delete your account. Items in past trades stay in the history without your name</td></tr>
  <tr><td>Listings, requests, offers and chat</td><td>To negotiate trades</td><td>Contract</td><td>Until you delete your account. The other trader keeps the history without your name or the text of your messages</td></tr>
  <tr><td>The skins you save. Only you see them</td><td>To show you the list and tell you if they get cheaper or go away</td><td>Contract</td><td>Until you remove them, their listing is deleted or you delete your account</td></tr>
  <tr><td>Your entry on the Traders page, with the skins you have listed and their estimated value. It shows while you have skins listed; you can turn it off in Settings</td><td>So that other traders can find you</td><td>Legitimate interest</td><td>While you have skins listed, or until you turn it off</td></tr>
  <tr><td>If you ask to be a confirmed trader: the request, the answer and its date. A moderator looks by hand at your public reputation as a trader with your SteamID, for example on your Steam profile or csgo-rep.com, and decides. We do not copy what they see</td><td>Showing the badge on your profile, your listings and in Traders</td><td>Consent</td><td>Until you remove it or delete your account. A no, two weeks</td></tr>
  <tr><td>Notifications inside the site</td><td>To tell you about offers, messages, deadlines and the skins you look for or save</td><td>Contract</td><td>90 days if you have read them, 365 at most</td></tr>
  <tr><td>The address your browser or your iPhone gives to receive notifications</td><td>To notify you with the site or the app closed</td><td>Consent</td><td>Until you turn them off, sign out or delete your account</td></tr>
  <tr><td>The extension’s key, stored as a hash, and the state of the offers in your agreements</td><td>To know how a trade is going</td><td>Contract</td><td>The key, 180 days or until you disconnect it. The states, until you delete your account</td></tr>
  <tr><td>Reports, disputes, evidence, penalties and appeals</td><td>To prevent abuse and resolve conflicts</td><td>Legitimate interest. Legal obligation when the law requires us to act</td><td>90 days from when the case is closed or the penalty ends. Longer if there is an open claim</td></tr>
  <tr><td>If you delete your account with confirmed breaches: a fingerprint made with your SteamID and a secret key, a reference and the date</td><td>So that deleting the account does not clear the breaches</td><td>Legitimate interest</td><td>90 days from the decision</td></tr>
  <tr><td>The link that brought you when you signed up, and the days you use the site</td><td>To know if the site works for people</td><td>Legitimate interest</td><td>The link, until you delete your account. The days, 60 days</td></tr>
  <tr><td>Technical logs and browser errors, without your identity</td><td>To run and protect the service</td><td>Legitimate interest</td><td>Overwritten when they reach a maximum size</td></tr>
  <tr><td>Emails you write to us</td><td>To answer you</td><td>Legitimate interest</td><td>Until your question, and any claim that may come from it, is resolved</td></tr>
 </tbody></table></div>
 <p>Where the basis is legitimate interest, that interest is protecting traders, preventing abuse, and running and improving the site. You can object.</p>
 <p>Without your SteamID we cannot open an account for you. Without a Trade URL and a public inventory you cannot trade. Backups are deleted after 14 days.</p>
 <h2>Where the data comes from</h2>
 <p>Steam gives us your SteamID, name, avatar and public inventory. Other traders may provide messages, reports and information about an agreement.</p>
 <p>We read your public Steam inventory in these cases:</p>
 <ul><li>when you sync it;</li>
  <li>when there is an offer with your skins;</li>
  <li>while you have an agreed trade, to see whether it is done: up to every 5 minutes for the first two hours, every 15 the first day and every 3 hours after that, for 15 days at most;</li>
  <li>when one of you says that the exchange is done, or when an agreement ends;</li>
  <li>while you have skins listed, about once a day;</li>
  <li>if you turn on automatic listing, about every 6 hours.</li></ul>
 <h2>What other people see</h2>
 <ul><li><strong>Anyone, without an account:</strong> the skins you list, with their wear, pattern, stickers, price and what you accept. They do not see whose they are. Even so, with the exact details of a skin someone could look for its owner on sites that index public inventories.</li>
  <li><strong>Registered users:</strong> your Steam name and avatar, your listings and requests, and the tradable skins you have synced. Also a link to your Steam profile, which you can hide in Settings.</li>
  <li><strong>Signed-in users, while you have skins listed:</strong> your entry on the Traders page, with those skins and their estimated value. The rest of your inventory is not counted. You can remove it at any time in Settings and keep trading as before.</li>
  <li><strong>A trader who has an agreement with you:</strong> your Trade URL, so that they can send you the offer.</li>
  <li><strong>Moderators:</strong> the message that is reported and, in a dispute or when reviewing a broken agreement, the details and chat of that trade, up to 200 messages. They are people authorised by the controller and bound to secrecy.</li></ul>
 <p>Do not send documents, passwords or keys, or sensitive data in the chat.</p>
 <h2>Cookies and data in your browser</h2>
 <ul><li>One cookie protects the Steam sign-in. It lasts 10 minutes.</li>
  <li>Another keeps you signed in. It lasts until you close the browser, 7 days at most, or 180 days if you tick “Remember me on this device”, which starts ticked in the iPhone app. It is deleted when you sign out.</li>
  <li>Your browser remembers your language, colours, currency, how you last looked at a skin, the settings of the 3D viewer and which help messages you have already seen. During the visit, it also remembers the page to return to and which inventory view you had open.</li></ul>
 <p>You can delete all of this from your browser. We do not use advertising cookies{CLARITY_ID?', and analytics ones only if you say yes':' or analytics cookies'}.</p>
 {CLARITY_ID&&<p><strong>Microsoft Clarity, only if you say yes.</strong> It records clicks, scrolling and movements on the site so we can see what is confusing. It saves cookies in your browser and Microsoft receives your IP address, your browser and those recordings, which may be processed outside the European Union. The text of your account, chats and trades is hidden before it leaves your browser. The legal basis is your consent: you can withdraw it in <strong>Settings › Account</strong>, or by clearing this site&apos;s data in your browser. More in <a href="https://www.microsoft.com/privacy/privacystatement" rel="noopener noreferrer" target="_blank">Microsoft&apos;s privacy statement</a>.</p>}
 <h2>How we count visits</h2>
 <p>To avoid counting the same person twice, the server calculates a fingerprint from your IP address and your browser. That fingerprint lives only in the server’s memory, uses a key that changes every day and is not stored. What we store is how many visits arrive each day from each link.</p>
 <p>Your IP address is also used in memory to limit abuse. It is not written to our application logs.</p>
 <h2>Who is involved</h2>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Who</th><th>What they do</th><th>What they receive</th></tr></thead><tbody>
  <tr><td>Valve (Steam)</td><td>Confirms your sign-in and serves profiles, inventories and images</td><td>Your SteamID in our requests, and your IP address when your browser loads an image</td></tr>
  <tr><td>Hetzner, in Germany</td><td>Hosts the server and the database on our behalf</td><td>The data in the first table</td></tr>
  <tr><td>Cloudflare</td><td>Manages the domain and forwards contact emails on our behalf</td><td>The emails you write to us. Site traffic does not pass through its proxy</td></tr>
  <tr><td>The provider of our mailbox</td><td>Stores contact emails</td><td>The emails you write to us</td></tr>
  <tr><td>Google, Mozilla, Apple or Microsoft, depending on your browser</td><td>Deliver notifications if you turn them on</td><td>An empty signal: they do not see what it is about</td></tr>
  <tr><td>Apple, if you turn on notifications in the iPhone app</td><td>Delivers the notifications to your iPhone</td><td>The kind of notification, for example “new offer” or “someone listed a skin you are looking for”, and the internal number of the trade. Never names, skins, prices or what a message says</td></tr>
  <tr><td>SkinHub, when you inspect a weapon, knife or gloves in 3D</td><td>Shows the skin in 3D inside our page</td><td>Your IP address and browser, and that you come from SkinTandem. Also the details of the skin: if you are signed in, its inspect code, which includes the item’s number on Steam; if not, a copy without that number. Never your account. They process it under their own policies</td></tr>
  <tr><td>Skinport and the European Central Bank</td><td>Give us reference prices and exchange rates</td><td>Nothing about you</td></tr>
 </tbody></table></div>
 <p>We may also hand over data to an authority when the law requires it.</p>
 <h3>Data outside Europe</h3>
 <p>Valve and the notification services may process data in the United States as controllers in their own right, under their own policies. Cloudflare may do so on our behalf, under the <a href="https://www.cloudflare.com/cloudflare-customer-dpa/" rel="noopener noreferrer" target="_blank">EU-US Data Privacy Framework or standard contractual clauses</a>. Write to us if you want more information about these safeguards.</p>
 <h2>The browser extension</h2>
 <p>SkinTandem Helper is optional. It does three things:</p>
 <ul><li><strong>Adds the agreed items</strong> to the Steam trade window when you press “Open trade offer on Steam”.</li>
  <li><strong>Looks at the state of your offers</strong> when you press “Check on Steam” or open your Steam trade offers page. The page is examined in your browser, with your Steam session, to find the offers in your agreements.</li>
  <li><strong>Sends SkinTandem</strong> the trade code, offer number, state and time of those offers. The rest are neither stored nor sent.</li></ul>
 <p>It does not read your password or cookies, and it does not check Steam in the background. With Chrome open, it does ask SkinTandem whether a trade is done, so that it can tell you. It keeps in your browser its own key and the numbers of the offers sent with it. They are deleted when you uninstall it.</p>
 <h2>Decisions and minors</h2>
 <p>The system may flag a case, but a person always decides on penalties.</p>
 <p>SkinTandem is only for people aged 18 or over. If we know that an account belongs to a minor, we close it and delete its data.</p>
 <h2>Your rights</h2>
 <p>In <strong>Settings › Your data</strong> you can download your data and delete your account. By writing to <Mail/> you can ask for access, correction, erasure, restriction or portability, and object to a use. We answer within one month at most, unless the law allows an extension.</p>
 <p>You can withdraw a consent at any time. That does not change what was done before.</p>
 <p>If a restriction, an open trade or your role as a moderator prevents you from deleting your account, write to us and we will consider your request even if the case is still open. You can also challenge a breach fingerprint after deleting your account.</p>
 <p>If you think we are not doing this right, you can complain to your data protection authority. In Spain it is the <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">AEPD</a>.</p>
 <h2>Changes</h2>
 <p>If we change something important, we will tell you on the site before it applies.</p>
</LegalPage>;
}
