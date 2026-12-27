// S06-H (Marc, 2026-12-21): the interface in English and Spanish. The English text is the key, so the code stays readable
// and a missing translation shows English instead of nothing. The language is fixed while the page is open: changing it
// reloads, so texts built when a module loads are right too. The server always renders English (only the start screen).
import {ES} from './es';
export type Locale='en'|'es';
export const LOCALES:{id:Locale;label:string}[]=[{id:'en',label:'English'},{id:'es',label:'Español'}];
const KEY='skintandem.language';
/** The saved choice, or Spanish for browsers set to a language of Spain, or English. */
export function pickLocale(saved:string|null|undefined,browser:readonly string[]=[]):Locale{
 if(saved==='en'||saved==='es')return saved;
 return /^(es|ca|gl|eu)\b/i.test(browser[0]??'')?'es':'en';
}
function detect():Locale{
 if(typeof window==='undefined'||typeof document==='undefined')return 'en';
 let saved:string|null=null;try{saved=window.localStorage.getItem(KEY)}catch{/* private mode */}
 return pickLocale(saved,window.navigator?.languages??[]);
}
export const locale:Locale=detect();
export function setLocale(next:Locale){try{window.localStorage.setItem(KEY,next)}catch{/* applies to this visit only when storage is off */}window.location.reload()}
/** For dates and numbers. */
export const intl=locale==='es'?'es-ES':'en-GB';
export const moneyLocale=locale==='es'?'es-ES':'en-GB';
const fill=(text:string,values:readonly unknown[])=>text.replace(/\{(\d)\}/g,(_,i:string)=>String(values[Number(i)]??''));
export function translate(to:Locale,text:string,...values:unknown[]):string{
 if(to==='en')return fill(text,values);
 // Joined sentences carry their spaces ("… Try again."): the dictionary holds the text alone.
 const core=text.trim(),at=text.indexOf(core);
 return fill(text.slice(0,at)+(ES[core]??core)+text.slice(at+core.length),values);
}
/** Text for the interface: tr('Offers below {0} show a warning', money). Never pass text written by a user. */
export const tr=(text:string,...values:unknown[])=>translate(locale,text,...values);
/** Messages that arrive ready-made in English from the API (errors, notifications), some with names inside. */
const PATTERNS:[RegExp,string][]=[
 [/^(.+) sent you an offer$/,'{0} sent you an offer'],
 [/^(.+) accepted\. Your turn: send the offer on Steam\.$/,'{0} accepted. Your turn: send the offer on Steam.'],
 [/^(.+) accepted\. Either of you can now send the offer on Steam\.$/,'{0} accepted. Either of you can now send the offer on Steam.'],
 [/^(.+) is sending the offer on Steam\. You only have to accept it there\.$/,'{0} is sending the offer on Steam. You only have to accept it there.'],
 [/^(.+) accepted\. Now they send you the offer on Steam\.$/,'{0} accepted. Now they send you the offer on Steam.'],
 [/^(.+) changed the offer\. Review it\.$/,'{0} changed the offer. Review it.'],
 [/^(.+) declined the offer$/,'{0} declined the offer'],
 [/^(.+) withdrew the offer$/,'{0} withdrew the offer'],
 [/^(.+) says the offer is on Steam\. Check it there before accepting\.$/,'{0} says the offer is on Steam. Check it there before accepting.'],
 [/^(.+) added the Steam offer number$/,'{0} added the Steam offer number'],
 [/^(.+) says the exchange is done\. Confirm it when you have your skins\.$/,'{0} says the exchange is done. Confirm it when you have your skins.'],
 [/^(.+) canceled the agreement\. Your skins are free again\.$/,'{0} canceled the agreement. Your skins are free again.'],
 [/^(.+) canceled the agreement because the offer was never sent on Steam\.$/,'{0} canceled the agreement because the offer was never sent on Steam.'],
 [/^Less than (\d+) hours left to send the offer on Steam to (.+)\.$/,'Less than {0} hours left to send the offer on Steam to {1}.'],
 [/^The time to send the offer to (.+) has passed\. Send it now or they can cancel\.$/,'The time to send the offer to {0} has passed. Send it now or they can cancel.'],
 [/^(.+) has not sent the offer in time\. You can keep waiting or cancel without penalty\.$/,'{0} has not sent the offer in time. You can keep waiting or cancel without penalty.'],
 [/^(\d+) new skins were listed on the Market for you\.$/,'{0} new skins were listed on the Market for you.'],
 [/^Someone listed (.+), which you are looking for\.$/,'Someone listed {0}, which you are looking for.'],
 [/^(\d+) new listings match what you are looking for\.$/,'{0} new listings match what you are looking for.'],
 [/^A skin you saved is cheaper now: (.+)$/,'A skin you saved is cheaper now: {0}'],
 [/^A skin you saved is no longer available: (.+)$/,'A skin you saved is no longer available: {0}'],
 [/^You can save up to (\d+) skins\. Remove one first\.$/,'You can save up to {0} skins. Remove one first.'],
 [/^New message from (.+)$/,'New message from {0}'],
 [/^A moderator issued you a warning: ([\s\S]*) You can appeal from your account notice\.$/,'A moderator issued you a warning: {0} You can appeal from your account notice.'],
 [/^A moderator removed your listing for ([\s\S]*?): ([\s\S]*) You can appeal\.$/,'A moderator removed your listing for {0}: {1} You can appeal.'],
 [/^Your account cannot trade until (.+?): ([\s\S]*) You can still decline or withdraw offers, and appeal\.$/,'Your account cannot trade until {0}: {1} You can still decline or withdraw offers, and appeal.'],
 [/^Your account is restricted until (.+?)\. You can still decline or withdraw offers and appeal\.$/,'Your account is restricted until {0}. You can still decline or withdraw offers and appeal.'],
 [/^A moderator closed a dispute on your trade: ([\s\S]*)$/,'A moderator closed a dispute on your trade: {0}'],
 [/^(.+) opened a dispute on your trade\. A moderator will review it\. The trade status does not change\.$/,'{0} opened a dispute on your trade. A moderator will review it. The trade status does not change.'],
 [/^A moderator lifted a sanction on your account: ([\s\S]*)$/,'A moderator lifted a sanction on your account: {0}'],
 [/^Your appeal was accepted and the sanction was lifted: ([\s\S]*)$/,'Your appeal was accepted and the sanction was lifted: {0}'],
 [/^Your appeal was reviewed and the sanction stays: ([\s\S]*)$/,'Your appeal was reviewed and the sanction stays: {0}'],
 [/^Too many requests\. Try again in (\d+) s\.$/,'Too many requests. Try again in {0} s.'],
 [/^You already have (\d+) active requests\. Pause or edit one first\.$/,'You already have {0} active requests. Pause or edit one first.'],
 [/^(.+) only exists in ([A-Z, ]+)$/,'{0} only exists in {1}'],
 [/^(.+) has no condition$/,'{0} has no condition'],
 [/^You can sync your inventory again in (\d+) seconds\.$/,'You can sync your inventory again in {0} seconds.'],
];
export function trServer(text:string,to:Locale=locale):string{
 if(to==='en'||!text)return text;
 if(ES[text])return ES[text]!;
 for(const [re,key] of PATTERNS){const m=re.exec(text);if(m)return translate(to,key,...m.slice(1))}
 return text;
}
