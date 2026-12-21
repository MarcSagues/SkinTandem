import {randomUUID} from 'node:crypto';
import type {Database} from '../db.ts';
import {CSFloatClient,FeedError,validTarget,stopsBatch,quotaLow,type Target,type Estimate,type FX,type RateInfo} from '../../../../packages/pricing/src/csfloat.ts';

// S08-B: at most BATCH quotes per run, picked from a wider window so invalid variants (rejected by validTarget,
// never quoted, never written) cannot fill the batch and starve valid ones.
const BATCH=10,CANDIDATES=200;

// One bounded batch across the whole installation. No HTTP inside a transaction.
export class CSFloatRefresh{
 constructor(private readonly db:Database,private readonly client:Pick<CSFloatClient,'quote'|'rate'>&{readonly hasKey?:boolean;readonly observed?:{listings:number|null;rate:RateInfo|null}}){}
 async refresh(){
  const token=randomUUID();
  const claim=await this.db.query(
   `INSERT INTO pricing_refresh(provider,attempt_id,lease_until,next_attempt_at,last_attempt_at)
    VALUES('csfloat',$1,now()+interval '75 seconds',now()+interval '30 seconds',now())
    ON CONFLICT(provider) DO UPDATE SET attempt_id=$1,lease_until=EXCLUDED.lease_until,
     next_attempt_at=EXCLUDED.next_attempt_at,last_attempt_at=now()
    WHERE (pricing_refresh.next_attempt_at<=now() OR
      ($2::boolean AND pricing_refresh.last_result='ACCESS_DENIED' AND pricing_refresh.failure_stage='csfloat' AND pricing_refresh.key_missing IS TRUE))
     AND (pricing_refresh.lease_until IS NULL OR pricing_refresh.lease_until<=now())
    RETURNING provider`,[token,this.client.hasKey===true]);
  if(!claim.length)return 'COOLDOWN';
  // S08-C tiers: never quoted first, then anything close to the 24-hour guarantee, then items in play
  // (listed, reserved or in an open negotiation: every 13 minutes), then the oldest. Everything else every
  // 6 hours; a variant whose last answer was an error is retried after 30 minutes. Applied stickers and charms
  // (S07-E) come after items and are refreshed every 24 hours.
  const targets=await this.db.query<Target>(`WITH hot AS (
    SELECT asset_id AS id FROM trade_reservations
    UNION SELECT a.asset_id FROM trades t JOIN revision_assets a ON a.trade_id=t.id AND a.revision=t.current_revision
     WHERE t.status IN ('SENT','COUNTERED','AGREED','PENDING_ON_STEAM')),
   eligible AS (
    SELECT * FROM inventory_items WHERE source='steam' AND removed_at IS NULL AND tradable
     AND steam_market_hash_name IS NOT NULL AND sampled_at>=now()-interval '24 hours'),
   wanted AS (
    SELECT name,variant,index,bool_or(hot) AS hot,bool_and(accessory) AS accessory FROM (
     SELECT steam_market_hash_name AS name,COALESCE(phase,'') AS variant,
      CASE WHEN phase IS NOT NULL THEN paint_index END AS index,listed OR id IN (SELECT id FROM hot) AS hot,false AS accessory
     FROM eligible WHERE steam_market_hash_name !~* '[|] (gamma )?doppler( |$)' OR (phase IS NOT NULL AND paint_index IS NOT NULL)
     -- S07-E: applied stickers and charms, base price only, once a day.
     UNION ALL SELECT n.name,'',NULL::int,false,true FROM eligible e CROSS JOIN LATERAL accessory_market_names(e.attachments) n
    ) x GROUP BY 1,2,3)
   SELECT w.name,w.variant,w.index FROM wanted w LEFT JOIN csfloat_quotes c ON c.market_hash_name=w.name AND c.variant=w.variant
   WHERE c.observed_at IS NULL
    OR (w.hot AND c.observed_at<=now()-interval '13 minutes')
    OR (c.price_minor IS NULL AND c.listing_count IS NULL AND c.observed_at<=now()-interval '30 minutes')
    OR (NOT w.accessory AND c.observed_at<=now()-interval '6 hours')
    OR c.observed_at<=now()-interval '24 hours'
   ORDER BY (c.observed_at IS NULL AND NOT w.accessory) DESC,(NOT w.accessory AND c.observed_at<=now()-interval '20 hours') DESC,w.hot DESC,
    (c.observed_at IS NULL) DESC,c.observed_at ASC,w.name,w.variant LIMIT ${CANDIDATES}`);
  const [stored]=await this.db.query<{rate_limit:number|null;rate_remaining:number|null;rate_reset_at:Date|string|null}>(
   "SELECT rate_limit,rate_remaining,rate_reset_at FROM pricing_refresh WHERE provider='csfloat'");
  let rate:RateInfo|null=(stored?.rate_limit!=null&&stored.rate_remaining!=null&&stored.rate_reset_at
   ?{limit:stored.rate_limit,remaining:stored.rate_remaining,resetAt:new Date(stored.rate_reset_at).toISOString()}:null);
  let paused:RateInfo|null=null;
  const batch=targets.filter(validTarget).slice(0,BATCH);
  let failure:FeedError|undefined,itemFailure:FeedError|undefined,answered=0;
  let stage:'ecb'|'csfloat'='ecb';
  const quotes:{target:Target;value:Estimate|null;fx:FX;listings:number|null}[]=[];
  try{
   if(batch.length){
    const fx=await this.client.rate();
    stage='csfloat';
    for(const target of batch){
     // S08-C: keep a reserve of the CSFloat quota; wait for the reset instead of running it dry.
     if(quotaLow(rate)){paused=rate;break}
     try{const value=await this.client.quote(target,fx);quotes.push({target,value,fx,listings:this.client.observed?.listings??(value?null:0)});answered++}
     catch(e){
      // 401/403/429: stop here and respect the global pause. Quotes already obtained are kept.
      if(stopsBatch(e)){failure=e;break}
      // Anything else concerns this variant only (404, 5xx, malformed or oversized body): record it as
      // "no price now" (never a stale price) so it rotates to the back of the queue, and go on.
      itemFailure=e instanceof FeedError?e:new FeedError('UNAVAILABLE',120);
      quotes.push({target,value:null,fx,listings:null});
     }
     finally{
      // The persisted budget belongs to the lease holder. A headerless request can still cost one unit.
      const current=this.client.observed?.rate;
      if(current)rate=current;
      else if(rate&&Date.parse(rate.resetAt)>Date.now())rate={...rate,remaining:Math.max(0,rate.remaining-1)};
      if(quotaLow(rate))paused=rate;
     }
    }
   }
  }catch(e){failure=e instanceof FeedError?e:new FeedError('UNAVAILABLE',120)}
  // Every variant failed on its own: report the provider as unavailable, without blocking the next run.
  if(!failure&&itemFailure&&!answered)failure=itemFailure;
  return this.db.transaction(async q=>{
   const active=await q.query("SELECT provider FROM pricing_refresh WHERE provider='csfloat' AND attempt_id=$1 AND lease_until>now() FOR UPDATE",[token]);
   if(!active.length)return 'SUPERSEDED';
   for(const {target,value,fx,listings} of quotes){
    await q.query(`INSERT INTO csfloat_quotes(market_hash_name,variant,paint_index,price_minor,usd_minor,usd_per_eur,fx_date,observed_at,listing_count)
      VALUES($1,$2,$3,$4,$5,$6,$7,now(),$8)
      ON CONFLICT(market_hash_name,variant) DO UPDATE SET paint_index=EXCLUDED.paint_index,price_minor=EXCLUDED.price_minor,
      usd_minor=EXCLUDED.usd_minor,usd_per_eur=EXCLUDED.usd_per_eur,fx_date=EXCLUDED.fx_date,observed_at=now(),listing_count=EXCLUDED.listing_count`,
      [target.name,target.variant,target.index,value?.eur??null,value?.usd??null,fx.rate,fx.date,listings===null?null:Math.min(50,listings)]);
   }
   const result=failure?.kind??(paused&&!answered?'RATE_LIMITED':'OK');
   const pause=paused?Math.min(86400,Math.max(60,Math.ceil((Date.parse(paused.resetAt)-Date.now())/1000))):0;
   await q.query(`UPDATE pricing_refresh SET attempt_id=NULL,lease_until=NULL,last_result=$1,
     failure_stage=$4,failure_http=$5,key_missing=$6,
     last_success_at=CASE WHEN $3::boolean THEN now() ELSE last_success_at END,
     quote_count=(SELECT count(*) FROM csfloat_quotes WHERE price_minor IS NOT NULL AND observed_at>=now()-interval '26 hours'),
     rate_limit=COALESCE($7,rate_limit),rate_remaining=COALESCE($8,rate_remaining),rate_reset_at=COALESCE($9::timestamptz,rate_reset_at),
     rate_observed_at=CASE WHEN $7::int IS NULL THEN rate_observed_at ELSE now() END,
     next_attempt_at=GREATEST(next_attempt_at,now()+make_interval(secs=>$2::int)) WHERE provider='csfloat'`,
     // Nothing due is a healthy run too: without it the feed would look stale between tiers.
     [result,Math.max(failure?.delay??0,pause),answered>0||(!batch.length&&!failure),failure?stage:null,failure?.status??null,
      failure?.kind==='ACCESS_DENIED'&&stage==='csfloat'?!this.client.hasKey:null,rate?.limit??null,rate?.remaining??null,rate?.resetAt??null]);
   return result;
  });
 }
}
