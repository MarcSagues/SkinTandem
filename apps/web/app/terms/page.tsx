import type {Metadata} from 'next';
import LegalPage,{Operator,legalLocale,type LegalProps} from '../components/LegalPage';
import {languages} from '../sitemap';
import Spanish from './es';
export async function generateMetadata(props:LegalProps):Promise<Metadata>{return {title:await legalLocale(props)==='es'?'Condiciones de uso':'Terms of use',alternates:{canonical:'/terms',languages:languages('/terms')}}}
export default async function Page(props:LegalProps){
 if(await legalLocale(props)==='es')return <LegalPage title="Condiciones de uso" lang="es" path="/terms"><Spanish/></LegalPage>;
 return <LegalPage title="Terms of use" lang="en" path="/terms">
 <Operator lang="en"/>
 <h2>What SkinTandem is</h2>
 <p>A place to find other players and agree a swap of CS2 skins. The exchange itself happens on Steam, between the two of you. SkinTandem never holds skins or money, is not a party to your trade, charges no fees and cannot reverse a Steam trade.</p>
 <h2>Who can use it</h2>
 <p>You need your own Steam account that is allowed to trade, and you must follow the <a href="https://store.steampowered.com/subscriber_agreement/" rel="noopener noreferrer" target="_blank">Steam Subscriber Agreement</a>. You must be old enough to accept these terms in your country, or have permission from a parent or guardian.</p>
 <h2>Your responsibility</h2>
 <ul><li>Before you confirm on Steam, check the recipient and every item. Only what Steam shows counts.</li>
  <li>An agreement here reserves the skins on SkinTandem only. It does not lock them on Steam.</li>
  <li>Prices are estimates from other markets, not offers or valuations.</li>
  <li>“Seen by your browser” and other results marked “not verified” are reports by traders, not confirmations by Steam.</li></ul>
 <h2>Not allowed</h2>
 <p>Scams or attempts to move a trade to another recipient, phishing links, impersonation, harassment, spam, false reports, automated scraping, attacks on the service, and trading stolen items or items you do not control.</p>
 <h2>Keeping an agreement</h2>
 <p>Once both accept, either of you can send the offer on Steam. There are 24 hours to do it, and it is up to whoever opened it there to send it or, if nobody did, to whoever made the offer. An agreement can be changed only in the first 15 minutes. Canceling later than that, saying the exchange is done when it is not, asking to close it before those 24 hours are up, or not sending the offer in time when the other trader cancels for that reason, counts as breaking the agreement: the first time in 90 days is a warning, then 2, 7 and 30 days without trading. This is applied automatically. You can appeal, and a person reviews it.</p>
 <h2>Moderation</h2>
 <p>Moderators can remove listings or messages, warn you, or stop you from trading for up to 90 days at a time. You are told the reason and can appeal once; a different moderator reviews the appeal.</p>
 <h2>Availability and liability</h2>
 <p>The service is a beta and is provided as it is. It may stop, change or lose compatibility with Steam. To the extent the law allows, we are not liable for the result of trades between users. Nothing here limits rights that the law gives you as a consumer.</p>
 <h2>Ending</h2>
 <p>You can delete your account at any time in Settings › Your data. If you come back, penalties from the last 90 days still count.</p>
 <p className="muted">CS2, Counter-Strike, Steam and item images belong to Valve Corporation. SkinTandem is not affiliated with or endorsed by Valve.</p>
</LegalPage>;
}
