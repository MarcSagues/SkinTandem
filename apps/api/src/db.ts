import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export type Row=Record<string,unknown>;
export interface SQL {query<T extends Row=Row>(text:string,params?:unknown[]):Promise<T[]>;exec(sql:string):Promise<void>}
export interface Database extends SQL {transaction<T>(fn:(q:SQL)=>Promise<T>):Promise<T>;close():Promise<void>;exec(sql:string):Promise<void>}
export type Config={demo:boolean;databaseUrl?:string;dataDir?:string;seed?:boolean;rateLimits?:Partial<import('./rate-limit.ts').Policy>;
 // Observability (0.7). `log` receives redacted JSON entries; `/metrics` stays off without a 24+ character token.
 log?:import('./observability.ts').LogFn;metricsToken?:string;alertWebhook?:string;apple?:import('./apple-push.ts').AppleConfig;onPoolError?:(code:string)=>void;
 // Base64 32-byte key for Trade URL tokens. Optional only in the local demo (fixed, published demo key).
 tradeLinkKey?:string;
 // Real Steam sign-in (ADR-001 approved 2026-12-19). Only with demo:false. All three are fixed HTTPS URLs.
 steam?:{realm:string;callbackUrl:string;webOrigin:string};
 // Express `trust proxy` for the real reverse proxy only: 'loopback', a hop count like '1', or IPs/CIDRs. Unset: socket address.
 trustProxy?:string;
 // Test seam only (never from env): replaces the HTTP client used to reach Steam's OpenID endpoint.
 steamFetch?:import('../../../packages/steam-adapter/src/openid.ts').ProviderFetch;
 // Steam inventory sync (0.10): injectable for tests; defaults to the runtime fetch and 60 s / 300 s cooldowns.
 /** S25-B: replaced in tests. */ratesFetch?:()=>Promise<string>;
 inventoryFetch?:import('../../../packages/steam-adapter/src/inventory.ts').InventoryFetch;inventorySync?:Partial<import('./inventory-sync.ts').SyncOptions>;
 // S06-G: public Steam name and avatar. Off unless main.ts (or a test) provides the HTTP client.
 profileFetch?:import('../../../packages/steam-adapter/src/inventory.ts').InventoryFetch;
 inspection?:{apiKey:string};inspectionFetch?:import('../../../packages/steam-adapter/src/inspection.ts').InspectionFetch};
export const MIGRATIONS=['001_initial','002_superseded','003_sessions','004_steam_onboarding','005_moderation','006_sanctions','007_trading_setup','008_steam_inventory','009_inventory_sync_lease','010_pricing_catalog','011_item_details','012_unverified_closure','013_applied_stickers','014_csfloat_accessories','015_price_diagnostics','016_price_tiers','017_item_categories','018_accessory_prices','019_listing_terms','020_user_settings','021_skinport_fallback','022_item_rarity','023_steam_observations','024_request_targets','025_production_readiness','026_steam_profile','027_user_blocks','028_trader_directory','029_extension_tokens','030_agreement_penalties','031_push_and_penalty_records','032_launch_metrics','033_steam_sender','034_human_review_and_consent','035_own_price','036_rep_badge','037_alerts_and_favourites','038_skinport_sales','039_traders_default'] as const;
// Production adapter uses a connection pool and transaction-scoped clients. PGlite runs PostgreSQL SQL locally for deterministic smoke tests.
export async function connectDb(config:Config):Promise<Database>{
 if(config.databaseUrl){
  const pool=new Pool({connectionString:config.databaseUrl,max:10,
   // Fail instead of piling up: no request waits for ever for a connection, a runaway query or an abandoned transaction.
   connectionTimeoutMillis:10_000,idleTimeoutMillis:30_000,statement_timeout:20_000,idle_in_transaction_session_timeout:30_000,application_name:'skintandem'});
  // An idle client can be terminated by the server (restart, failover, admin action). Without a listener,
  // pg emits an unhandled 'error' and the whole process exits. The pool discards that client and reconnects
  // on demand. Log only the SQLSTATE: messages may contain connection details.
  pool.on('error',(e:Error&{code?:string})=>{const code=e.code||e.name;config.onPoolError?.(code);if(!config.onPoolError)console.error('PostgreSQL idle client error:',code)});
  // S26-A: the pool stops listening while a client is in use, so losing the database in the middle of a transaction also ended
  // the process. The query in progress rejects by itself; this only keeps the event from being unhandled.
  pool.on('connect',c=>{c.on('error',()=>{})});
  const query:SQL['query']=async <T extends Row>(text:string,params:unknown[]=[]) => (await pool.query(text,params)).rows as T[];
  return {query,exec:async sql=>{await pool.query(sql)},close:()=>pool.end(),transaction:async fn=>{const c=await pool.connect();let released=false;try{await c.query('BEGIN');const value=await fn({query:async <T extends Row>(text:string,params:unknown[]=[]) => (await c.query(text,params)).rows as T[],exec:async sql=>{await c.query(sql)}});await c.query('COMMIT');return value}catch(e){let broken=false;try{await c.query('ROLLBACK')}catch{broken=true}c.release(broken);released=true;throw e}finally{if(!released)c.release()}}};
 }
 if(!config.demo)throw Error('DATABASE_URL is required outside local demo mode');
 const pg=new PGlite(config.dataDir||'memory://');await pg.waitReady;
 return {query:async <T extends Row>(text:string,params:unknown[]=[]) => (await pg.query<T>(text,params)).rows,exec:async sql=>{await pg.exec(sql)},close:()=>pg.close(),transaction:fn=>pg.transaction(tx=>fn({query:async <T extends Row>(text:string,params:unknown[]=[]) => (await tx.query<T>(text,params)).rows,exec:async sql=>{await tx.exec(sql)}}))};
}
export async function migrate(db:Database,config:Config){
 // The first migration is transactional and tracked. Seed only when explicitly running demo.
 await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());');
 await db.transaction(async q=>{await q.exec('SET LOCAL statement_timeout=0');await q.exec('SET LOCAL idle_in_transaction_session_timeout=0');await q.exec('LOCK TABLE schema_migrations IN EXCLUSIVE MODE');for(const version of MIGRATIONS){
  if((await q.query('SELECT version FROM schema_migrations WHERE version=$1',[version])).length)continue;
  const migration=await readFile(resolve('infra/db/migrations',version+'.sql'),'utf8');
  await q.exec(migration);await q.query('INSERT INTO schema_migrations(version) VALUES ($1)',[version]);
 }
 if(config.demo&&config.seed!==false&&!(await q.query('SELECT id FROM users LIMIT 1')).length){
  const seed=await readFile(resolve('infra/db/seeds/001_demo.sql'),'utf8').catch(()=>readFile(resolve('infra/db/001_demo.sql'),'utf8'));await q.exec(seed);
 }
 // Demo moderator: also added to demo databases created before 0.5.
 if(config.demo&&config.seed!==false&&!(await q.query("SELECT 1 FROM users WHERE id='mod'")).length){
  await q.exec(await readFile(resolve('infra/db/seeds/002_moderation_demo.sql'),'utf8'));
 }
 if(config.demo&&config.seed!==false&&!(await q.query("SELECT 1 FROM users WHERE id='mod2'")).length){
  await q.exec(await readFile(resolve('infra/db/seeds/003_second_moderator_demo.sql'),'utf8'));
 }
 });
}
