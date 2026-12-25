// S26-L · Checks the closed site through the real gateway: what stays out, what still answers, and that the private link lets you in.
// Usage: SITE_PASS=… node scripts/site-closed-check.mjs https://domain   (NODE_EXTRA_CA_CERTS for a local certificate)
import assert from 'node:assert/strict';
const site = (process.argv[2] ?? '').replace(/\/$/, ''), pass = process.env.SITE_PASS ?? '';
assert.match(site, /^https:\/\//); assert.ok(pass, 'SITE_PASS is missing');
const get = (path, headers = {}, init = {}) => fetch(site + path, { redirect: 'manual', headers, ...init });
const closed = r => r.headers.get('x-site') === 'closed';

const home = await get('/'), html = await home.text();
assert.equal(home.status, 200); assert.ok(closed(home)); assert.match(html, /data-opens="/); assert.match(home.headers.get('content-security-policy'), /default-src 'none'/);
assert.equal(home.headers.get('cache-control'), 'no-store', 'nobody keeps the countdown after the opening');
for (const f of ['/soon/soon.css', '/soon/soon.js']) assert.equal((await get(f)).status, 200, f);
for (const p of ['/market', '/trades', '/moderation', '/settings', '/how-it-works', '/share/x', '/entrar/', '/entrar/wrong', '/PRIVACY/../market', '/assets/../market', '/soon/../../etc/passwd']) {
  const r = await get(p); assert.ok(closed(r) && r.status === 302 && r.headers.get('location') === '/', `${p} → ${r.status}`);
}
for (const p of ['/api/v1/me', '/api/v1/public/listings', '/api/v1/auth/steam/start', '/api/v1/auth/steam/callback', '/api/v1/extension/../me', '/api/v1/health/..%2fme']) {
  const r = await get(p); assert.ok(r.status === 503 && closed(r) || r.status === 404, `${p} → ${r.status}`);
}
assert.equal((await get('/api/v1/me', { cookie: 'st_pass=' })).status, 503);
assert.equal((await get('/api/v1/me', { cookie: 'st_pass=wrong' })).status, 503);
assert.equal((await get('/api/v1/offers', { 'content-type': 'application/json' }, { method: 'POST', body: '{}' })).status, 503);
// Still answering: the stores need the legal pages, and the uptime check needs these.
for (const p of ['/privacy', '/terms', '/robots.txt', '/favicon.ico', '/assets/karambit.png', '/api/v1/health/ready']) { const r = await get(p); assert.ok(r.status === 200 && !closed(r), `${p} → ${r.status}`); }
for (const p of ['/metrics', '/docs']) assert.equal((await get(p)).status, 404, p);
// The private link.
const link = await get('/entrar/' + pass), cookie = link.headers.get('set-cookie') ?? '';
assert.equal(link.status, 302); assert.equal(link.headers.get('location'), '/');
assert.match(cookie, /^st_pass=[^;]+; Path=\/; Max-Age=\d+; Secure; HttpOnly; SameSite=Lax$/);
const mine = { cookie: cookie.split(';')[0] };
const inside = await get('/', mine); assert.ok(inside.status === 200 && !closed(inside)); assert.doesNotMatch(await inside.text(), /data-opens="/);
assert.ok(!closed(await get('/market', mine))); assert.notEqual((await get('/api/v1/me', mine)).status, 503);
assert.equal((await get('/metrics', mine)).status, 404, 'the pass opens nothing private');
console.log('PASS closed site: countdown for everybody, legal pages and health still answer, the private link lets you in');
