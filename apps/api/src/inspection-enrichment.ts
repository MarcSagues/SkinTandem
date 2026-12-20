import {randomUUID} from 'node:crypto';
import type {Database} from './db.ts';
import type {SteamInventoryItem} from '../../../packages/steam-adapter/src/inventory.ts';
import type {InspectionResult,Metadata} from '../../../packages/steam-adapter/src/inspection.ts';

export type Enrichment={kind:'OK';items:ReadonlyMap<string,Metadata>}|{kind:'RATE_LIMITED'|'UNAVAILABLE'|'COOLDOWN'};
/** One shared provider quota/lease per DB, no retry in user request. No ownership decisions. */
export class InspectionEnrichment{
 constructor(private readonly db:Database,private readonly client:{fetchDetails:(steamId:string,assets:readonly SteamInventoryItem[])=>Promise<InspectionResult>}){}
 async enrich(steamId:string,assets:readonly SteamInventoryItem[]):Promise<Enrichment>{
  if(!assets.length)return {kind:'OK',items:new Map()};
  const token=randomUUID();
  const claim=await this.db.query(`INSERT INTO inspection_provider_gate(provider,attempt_id,lease_until,next_attempt_at)
   VALUES('cs2-space',$1,now()+interval '30 seconds',now()+interval '60 seconds')
   ON CONFLICT(provider) DO UPDATE SET attempt_id=$1,lease_until=now()+interval '30 seconds',next_attempt_at=now()+interval '60 seconds'
   WHERE inspection_provider_gate.next_attempt_at<=now() AND (inspection_provider_gate.lease_until IS NULL OR inspection_provider_gate.lease_until<=now()) RETURNING provider`,[token]);
  if(!claim.length)return {kind:'COOLDOWN'};
  let response:InspectionResult;
  try{response=await this.client.fetchDetails(steamId,assets)}catch{response={kind:'UNAVAILABLE'}}
  const retry=response.kind==='RATE_LIMITED'?response.retryAfterSeconds:0;
  const completed=await this.db.query(`UPDATE inspection_provider_gate SET attempt_id=NULL,lease_until=NULL,
   next_attempt_at=GREATEST(next_attempt_at,now()+make_interval(secs=>$2::int))
   WHERE provider='cs2-space' AND attempt_id=$1 AND lease_until>now() RETURNING provider`,[token,retry]);
  return completed.length?response:{kind:'UNAVAILABLE'};
 }
}
