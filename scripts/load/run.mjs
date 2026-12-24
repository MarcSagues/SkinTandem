// Closed-loop load against a LOCAL API in steam mode with the data of seed.mjs. Nothing leaves this machine.
// DATABASE_URL=… node scripts/load/run.mjs <concurrent people> <seconds> [mix|market|offers]
import pg from 'pg';
import { createHash, createHmac, randomBytes } from 'node:crypto';
const [people, seconds] = process.argv.slice(2, 4).map(Number), kind = process.argv[4] ?? 'mix', API = process.env.LOAD_API ?? 'http://127.0.0.1:4000/api/v1', ORIGIN = 'https://load.skintandem.test';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API) || !/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '')) throw Error('Local only');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect(); db.on('error', () => {});
const total = (await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n, sha = v => createHash('sha256').update(v, 'utf8').digest('hex');
const who = Array.from({ length: people }, (_, i) => { const n = 1 + (i * 7919) % total, token = randomBytes(32).toString('base64url'), csrf = createHmac('sha256', Buffer.from(token, 'base64url')).update('SkinTandem/session-csrf/v1', 'utf8').digest('base64url'); return { n, token, csrf, ip: `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` }; });
await db.query(`INSERT INTO app_sessions(session_hash,csrf_hash,actor_id,created_at,expires_at,auth_mode) SELECT s,c,a,now(),now()+interval '1 day','STEAM' FROM unnest($1::text[],$2::text[],$3::text[]) x(s,c,a)`, [who.map(w => sha(w.token)), who.map(w => sha(w.csrf)), who.map(w => 'load-' + w.n)]);
const stats = {}, pick = a => a[Math.floor(Math.random() * a.length)];
async function call(name, w, path, method = 'GET', body) {
  const t = performance.now(); let status = 0;
  try { const r = await fetch(API + path, { method, headers: { origin: ORIGIN, 'x-forwarded-for': w.ip, ...(name.startsWith('guest') ? {} : { cookie: 'skintandem_session=' + w.token, 'x-csrf-token': w.csrf }), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) }); status = r.status; await r.arrayBuffer(); } catch { status = 0; }
  const s = stats[name] ??= { ms: [], bad: {} }; s.ms.push(performance.now() - t); if (status !== 200 && status !== 201) s.bad[status] = (s.bad[status] ?? 0) + 1;
}
const F = ['&sort=best-deal', '&sort=best-deal', '&sort=best-deal&category=knife', '&sort=best-deal&category=rifle', '&sort=value-high', '&q=redline', '&minPrice=1000&maxPrice=9000', '&wear=FN'];
const market = w => call('market', w, '/market?limit=48' + pick(F)), guest = w => call('guest-market', w, '/public/market?limit=48' + pick(F));
async function offer(w) { const other = 1 + (w.n % total), k = () => 1 + Math.floor(Math.random() * 5); await call('offer', w, '/trades', 'POST', { recipientId: 'load-' + other, offeredAssetIds: [`load-${w.n}-${k()}`], requestedAssetIds: [`load-${other}-${k()}`] }); }
const steps = { mix: [[25, market], [15, guest], [30, w => call('poll', w, '/trades').then(() => call('poll', w, '/notifications'))], [10, w => call('inventory', w, '/me/inventory')], [8, w => call('profile', w, '/traders/load-' + (1 + Math.floor(Math.random() * total)))], [4, w => call('traders', w, '/traders')], [3, w => call('catalog', w, '/catalog?q=doppler')], [5, offer]], market: [[1, market]], guest: [[1, guest]], offers: [[1, offer]] }[kind];
const sum = steps.reduce((a, s) => a + s[0], 0), end = performance.now() + seconds * 1000, think = Number(process.env.THINK_MS ?? 3000);
await Promise.all(who.map(async w => { await new Promise(r => setTimeout(r, Math.random() * Math.min(think, 3000))); while (performance.now() < end) { let x = Math.random() * sum; for (const [p, f] of steps) if ((x -= p) < 0) { await f(w); break; } await new Promise(r => setTimeout(r, think * (0.5 + Math.random()))); } }));
const q = (a, p) => Math.round(a[Math.min(a.length - 1, Math.floor(a.length * p))]);
let n = 0; const rows = Object.entries(stats).map(([name, s]) => { s.ms.sort((a, b) => a - b); n += s.ms.length; return { name, n: s.ms.length, p50: q(s.ms, .5), p95: q(s.ms, .95), p99: q(s.ms, .99), max: q(s.ms, 1), errors: Object.keys(s.bad).length ? JSON.stringify(s.bad) : '' }; });
console.table(rows); console.log(`${people} people, ${seconds} s, think ${think} ms: ${(n / seconds).toFixed(1)} requests/s`);
await db.query('DELETE FROM app_sessions WHERE session_hash=ANY($1::text[])', [who.map(w => sha(w.token))]).catch(() => console.log('(sessions not cleaned: the database was restarted)')); await db.end().catch(() => {});
