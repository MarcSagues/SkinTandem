import {randomUUID} from 'node:crypto';
import type {Database} from '../db.ts';
import {CSFloatClient,FeedError,validTarget,type Target,type Estimate,type FX} from '../../../../packages/pricing/src/csfloat.ts';

// One bounded batch across the whole installation. No HTTP inside a transaction.
export class CSFloatRefresh{
 constructor(private readonly db:Database,private readonly client:Pick<CSFloatClient,'quote'|'rate'>&{readonly hasKey?:boolean}){}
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
  const targets=await this.db.query<Target>(`WITH wanted AS (
    SELECT steam_market_hash_name AS name,COALESCE(phase,'') AS variant,
     CASE WHEN phase IS NOT NULL THEN paint_index END AS index,bool_or(listed) AS listed
    FROM inventory_items WHERE source='steam' AND removed_at IS NULL AND tradable
     AND steam_market_hash_name IS NOT NULL AND sampled_at>=now()-interval '24 hours'
     AND (steam_market_hash_name !~* '[|] (gamma )?doppler( |$)' OR (phase IS NOT NULL AND paint_index IS NOT NULL))
    GROUP BY 1,2,3)
   SELECT w.name,w.variant,w.index FROM wanted w LEFT JOIN csfloat_quotes c ON c.market_hash_name=w.name AND c.variant=w.variant
   WHERE c.observed_at IS NULL OR c.observed_at<=now()-interval '13 minutes'
   ORDER BY c.observed_at ASC NULLS FIRST,w.listed DESC,w.name,w.variant LIMIT 10`);
  let failure:FeedError|undefined;
  let stage:'ecb'|'csfloat'='ecb';
  const quotes:{target:Target;value:Estimate|null;fx:FX}[]=[];
  try{
   if(targets.length){
    const fx=await this.client.rate();
    stage='csfloat';
    for(const target of targets.filter(validTarget)){
     quotes.push({target,value:await this.client.quote(target,fx),fx});
    }
   }
  }catch(e){failure=e instanceof FeedError?e:new FeedError('UNAVAILABLE',120)}
  return this.db.transaction(async q=>{
   const active=await q.query("SELECT provider FROM pricing_refresh WHERE provider='csfloat' AND attempt_id=$1 AND lease_until>now() FOR UPDATE",[token]);
   if(!active.length)return 'SUPERSEDED';
   for(const {target,value,fx} of quotes){
    await q.query(`INSERT INTO csfloat_quotes(market_hash_name,variant,paint_index,price_minor,usd_minor,usd_per_eur,fx_date,observed_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,now())
      ON CONFLICT(market_hash_name,variant) DO UPDATE SET paint_index=EXCLUDED.paint_index,price_minor=EXCLUDED.price_minor,
      usd_minor=EXCLUDED.usd_minor,usd_per_eur=EXCLUDED.usd_per_eur,fx_date=EXCLUDED.fx_date,observed_at=now()`,
      [target.name,target.variant,target.index,value?.eur??null,value?.usd??null,fx.rate,fx.date]);
   }
   const result=failure?.kind??'OK';
   await q.query(`UPDATE pricing_refresh SET attempt_id=NULL,lease_until=NULL,last_result=$1,
     failure_stage=$4,failure_http=$5,key_missing=$6,
     last_success_at=CASE WHEN $3::boolean THEN now() ELSE last_success_at END,
     quote_count=(SELECT count(*) FROM csfloat_quotes WHERE price_minor IS NOT NULL AND observed_at>=now()-interval '15 minutes'),
     next_attempt_at=GREATEST(next_attempt_at,now()+make_interval(secs=>$2::int)) WHERE provider='csfloat'`,
     [result,failure?.delay??0,quotes.length>0,failure?stage:null,failure?.status??null,
      failure?.kind==='ACCESS_DENIED'&&stage==='csfloat'?!this.client.hasKey:null]);
   return result;
  });
 }
}
