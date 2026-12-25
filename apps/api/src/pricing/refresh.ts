import {randomUUID} from 'node:crypto';
import type {Database} from '../db.ts';
import {SkinportCatalogClient,type CatalogResult} from '../../../../packages/pricing/src/skinport.ts';

const INTERVAL=600,LEASE=90;
// One bulk request, globally throttled by PostgreSQL. Separate from request paths and inventory ownership.
export class CatalogRefreshService{
 constructor(private readonly db:Database,private readonly client:Pick<SkinportCatalogClient,'fetchCatalog'>){}
 async refresh():Promise<'OK'|'UNAVAILABLE'|'RATE_LIMITED'|'COOLDOWN'|'SUPERSEDED'>{
  const attempt=randomUUID();
  const claim=await this.db.query(
   `INSERT INTO pricing_refresh(provider,attempt_id,lease_until,next_attempt_at,last_attempt_at)
    VALUES('skinport',$1,now()+make_interval(secs=>$2::int),now()+make_interval(secs=>$3::int),now())
    ON CONFLICT(provider) DO UPDATE SET attempt_id=$1,lease_until=now()+make_interval(secs=>$2::int),
      next_attempt_at=now()+make_interval(secs=>$3::int),last_attempt_at=now()
    WHERE pricing_refresh.next_attempt_at<=now() AND (pricing_refresh.lease_until IS NULL OR pricing_refresh.lease_until<=now())
    RETURNING provider`,[attempt,LEASE,INTERVAL]);
  if(!claim.length)return 'COOLDOWN';
  let result:CatalogResult;
  try{result=await this.client.fetchCatalog()}catch{result={kind:'UNAVAILABLE'}}
  return this.db.transaction(async q=>{
   const active=await q.query("SELECT provider FROM pricing_refresh WHERE provider='skinport' AND attempt_id=$1 AND lease_until>now() FOR UPDATE",[attempt]);
   if(!active.length)return 'SUPERSEDED';
   if(result.kind==='OK'){
    // Replace atomically. Removed/missing quotes do not keep a stale value after a complete fetch.
    await q.exec('DELETE FROM skinport_catalog');
    const quotes=result.quotes;
    await q.query(`INSERT INTO skinport_catalog(market_hash_name,variant,price_minor,observed_at,quantity,basis)
     SELECT * FROM unnest($1::text[],$2::text[],$3::int[],$4::timestamptz[],$5::int[],$6::text[])`,
     [quotes.map(x=>x.marketHashName),quotes.map(x=>x.variant),quotes.map(x=>x.priceMinor),quotes.map(x=>x.observedAt),quotes.map(x=>x.quantity),quotes.map(x=>x.basis??'listing')]);
    await q.query("UPDATE pricing_refresh SET attempt_id=NULL,lease_until=NULL,last_result='OK',last_success_at=now(),quote_count=$1 WHERE provider='skinport' AND attempt_id=$2",[quotes.filter(x=>x.priceMinor!==null).length,attempt]);
    return 'OK';
   }
   await q.query(`UPDATE pricing_refresh SET attempt_id=NULL,lease_until=NULL,last_result=$1,
     next_attempt_at=GREATEST(next_attempt_at,now()+make_interval(secs=>$2::int)) WHERE provider='skinport' AND attempt_id=$3`,
     [result.kind,result.kind==='RATE_LIMITED'?result.retryAfterSeconds:INTERVAL,attempt]);
   // Failed fetches keep last good pricing until each quote expires. Ownership is never changed.
   return result.kind;
  });
 }
}
