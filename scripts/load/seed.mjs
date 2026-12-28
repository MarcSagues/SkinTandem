// Fictional data for load tests (docs/launch/PERFORMANCE_REPORT.md). Refuses any database that already has users.
// DATABASE_URL=… node scripts/load/seed.mjs <users> <items per user> <listed per user>
import pg from 'pg';
import { readFile } from 'node:fs/promises';
const [users, items, listed] = process.argv.slice(2).map(Number), url = process.env.DATABASE_URL;
if (!users || !items || listed === undefined || !/@(127\.0\.0\.1|localhost)[:/]/.test(url ?? '')) throw Error('Only a local DATABASE_URL, and: seed.mjs <users> <items> <listed>');
const db = new pg.Client({ connectionString: url });
await db.connect();
if ((await db.query('SELECT 1 FROM users LIMIT 1')).rowCount) throw Error('This database is not empty');
const raw = JSON.parse(await readFile('apps/api/data/cs2-catalog.json', 'utf8')), list = (Array.isArray(raw) ? raw : raw.items ?? raw.i).filter(x => typeof (x.title ?? x[0]) === 'string');
const terms = /TERMS_VERSION='([^']+)'/.exec(await readFile('packages/contracts/src/index.ts', 'utf8'))[1]; // offers need the current terms accepted
const names = [], cats = [];
for (let i = 0; i < list.length && names.length < 3000; i += Math.max(1, Math.floor(list.length / 3000))) { const x = list[i]; names.push(x.title ?? x[0]); cats.push(x.category ?? x[1]); }
await db.query('BEGIN');
await db.query(`INSERT INTO users(id,display_name,steam_id,identity_verified,terms_version,terms_accepted_at) SELECT 'load-'||n,'Trader '||n,(76561198900000000+n)::text,true,$2,now() FROM generate_series(1,$1::int) n`, [users, terms]);
await db.query(`INSERT INTO steam_trading_setup(user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id,inventory_visibility,inventory_checked_at) SELECT 'load-'||n,(76561198900000000+n-76561197960265728)::text,'QUFB.QUFB.QUFB',1,(76561198900000000+n)::text,'PUBLIC',now() FROM generate_series(1,$1::int) n`, [users]);
await db.query(`INSERT INTO steam_inventory_sync(user_id,last_attempt_at,last_success_at,last_result,item_count) SELECT 'load-'||n,now(),now(),'OK',$2 FROM generate_series(1,$1::int) n`, [users, items]);
await db.query(`INSERT INTO skinport_catalog(market_hash_name,variant,price_minor,observed_at,quantity) SELECT t||' ('||w||')','',GREATEST(3,(exp(random()*9))::int),now(),9 FROM unnest($1::text[]) t,unnest(ARRAY['Factory New','Minimal Wear','Field-Tested','Well-Worn','Battle-Scarred']) w ON CONFLICT DO NOTHING`, [names]);
await db.query(`INSERT INTO pricing_refresh(provider,last_attempt_at,last_success_at,last_result,next_attempt_at) VALUES('skinport',now(),now(),'OK',now()+interval '10 minutes') ON CONFLICT(provider) DO UPDATE SET last_attempt_at=now()`).catch(e => { throw Error('pricing_refresh: ' + e.message); });
for (let from = 1; from <= users; from += 1000) await db.query(`INSERT INTO inventory_items(id,owner_id,catalog_key,title,category,wear,float,price_minor,currency,tradable,listed,source,sampled_at,price_known,steam_asset_id,steam_market_hash_name,icon_path,rarity_color)
  SELECT 'load-'||u||'-'||k,'load-'||u,'k'||x.i,x.t,x.c,x.w,round((0.0001+random()*0.99)::numeric,8),0,'EUR',true,k<=$4,'steam',now(),false,(u::bigint*100000+k)::text,x.t||' ('||x.f||')','icon'||x.i,'8847ff'
  FROM (SELECT u,k,1+(random()*(cardinality($5::text[])-1))::int AS i,1+(random()*4)::int AS w FROM generate_series($1::int,$2::int) u,generate_series(1,$3::int) k) g
  CROSS JOIN LATERAL (SELECT g.i,($5::text[])[g.i] AS t,($6::text[])[g.i] AS c,(ARRAY['FN','MW','FT','WW','BS'])[g.w] AS w,(ARRAY['Factory New','Minimal Wear','Field-Tested','Well-Worn','Battle-Scarred'])[g.w] AS f) x`,
  [from, Math.min(users, from + 999), items, listed, names, cats]);
await db.query(`INSERT INTO listings(id,owner_id,asset_id,wanted_kind,status,ask_margin_pct,created_at) SELECT 'l-'||id,owner_id,id,'open','active',round((random()*30-10)::numeric,1),now()-random()*interval '20 days' FROM inventory_items WHERE listed`);
await db.query('COMMIT'); await db.query('VACUUM ANALYZE');
console.log(JSON.stringify((await db.query('SELECT (SELECT count(*) FROM users)::int AS users,(SELECT count(*) FROM inventory_items)::int AS items,(SELECT count(*) FROM listings)::int AS listings,pg_size_pretty(pg_database_size(current_database())) AS size')).rows[0]));
await db.end();
