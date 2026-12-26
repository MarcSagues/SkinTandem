import {tr,intl} from './i18n';
export type PricingStatus={/** S26-R: some prices are medians of real sales. */sales?:boolean;failureStage?:'ecb'|'csfloat'|null;httpStatus?:number|null;keyMissing?:boolean|null;retryAt?:string|null;provider?:'skinport'|'csfloat';result:'ACCESS_DENIED'|'OK'|'UNAVAILABLE'|'RATE_LIMITED'|null;lastSuccessAt:string|null;fresh:boolean;refreshing:boolean;quoteCount:number|null;quota?:{limit:number;remaining:number;resetAt:string}|null;fallback?:{provider:'skinport';lastSuccessAt:string|null;quoteCount:number|null;fresh:boolean}|null};

/**
 * S10-B: what a player reads about price estimates. `text` says what is happening, `action` what they can do
 * (never "send us a key": players are never asked for Steam or API keys), and `operator` carries the technical
 * detail (stage, HTTP code, server key) for whoever runs the price worker.
 */
export type PriceNotice={tone:'ok'|'info'|'warn';text:string;action:string|null;operator:string|null};
type Fmt=(iso:string)=>string;
const PREMIUMS=tr('Estimates exclude sticker and charm premiums.');
const KEEP_TRADING=tr('Listing and trading still work without estimates.');

function operatorDetail(feed:PricingStatus):string|null{
 const code=feed.httpStatus?tr(' · HTTP ')+feed.httpStatus:'';
 if(feed.result==='ACCESS_DENIED'){
  if(feed.failureStage==='ecb')return tr('ECB exchange rate')+code+tr(' · check server connectivity to the ECB. CSFloat credentials are not involved.');
  if(feed.failureStage==='csfloat')return tr('CSFloat listings')+code+(feed.keyMissing?tr(' · no API key configured on the server (see docs/staging.md)'):tr(' · check the server API key permissions'));
  return tr('Access denied')+code+tr(' · the next check will identify the provider');
 }
 if(feed.result==='RATE_LIMITED'||feed.result==='UNAVAILABLE'){
  const source=feed.failureStage==='ecb'?tr('ECB exchange rate'):feed.failureStage==='csfloat'?tr('CSFloat listings'):tr('Price service');
  return source+code;
 }
 return null;
}

/** ADR-012: state of the Skinport fallback catalog, for whoever runs the price worker. */
export function fallbackText(feed:PricingStatus|null|undefined,when:Fmt=iso=>iso):string|null{
 const f=feed?.fallback;
 if(!f)return null;
 if(!f.lastSuccessAt)return tr('Skinport fallback: not loaded yet');
 return tr('Skinport fallback: {0} items · updated {1}',(f.quoteCount??0).toLocaleString(intl),when(f.lastSuccessAt))+(f.fresh?'':tr(' · out of date, not used'));
}

/** S08-C: CSFloat quota from its response headers, for whoever runs the price worker. */
export function quotaText(feed:PricingStatus|null|undefined,when:Fmt=iso=>iso):string|null{
 const q=feed?.quota;
 if(!q||!(q.limit>0)||!(q.remaining>=0))return null;
 return tr('CSFloat quota: {0} of {1} left',q.remaining.toLocaleString(intl),q.limit.toLocaleString(intl))+(q.resetAt?tr(' · resets ')+when(q.resetAt):'');
}

export function priceNotice(feed:PricingStatus|null|undefined,when:Fmt=iso=>iso):PriceNotice{
 if(!feed)return {tone:'info',text:tr('Price estimates are not available yet.'),action:KEEP_TRADING+tr(' Items show “No price yet” until estimates arrive.'),operator:tr('No price catalog reported. Check that the pricing worker is enabled.')};
 if(feed.refreshing)return {tone:'info',text:tr('Updating price estimates…'),action:null,operator:null};
 const next=feed.retryAt?tr(' Next automatic check from ')+when(feed.retryAt)+'.':tr(' The next check is automatic.');
 const operator=operatorDetail(feed);
 if(feed.result==='ACCESS_DENIED')return {tone:'warn',text:tr('Price estimates are paused: the price service refused access.'),action:tr('Nothing to do on your side. ')+KEEP_TRADING+next,operator};
 if(feed.result==='RATE_LIMITED')return {tone:'info',text:tr('Price estimates are briefly limited by the provider.'),action:tr('No action needed.')+next,operator:[operator,quotaText(feed,when)].filter(Boolean).join(' · ')||null};
 if(feed.result==='UNAVAILABLE')return {tone:'warn',text:tr('The price service is unavailable right now.'),action:KEEP_TRADING+next,operator};
 if(!feed.quoteCount)return {tone:'info',text:tr('No current price quotes.'),action:tr('Estimates appear after the next price update. ')+KEEP_TRADING,operator:null};
 if(!feed.fresh)return {tone:'warn',text:tr('Price estimates are out of date.'),action:tr('They refresh automatically; check again later.'),operator:null};
 return {tone:'ok',text:(feed.provider==='csfloat'?tr('CSFloat · median of the 3 lowest buy-now prices · refreshed at least daily, every 13 min for listed items')+(feed.fallback?.fresh?tr(feed.sales?' · Skinport sales when CSFloat has too few listings':' · Skinport listing median when CSFloat has too few listings'):''):tr(feed.sales?'Skinport · median of recent sales':'Skinport · listing medians'))+tr(' · EUR. ')+PREMIUMS,action:null,operator:[quotaText(feed,when),fallbackText(feed,when)].filter(Boolean).join(' · ')||null};
}

/** Back-compatible one-line summary (player text + operator detail). */
export function feedMessage(feed:PricingStatus){const n=priceNotice(feed);return [n.text,n.operator].filter(Boolean).join(' · ')}

/** Same rule as PriceTag: a Doppler without a known phase is never priced from another phase. */
export const needsPhase=(item:{title:string;phase?:string|null})=>!item.phase&&/\| (Gamma )?Doppler$/i.test(item.title);
type CoverageItem={title:string;phase?:string|null;price_known?:boolean;price_minor:number;price_state?:string|null;quote_listings?:number|null};
const priced=(i:CoverageItem)=>i.price_known!==false&&i.price_minor>0;

export type Coverage={total:number;priced:number;phaseUnknown:number;noQuote:number;subtotal:number;thin?:number;failed?:number;pending?:number};
/** Subtotal of priced items only: an unknown price is never counted as zero value or estimated. */
export function priceCoverage(items:readonly CoverageItem[]):Coverage{
 const ok=items.filter(priced),missing=items.filter(i=>!priced(i)),phase=missing.filter(needsPhase).length;
 const base={total:items.length,priced:ok.length,phaseUnknown:phase,noQuote:missing.length-phase,subtotal:ok.reduce((s,i)=>s+i.price_minor,0)};
 // S08-C: the API says why each price is missing. Older responses have no price_state: keep the plain count.
 const rest=missing.filter(i=>!needsPhase(i));
 if(!rest.some(i=>i.price_state))return base;
 const count=(state:string)=>rest.filter(i=>i.price_state===state).length;
 return {...base,thin:count(tr('thin')),failed:count(tr('error')),pending:rest.length-count(tr('thin'))-count(tr('error'))};
}

/** Explains a partial estimate and what the player can do. Null when every item (or none) has an estimate. */
export function coverageNotice(c:Coverage,phaseLookupAvailable:boolean):PriceNotice|null{
 if(!c.total||c.priced===c.total)return null;
 const parts=[tr('{0} of {1} items have an estimate; totals include only those.',c.priced,c.total)];
 const actions:string[]=[];
 if(c.phaseUnknown){
  parts.push(tr('{0} Doppler {1} phase to be priced.',c.phaseUnknown,c.phaseUnknown===1?tr('item needs its'):tr('items need their')));
  actions.push(phaseLookupAvailable?tr('Use “Sync with Steam + phase lookup” if you agree to the optional lookup.'):tr('Steam does not supply the phase, so they stay unpriced; they can still be listed and traded.'));
 }
 if(c.thin===undefined){if(c.noQuote)parts.push(tr('{0} {1} no current quote yet.',c.noQuote,c.noQuote===1?tr('has'):tr('have')))}
 else{
  if(c.thin)parts.push(tr('{0} {1} fewer than 3 buy-now listings on CSFloat and no Skinport price, too few for a fair estimate.',c.thin,c.thin===1?tr('has'):tr('have')));
  if(c.failed)parts.push(tr('{0} could not be quoted and will be retried within 30 minutes.',c.failed));
  if(c.pending)parts.push(tr('{0} {1} waiting for a quote; every tradable item is quoted at least once a day.',c.pending,c.pending===1?tr('is'):tr('are')));
 }
 return {tone:'info',text:parts.join(' '),action:actions.join(' ')||null,operator:null};
}

/** S08-C: why one item has no estimate (tooltip). Null when it has one or the reason is unknown. */
export function missingPriceReason(item:CoverageItem):string|null{
 if(priced(item))return null;
 if(needsPhase(item)||item.price_state==='phase')return tr('No estimate: the Doppler phase is unknown.');
 if(item.price_state==='thin')return tr('No estimate: only {0} buy-now {1} on CSFloat (3 needed) and no Skinport price.',item.quote_listings??0,item.quote_listings===1?'listing':'listings');
 if(item.price_state==='error')return tr('No estimate: the last quote failed; retried within 30 minutes.');
 if(item.price_state==='pending')return tr('No estimate yet: waiting for its quote (at least once a day).');
 return null;
}
