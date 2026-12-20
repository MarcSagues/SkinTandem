export type PricingStatus={failureStage?:'ecb'|'csfloat'|null;httpStatus?:number|null;keyMissing?:boolean|null;retryAt?:string|null;provider?:'skinport'|'csfloat';result:'ACCESS_DENIED'|'OK'|'UNAVAILABLE'|'RATE_LIMITED'|null;lastSuccessAt:string|null;fresh:boolean;refreshing:boolean;quoteCount:number|null};

export function feedMessage(feed:PricingStatus){
 if(feed.refreshing)return 'Updating prices…';
 const code=feed.httpStatus?' (HTTP '+feed.httpStatus+')':'';
 const source=feed.failureStage==='ecb'?'ECB exchange rate':feed.failureStage==='csfloat'?'CSFloat listings':'Price service';
 if(feed.result==='ACCESS_DENIED'){
  if(feed.failureStage==='ecb')return 'ECB exchange rate access denied'+code+'. Check server connectivity to the ECB';
  if(feed.failureStage!=='csfloat')return 'Access denied'+code+'. Waiting for a new check to identify the provider';
  return source+code+(feed.keyMissing?' · Access denied without an API key. The operator can configure CSFloat in staging':' · Access denied. The operator should check API key permissions');
 }
 if(feed.result==='RATE_LIMITED')return source+' temporarily rate limited'+code;
 if(feed.result==='UNAVAILABLE')return source+' unavailable'+code;
 if(!feed.quoteCount)return 'No current quotes';
 if(!feed.fresh)return 'Quotes expired';
 return feed.provider==='csfloat'?'Median of the 3 lowest buy-now prices · EUR':'EUR listing medians';
}
