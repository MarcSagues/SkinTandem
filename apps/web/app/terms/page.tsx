import type {Metadata} from 'next';
import LegalPage,{Mail,Operator,legalLocale,type LegalProps} from '../components/LegalPage';
import {languages} from '../sitemap';
import Spanish from './es';
export async function generateMetadata(props:LegalProps):Promise<Metadata>{return {title:await legalLocale(props)==='es'?'Condiciones de uso':'Terms of use',alternates:{canonical:'/terms',languages:languages('/terms')}}}
export default async function Page(props:LegalProps){
 if(await legalLocale(props)==='es')return <LegalPage title="Condiciones de uso" lang="es" path="/terms"><Spanish/></LegalPage>;
 return <LegalPage title="Terms of use" lang="en" path="/terms">
 <Operator lang="en"/>
 <h2>What SkinTandem is</h2>
 <p>A place to find other players and agree swaps of CS2 skins for other skins. The exchange itself happens on Steam, between the two of you. SkinTandem never holds skins or money, is not a party to your trade, charges nothing and cannot reverse a Steam trade.</p>
 <h2>Who can use it</h2>
 <ul><li>You are <strong>18 or older</strong>, and of legal age in your country if it is higher there. An adult’s permission does not replace this.</li>
  <li>You have your own Steam account that is allowed to trade, and you follow the <a href="https://store.steampowered.com/subscriber_agreement/" rel="noopener noreferrer" target="_blank">Steam Subscriber Agreement</a>.</li>
  <li>You use it as a private individual. For now we do not accept people who trade as part of their business or profession.</li></ul>
 <p>If we have good reason to believe you are a minor, we may stop you from making agreements while we review it. We will never ask for documents in the chat.</p>
 <h2>Before you confirm on Steam</h2>
 <ul><li>Check the recipient and every item. Only what Steam shows counts.</li>
  <li>If something does not match or you suspect a scam, do not send or accept the offer, and tell us.</li>
  <li>An agreement here reserves the skins on SkinTandem only. It does not move or lock them on Steam.</li>
  <li>Steam applies its own trade protection and reversal rules.</li>
  <li>“Seen by your browser” and other results marked “not verified” are reports by traders, not confirmations by Steam.</li></ul>
 <h2>Prices and order of listings</h2>
 <p>Prices are estimates based on the median asking price on Skinport, not on completed sales. They are not offers or valuations: wear, pattern or stickers can change the value. Other currencies use European Central Bank exchange rates.</p>
 <p>“Best deals” shows skins with a known price and the lowest requested margin first. When margins are equal, the higher price goes first. The Traders page is ordered by estimated total inventory value. Nobody pays to appear higher.</p>
 <h2>Canceling an agreement</h2>
 <ul><li>For <strong>15 minutes</strong> after both of you accept, either can change or cancel the agreement without consequences.</li>
  <li>Either of you can send the offer on Steam, and there are <strong>24 hours</strong> from acceptance to do it. It is up to whoever has opened it there or, if nobody has, whoever made the offer. If that time passes and there is no record of the offer, the other trader can cancel without consequences.</li>
  <li>Closing by mutual consent does not count as breaking an agreement. Nor does an offer that ends up declined, expired, invalid or countered on Steam, by itself.</li>
  <li>Canceling for safety, because the items are not the agreed ones or because of a technical failure outside your control does not count either.</li></ul>
 <h2>If an agreement is broken</h2>
 <p>We may review these cases:</p>
 <ul><li>canceling after the 15 minutes;</li>
  <li>not sending in time the offer that was up to you;</li>
  <li>withdrawing an offer already sent on Steam;</li>
  <li>saying the exchange is done when it is not;</li>
  <li>closing the agreement on your own once 48 hours have passed since you asked to close it.</li></ul>
 <p><strong>No penalty is applied automatically.</strong> The system flags the case and a moderator who is not part of the trade looks at the facts. Before they decide, you have at least 24 hours to explain what happened and provide evidence. Time passing, a missing technical signal or not using the extension does not prove that you broke an agreement. If there is not enough evidence, or nobody decides within 30 days, the case is closed without consequences.</p>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Confirmed breaches in 90 days</th><th>Consequence</th></tr></thead><tbody>
  <tr><td>First</td><td>Private warning</td></tr>
  <tr><td>Second</td><td>2 days without trading</td></tr>
  <tr><td>Third</td><td>7 days without trading</td></tr>
  <tr><td>Fourth and later</td><td>30 days without trading for each one</td></tr>
 </tbody></table></div>
 <p>At most one counts per trade. Those that are lifted do not count.</p>
 <h2>Not allowed</h2>
 <p>Scams or moving a trade to another recipient, phishing links, impersonation, harassment, spam, false reports, illegal content, agreeing payments in money, automated scraping, attacks on the service, and trading stolen items or items you do not control.</p>
 <h2>Moderation and appeals</h2>
 <p>Depending on severity, repetition and harm, a moderator can remove listings or messages, warn you, or stop you from trading for up to 90 days per decision. We will tell you what happened, which rule we applied, how long the measure lasts and how to challenge it.</p>
 <p>During a restriction you cannot list, make or accept offers or write in the chat, and your listings and your entry on the Traders page are hidden. You can still decline or withdraw offers, report, appeal, download your data and ask us to delete your account.</p>
 <p>You can appeal each decision once. A different moderator reviews it if there is one; if not, whoever made it looks at it again with what you tell us and explains the outcome. Nobody decides on their own trade: if there is no other moderator, there is no penalty. If new evidence appears later, write to us. You can always go to court or use any other remedy the law gives you.</p>
 <h2>Reporting content</h2>
 <p>If you have an account, use the report button. If you do not, or you believe something is illegal, write to <Mail/> and include:</p>
 <ul><li>the exact link or identifier of the content;</li>
  <li>why you believe it is illegal;</li>
  <li>your name and email, so that we can answer you;</li>
  <li>a sentence confirming in good faith that what you say is accurate and complete.</li></ul>
 <p>We will confirm that we received it and tell you what we decided and how to challenge it. You do not need to identify yourself to report child sexual abuse. Do not attach illegal images, passwords or Trade URLs.</p>
 <p>Authorities can write to the same address, in Spanish or English.</p>
 <h2>The browser extension</h2>
 <p>SkinTandem Helper is optional: everything works without it. It adds the agreed items when you press the button, and it never sends, accepts or confirms offers. It does not check Steam in the background unless you turn that on.</p>
 <p><strong>Valve has not authorised this extension.</strong> The Steam Subscriber Agreement forbids using programs that automate actions on Steam, and Valve could restrict your account if it considers that the extension breaks it. If you do not want to take that risk, make the trade by hand.</p>
 <h2>Availability and liability</h2>
 <p>The service is a beta. It may stop, change or lose compatibility with Steam. To the extent the law allows, we are not liable for what other users do or for the result of their trades. We are liable for our own obligations, and nothing here limits the rights that the law gives you.</p>
 <h2>Changes and ending</h2>
 <p>We will tell you on the site about important changes before they apply. They will not affect agreements you have already accepted.</p>
 <p>You can delete your account in <strong>Settings › Your data</strong>. If a restriction or an open trade prevents it, write to us. If you come back, confirmed breaches from the last 90 days still count.</p>
 <h2>Governing law</h2>
 <p>Spanish law applies. If you live in another country and the law treats you as a consumer, you keep the mandatory protection of your country and can bring a claim before its courts.</p>
 <p className="muted">CS2, Counter-Strike, Steam and item images belong to Valve Corporation. SkinTandem is not affiliated with or endorsed by Valve.</p>
</LegalPage>;
}
