import type {Metadata} from 'next';
import LegalPage,{legalLocale,type LegalProps} from '../components/LegalPage';
import {languages} from '../sitemap';
import Spanish from './es';
import {DISCORD_URL} from '../site';
// S26-C: what SkinTandem is, for someone who has never seen it, rendered by the server so search engines and link previews read
// it too. Only what the product really does.
export async function generateMetadata(props:LegalProps):Promise<Metadata>{const es=await legalLocale(props)==='es';
 return {title:es?'Cómo funciona':'How it works',description:es?'Cómo cambiar skins de CS2 con otra persona: acuerdas aquí, completáis en Steam. Sin depósitos ni comisiones. Seguridad y preguntas frecuentes.':'How to trade CS2 skins with another player: agree here, complete it on Steam. No deposits, no fees. Safety and common questions.',alternates:{canonical:es?'/how-it-works?lang=es':'/how-it-works',languages:languages('/how-it-works')}}}
export default async function Page(props:LegalProps){
 if(await legalLocale(props)==='es')return <LegalPage title="Cómo funciona SkinTandem" lang="es" path="/how-it-works" dated={false}><Spanish/></LegalPage>;
 return <LegalPage title="How SkinTandem works" lang="en" path="/how-it-works" dated={false}>
 <p className="lead">SkinTandem is where CS2 players agree to swap skins with each other. You negotiate here and exchange on Steam. We never hold your skins or your money, and it is free.</p>
 <p><a className="btn primary" href="/market">See the Market</a></p>
 <h2>A swap, step by step</h2>
 <ol className="steps"><li><strong>Sign in with Steam and add your Trade URL.</strong> You have to be 18 or over. Your inventory has to be public on Steam: that is how your skins get here.</li>
  <li><strong>List your skins, or look for one.</strong> Each listing shows an estimated price, the wear, the pattern and what its owner accepts.</li>
  <li><strong>Make an offer.</strong> Pick your skins and theirs. Counter and chat until both of you accept the same items.</li>
  <li><strong>Exchange on Steam.</strong> Either of you sends the offer on Steam, whoever gets there first. The other one checks the items there and accepts. You have 24 hours.</li></ol>
 <h2 id="safety">Staying safe</h2>
 <ul><li><strong>The only thing that counts is what Steam shows.</strong> Before you accept there, check who it is and every item, one by one.</li>
  <li><strong>We never ask for your Steam password, Steam Guard codes or API key.</strong> Nobody from SkinTandem will write to you on Steam or Discord to “verify” your skins. Whoever does is a scammer.</li>
  <li><strong>Sign in only on steamcommunity.com.</strong> Look at the address before typing anything.</li>
  <li><strong>Never pay or send skins “in advance”.</strong> Both sides go in the same Steam offer, or there is no trade.</li>
  <li><strong>“Steam verified”</strong> only means that the account signed in through Steam. It says nothing about how trustworthy a person is.</li>
  <li><strong>Something wrong?</strong> Report the trader from their profile, or the message from the chat. A person reviews it. You can also block anyone.</li></ul>
 <h2>Common questions</h2>
 <h3>What does it cost?</h3><p>Nothing. There are no fees, deposits, balance or purchases.</p>
 <h3>Can I sell skins for money?</h3><p>No. Here you only trade skins for skins.</p>
 <h3>Where do the prices come from?</h3><p>They are estimates from other markets, to compare both sides. They are not offers to buy, and rare patterns, floats and stickers can be worth more or less. For those, the owner can set a fixed price; the balance of a trade still uses the estimates.</p>
 <h3>What if I agree and the other person does not send it?</h3><p>After 24 hours you can cancel at no cost to you. A person looks at what happened and hears the other trader before deciding. If they confirm it: a warning first, then 2, 7 and 30 days without trading. No penalty is automatic, and every one can be appealed.</p>
 <h3>Can you undo a trade?</h3><p>No. It happens on Steam, so only Steam can. For seven days after a trade, Steam lets each side reverse it.</p>
 <h3>Do I need the Chrome extension?</h3><p>No, it is optional. When you open the offer from the trade, it adds the agreed skins; when you press “Check on Steam”, it looks once at how it is going. You do not need it to know that a trade is done: SkinTandem sees it in both public inventories and marks it by itself. The extension never opens Steam by itself, and never sends or accepts anything for you. Valve has not authorised or reviewed it, and Steam can restrict accounts that use third-party tools: you can do the same by hand without it.</p>
 <h3>Is this from Valve?</h3><p>No. SkinTandem is independent, with no relation to Valve or Steam.</p>
 {DISCORD_URL&&<><h3>Where do I ask something that is not here?</h3><p>On our <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Discord</a>. Nobody from SkinTandem will ask you there for passwords, your API key or your skins.</p></>}
</LegalPage>;
}
