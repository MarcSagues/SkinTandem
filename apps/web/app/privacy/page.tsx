import type {Metadata} from 'next';
import LegalPage,{Operator,legalLocale,type LegalProps} from '../components/LegalPage';
import {languages} from '../sitemap';
import {CLARITY_ID} from '../site';
import Spanish from './es';
export async function generateMetadata(props:LegalProps):Promise<Metadata>{return {title:await legalLocale(props)==='es'?'Privacidad':'Privacy',alternates:{canonical:'/privacy',languages:languages('/privacy')}}}
export default async function Page(props:LegalProps){
 if(await legalLocale(props)==='es')return <LegalPage title="Privacidad" lang="es" path="/privacy"><Spanish/></LegalPage>;
 return <LegalPage title="Privacy" lang="en" path="/privacy">
 <Operator lang="en"/>
 <h2>What we store and why</h2>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Data</th><th>Why</th><th>How long</th></tr></thead><tbody>
  <tr><td>Your public SteamID, confirmed by Steam when you sign in</td><td>To know the account is yours and link your Steam profile</td><td>Until you delete your account</td></tr>
  <tr><td>Your public Steam name and avatar, read from your Steam profile at most once a day when you use the site</td><td>So other traders recognise you</td><td>Until you delete your account</td></tr>
  <tr><td>Your Steam Trade URL. Its private token is stored encrypted</td><td>So the trader you have an agreement with can send you the offer</td><td>Until you remove it or delete your account</td></tr>
  <tr><td>Your public CS2 inventory, read from Steam when you sync it or when someone makes you an offer</td><td>To show, value and match skins</td><td>Until you delete your account; items in past trades stay in the trade history without your name</td></tr>
  <tr><td>If you turn on browser notifications, the address your browser gives us to wake it. Google, Mozilla, Apple or Microsoft deliver an empty signal: they do not see what it is about</td><td>To tell you about offers, messages and deadlines</td><td>Until you turn them off, sign out or delete your account</td></tr>
  <tr><td>If you broke an agreement and delete your account, a coded mark made from your SteamID, and the date</td><td>So that deleting the account does not clear the penalties</td><td>90 days from the penalty</td></tr>
  <tr><td>Listings, requests, offers and chat messages</td><td>To negotiate trades</td><td>Until you delete your account; the other trader keeps the trade history</td></tr>
  <tr><td>How many people visit each day and from which link, without anything that identifies them. On sign-up, which link brought you, and each day you use the site</td><td>To know if the site works for people</td><td>The link until you delete your account; the days, 60 days</td></tr>
  <tr><td>Reports, disputes and moderation decisions</td><td>Safety</td><td>As long as needed to handle the case and prevent abuse</td></tr>
  <tr><td>Technical logs: route, result and duration, without your identity</td><td>To run and secure the service</td><td>Rotated automatically</td></tr>
 </tbody></table></div>
 <p>Your IP address is used in memory to limit abuse and is not written to our application logs. We never see your Steam password, API key or Steam Guard codes. We use no advertising trackers{CLARITY_ID?', and analytics only if you say yes (below)':' and no analytics trackers'}.</p>
 <h2>What other people see</h2>
 <p>Anyone, without signing in, can see the skins you list on the Market: the item, its wear, pattern and stickers, its price and what you accept. They do not see who has them. Someone with the exact details of a skin could still look for its owner on other sites that index public Steam inventories.</p>
 <p>Signed-in traders can see your Steam name and avatar, a link to your Steam profile (you can hide it in Settings), your listings and requests, and the tradable skins in your public inventory once you have synced it. The Traders page also shows the estimated total value of your public inventory; you can leave that page in <strong>Settings › Account</strong>. Your Trade URL is shown only to the trader you have an agreement with, so that they can send you the offer. Chat is visible to the two traders and, if reported, to moderators.</p>
 <h2>Cookies and storage in your browser</h2>
 <p>One essential session cookie (30 days) and, while you sign in, one that protects the sign-in (10 minutes). Your colour theme and language are saved in your browser.{CLARITY_ID?'':' Nothing else, so there is no cookie banner.'}</p>
 {CLARITY_ID&&<p><strong>Microsoft Clarity, only if you say yes.</strong> It records clicks, scrolling and movements on the site so we can see what is confusing. It saves cookies in your browser and Microsoft receives your IP address, your browser and those recordings, which may be processed outside the European Union. The text of your account, chats and trades is hidden before it leaves your browser. The legal basis is your consent: you can withdraw it in <strong>Settings › Account</strong>, or by clearing this site&apos;s data in your browser. More in <a href="https://www.microsoft.com/privacy/privacystatement" rel="noopener noreferrer" target="_blank">Microsoft&apos;s privacy statement</a>.</p>}
 <h2>Services involved</h2>
 <p>Steam confirms your sign-in and serves profiles, inventories and images; loading an image tells Steam&apos;s image network your IP address. Reference prices come from CSFloat and Skinport; they receive item names, never anything about you. If the operator enables phase details, the public inspect codes of your items are sent to the provider that decodes them when you ask for it. The server is run by a hosting provider on the operator&apos;s behalf.</p>
 <h2>The browser extension</h2>
 <p>SkinTandem Helper is optional. While you have an agreed trade pending, and with Chrome open, it reads your own Steam trade offers page every few minutes and sends SkinTandem only the trade code, offer number, state and time of the offers in those trades. It uses its own key, valid only for that, which we store as a hash and delete when you sign out, turn it off or delete your account. It does not read your Steam password, cookies or other offers. You can turn it off on the extension page.</p>
 <p>When a trader says an exchange is done, SkinTandem reads both public Steam inventories again to check that the agreed items have changed hands.</p>
 <h2>Your rights</h2>
 <p>In <strong>Settings › Your data</strong> you can download your data and delete your account at any time. You can also ask us to correct or restrict its use, or object to it, by writing to the contact address, and complain to your data protection authority (in Spain, the <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">AEPD</a>). We process your data to provide the service you ask for and, for security and moderation, on the basis of our legitimate interest in keeping traders safe.</p>
</LegalPage>;
}
