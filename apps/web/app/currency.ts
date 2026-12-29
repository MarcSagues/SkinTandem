// S25-B (Marc, like CSFloat): prices in the currency each person chooses. Everything is stored, sent and compared in euro cents;
// only what is shown and typed is converted, with the European Central Bank's daily rate. Like the language, it is fixed while
// the page is open: changing it reloads.
import {moneyLocale} from './i18n';

const KEY='skintandem.currency',STALE_MS=12*3_600_000,MAX_AGE_MS=10*86_400_000;
/** The ones CS2 traders use most go first; the rest, by code. */
const FIRST=['EUR','USD','GBP','CNY','BRL','PLN','TRY','SEK','DKK','NOK','CHF','CAD','AUD'];
export type Saved={code:string;rate:number;date:string;at:number};
/** What was saved, or null for euros. A rate that is too old is not used: a wrong price is worse than one in euros. */
export function readSaved(raw:string|null,now:number):Saved|null{
 try{const s=JSON.parse(raw??'null') as Saved|null;
  return s&&/^[A-Z]{3}$/.test(s.code)&&s.code!=='EUR'&&Number.isFinite(s.rate)&&s.rate>0&&typeof s.date==='string'&&now-s.at<MAX_AGE_MS&&now>=s.at-60_000?s:null}catch{return null}
}
const stored=()=>{try{return typeof window==='undefined'?null:window.localStorage.getItem(KEY)}catch{return null}};
const raw=stored(),saved=readSaved(raw,Date.now());
export const currency=saved?.code??'EUR',rate=saved?.rate??1,rateDate=saved?.date??null;

/** S25-C: the short sign (¥, ₺, zł, kr), since the person chose the currency. Other dollars keep their letters: $ is only the US one. */
const short=(code:string)=>new Intl.NumberFormat('en',{style:'currency',currency:code,currencyDisplay:'narrowSymbol'}).formatToParts(0).find(p=>p.type==='currency')?.value;
/** The sign prices carry: $, A$, zł. */
export const symbolOf=(code:string)=>new Intl.NumberFormat(moneyLocale,{style:'currency',currency:code,...display(code)}).formatToParts(0).find(p=>p.type==='currency')?.value??code;
const display=(code:string):Intl.NumberFormatOptions=>code==='USD'||short(code)!=='$'?{currencyDisplay:'narrowSymbol'}:{};
export function formatter(code:string,by:number,options:Intl.NumberFormatOptions={}){
 const f=new Intl.NumberFormat(moneyLocale,{style:'currency',currency:code,...display(code),...options});
 return (euroCents:number)=>f.format(euroCents/100*by);
}
/** Euro cents → text in the chosen currency. */
export const money=formatter(currency,rate);
/** The same without decimals, for tiny labels. */
export const moneyRound=formatter(currency,rate,{maximumFractionDigits:0,minimumFractionDigits:0});
export const currencySymbol=symbolOf(currency);
/** What a person typed in their currency → euro cents. Empty → null; not an amount → undefined. */
export function toEuroCents(text:string,by=rate):number|null|undefined{
 // "1.200,50" and "1,200.50": with thousands, the last separator followed by one or two digits is the decimal one.
 const raw=text.trim().replace(/\s/g,''),grouped=/^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*(?:[.,]\d{1,2})?$/.test(raw);
 const t=grouped?raw.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'):raw.replace(',','.');
 if(!t)return null;
 return /^\d{1,10}(\.\d{1,2})?$/.test(t)?Math.round(Number(t)/by*100):undefined;
}
/** Euro cents → the number to put in a field. */
export const fromEuroCents=(cents:number,by=rate)=>(cents/100*by).toFixed(2);

export const currencyOrder=(codes:readonly string[])=>[...new Set(['EUR',...codes])].sort((a,b)=>{const i=FIRST.indexOf(a),j=FIRST.indexOf(b);return (i<0?99:i)-(j<0?99:j)||a.localeCompare(b)});
export type RateTable={date:string|null;rates:Record<string,number>};
/** Saves the choice; the caller reloads. False when there is no rate for it. */
export function saveCurrency(code:string,table:RateTable):boolean{
 try{
  if(code==='EUR'){window.localStorage.removeItem(KEY);return true}
  const r=table.rates[code];if(!r||!table.date)return false;
  window.localStorage.setItem(KEY,JSON.stringify({code,rate:r,date:table.date,at:Date.now()} satisfies Saved));return true;
 }catch{return false}
}
/** Keeps the saved rate up to date for the next page load; prices do not change while someone reads them. After a long absence
 * the page opened in euros because the rate was too old: with a new one it reloads once in the chosen currency. */
export async function refreshRate(read:()=>Promise<RateTable>){
 if(saved&&Date.now()-saved.at<STALE_MS)return;
 let code=saved?.code;
 if(!code){try{const c=(JSON.parse(raw??'null') as {code?:unknown}|null)?.code;if(typeof c==='string'&&/^[A-Z]{3}$/.test(c)&&c!=='EUR')code=c}catch{return}}
 if(!code)return;
 try{if(saveCurrency(code,await read())&&!saved)window.location.reload()}catch{/* the next visit tries again */}
}
