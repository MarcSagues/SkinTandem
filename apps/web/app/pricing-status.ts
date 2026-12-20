export type PricingStatus={failureStage?:'ecb'|'csfloat'|null;httpStatus?:number|null;keyMissing?:boolean|null;retryAt?:string|null;provider?:'skinport'|'csfloat';result:'ACCESS_DENIED'|'OK'|'UNAVAILABLE'|'RATE_LIMITED'|null;lastSuccessAt:string|null;fresh:boolean;refreshing:boolean;quoteCount:number|null};

/**
 * S10-B: what a player reads about price estimates. `text` says what is happening, `action` what they can do
 * (never "send us a key": players are never asked for Steam or API keys), and `operator` carries the technical
 * detail (stage, HTTP code, server key) for whoever runs the price worker.
 */
export type PriceNotice={tone:'ok'|'info'|'warn';text:string;action:string|null;operator:string|null};
type Fmt=(iso:string)=>string;
const PREMIUMS='Estimates exclude sticker and charm premiums.';
const KEEP_TRADING='Listing and trading still work without estimates.';

function operatorDetail(feed:PricingStatus):string|null{
 const code=feed.httpStatus?' · HTTP '+feed.httpStatus:'';
 if(feed.result==='ACCESS_DENIED'){
  if(feed.failureStage==='ecb')return 'ECB exchange rate'+code+' · check server connectivity to the ECB. CSFloat credentials are not involved.';
  if(feed.failureStage==='csfloat')return 'CSFloat listings'+code+(feed.keyMissing?' · no API key configured on the server (see docs/staging.md)':' · check the server API key permissions');
  return 'Access denied'+code+' · the next check will identify the provider';
 }
 if(feed.result==='RATE_LIMITED'||feed.result==='UNAVAILABLE'){
  const source=feed.failureStage==='ecb'?'ECB exchange rate':feed.failureStage==='csfloat'?'CSFloat listings':'Price service';
  return source+code;
 }
 return null;
}

export function priceNotice(feed:PricingStatus|null|undefined,when:Fmt=iso=>iso):PriceNotice{
 if(!feed)return {tone:'info',text:'Price estimates are not available yet.',action:KEEP_TRADING+' Items show “No price yet” until estimates arrive.',operator:'No price catalog reported. Check that the pricing worker is enabled.'};
 if(feed.refreshing)return {tone:'info',text:'Updating price estimates…',action:null,operator:null};
 const next=feed.retryAt?' Next automatic check from '+when(feed.retryAt)+'.':' The next check is automatic.';
 const operator=operatorDetail(feed);
 if(feed.result==='ACCESS_DENIED')return {tone:'warn',text:'Price estimates are paused: the price service refused access.',action:'Nothing to do on your side. '+KEEP_TRADING+next,operator};
 if(feed.result==='RATE_LIMITED')return {tone:'info',text:'Price estimates are briefly limited by the provider.',action:'No action needed.'+next,operator};
 if(feed.result==='UNAVAILABLE')return {tone:'warn',text:'The price service is unavailable right now.',action:KEEP_TRADING+next,operator};
 if(!feed.quoteCount)return {tone:'info',text:'No current price quotes.',action:'Estimates appear after the next price update. '+KEEP_TRADING,operator:null};
 if(!feed.fresh)return {tone:'warn',text:'Price estimates are out of date.',action:'They refresh automatically; check again later.',operator:null};
 return {tone:'ok',text:(feed.provider==='csfloat'?'CSFloat · median of the 3 lowest buy-now prices':'Skinport · listing medians')+' · EUR. '+PREMIUMS,action:null,operator:null};
}

/** Back-compatible one-line summary (player text + operator detail). */
export function feedMessage(feed:PricingStatus){const n=priceNotice(feed);return [n.text,n.operator].filter(Boolean).join(' · ')}

/** Same rule as PriceTag: a Doppler without a known phase is never priced from another phase. */
export const needsPhase=(item:{title:string;phase?:string|null})=>!item.phase&&/\| (Gamma )?Doppler$/i.test(item.title);
type CoverageItem={title:string;phase?:string|null;price_known?:boolean;price_minor:number};
const priced=(i:CoverageItem)=>i.price_known!==false&&i.price_minor>0;

export type Coverage={total:number;priced:number;phaseUnknown:number;noQuote:number;subtotal:number};
/** Subtotal of priced items only: an unknown price is never counted as zero value or estimated. */
export function priceCoverage(items:readonly CoverageItem[]):Coverage{
 const ok=items.filter(priced),missing=items.filter(i=>!priced(i)),phase=missing.filter(needsPhase).length;
 return {total:items.length,priced:ok.length,phaseUnknown:phase,noQuote:missing.length-phase,subtotal:ok.reduce((s,i)=>s+i.price_minor,0)};
}

/** Explains a partial estimate and what the player can do. Null when every item (or none) has an estimate. */
export function coverageNotice(c:Coverage,phaseLookupAvailable:boolean):PriceNotice|null{
 if(!c.total||c.priced===c.total)return null;
 const parts=[`${c.priced} of ${c.total} items have an estimate; totals include only those.`];
 const actions:string[]=[];
 if(c.phaseUnknown){
  parts.push(`${c.phaseUnknown} Doppler ${c.phaseUnknown===1?'item needs its':'items need their'} phase to be priced.`);
  actions.push(phaseLookupAvailable?'Use “Sync with Steam + phase lookup” if you agree to the optional lookup.':'Steam does not supply the phase, so they stay unpriced; they can still be listed and traded.');
 }
 if(c.noQuote)parts.push(`${c.noQuote} ${c.noQuote===1?'has':'have'} no current quote yet.`);
 return {tone:'info',text:parts.join(' '),action:actions.join(' ')||null,operator:null};
}
