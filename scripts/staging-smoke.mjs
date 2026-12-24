/** A local HTTPS smoke test. Never follows a redirect or accesses Steam. */
import assert from 'node:assert/strict';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export const ORIGIN = 'https://skintandem-staging.lvh.me';
const callback = ORIGIN + '/api/v1/auth/steam/callback';
const hostname = new URL(ORIGIN).hostname;

export function createRequester({ target = 'caddy', port = 443, ca }) {
  // The target may be a loopback fixture during tests, or the Compose service.
  if (!['caddy', '127.0.0.1'].includes(target)) throw new Error('Smoke target must be local');
  if (!ca) throw new Error('The local CA certificate is required');
  return (path, { method = 'GET', body } = {}) => new Promise((resolve, reject) => {
    if (!path.startsWith('/') || path.startsWith('//')) return reject(new Error('Invalid local path'));
    const req = https.request({
      hostname: target, port, path, method, ca, servername: hostname,
      rejectUnauthorized: true,
      headers: { Host: hostname, Origin: ORIGIN, ...(body ? {
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body)
      } : {}) },
    }, res => {
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) { res.destroy(new Error('Response too large')); return; }
        chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve({
        status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8')
      }));
    });
    req.setTimeout(8000, () => req.destroy(new Error('Local request timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

// Do not use assertions that echo potentially sensitive cookies, state, or response bodies.
function check(condition, message) { if (!condition) throw new Error(message); }
function json(response, label) {
  try { return JSON.parse(response.body); }
  catch { throw new Error(label + ' did not return valid JSON'); }
}
export async function runSmoke(request, { report = console.log } = {}) {
  const ready = await request('/api/v1/health/ready');
  check(ready.status === 200, 'API not ready');
  const health = json(ready, 'Readiness');
  check(health.status === 'ready' && health.schema === '031_push_and_penalty_records' && health.steamVerification === false,
    'Unexpected schema or offer-verification capability');
  report('PASS database schema and readiness');

  const web = await request('/');
  check(web.status === 200 && /text\/html/i.test(web.headers['content-type'] ?? '') && /<html/i.test(web.body),
    'Web did not return an HTML page');
  check(web.headers['x-content-type-options'] === 'nosniff' && web.headers['x-frame-options'] === 'DENY',
    'Missing HTTPS gateway security headers');
  report('PASS web gateway');

  const capResponse = await request('/api/v1/auth/capabilities');
  const cap = json(capResponse, 'Capabilities');
  check(capResponse.status === 200 && cap.mode === 'steam' && cap.demoSignIn === false &&
    cap.steamSignIn?.available === true && cap.steamSignIn?.startPath === '/api/v1/auth/steam/start',
    'Unexpected sign-in capabilities');
  const demo = await request('/api/v1/auth/demo', { method: 'POST', body: '{"actor":"alice"}' });
  check(demo.status === 403 && json(demo, 'Demo login').error === 'DEMO_DISABLED' && !demo.headers['set-cookie'],
    'Demo login was not safely rejected');
  check((await request('/api/v1/auth/session')).status === 401, 'Anonymous session was not rejected');
  check((await request('/api/v1/me/inventory')).status === 401, 'Anonymous inventory was not rejected');
  report('PASS Steam mode, demo disabled, authenticated inventory');

  for (const path of ['/metrics', '/docs', '/docs-json', '/docs-yaml']) {
    check((await request(path)).status === 404, 'Private gateway route exposed: ' + path);
  }
  report('PASS private routes blocked');

  const start = await request('/api/v1/auth/steam/start');
  check(start.status === 303 && typeof start.headers.location === 'string', 'Steam start did not return the expected redirect');
  let location, returnTo;
  try {
    location = new URL(start.headers.location);
    returnTo = new URL(location.searchParams.get('openid.return_to'));
  } catch { throw new Error('Malformed OpenID redirect'); }
  check(location.origin === 'https://steamcommunity.com' && location.pathname === '/openid/login' &&
    !location.username && !location.password && !location.hash &&
    location.searchParams.get('openid.mode') === 'checkid_setup' &&
    location.searchParams.get('openid.realm') === ORIGIN + '/' &&
    returnTo.origin + returnTo.pathname === callback &&
    /^\?state=[A-Za-z0-9_-]{43}$/.test(returnTo.search) && !returnTo.hash,
    'OpenID target, realm or callback mismatch');
  const cookies = start.headers['set-cookie'] ?? [];
  const binding = cookies.find(cookie => cookie.startsWith('skintandem_steam_binding='));
  check(cookies.length === 1 && binding && /;\s*Secure(?:;|$)/i.test(binding) &&
    /;\s*HttpOnly(?:;|$)/i.test(binding) && /;\s*SameSite=Lax(?:;|$)/i.test(binding) &&
    /;\s*Path=\/api\/v1\/auth\/steam(?:;|$)/i.test(binding) &&
    !/;\s*Domain=/i.test(binding), 'Unsafe Steam binding cookie');
  check(/no-store/i.test(start.headers['cache-control'] ?? ''), 'OpenID response must not be cached');
  report('PASS Steam redirect and binding cookie (redirect not followed)');
}

async function main() {
  const ca = await readFile(process.env.STAGING_SMOKE_CA ?? '/checks/root.crt');
  const request = createRequester({ ca, target: process.env.STAGING_SMOKE_TARGET ?? 'caddy' });
  // Wait for Caddy and the web process without repeatedly creating login challenges.
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const [api, web] = await Promise.all([request('/api/v1/health/ready'), request('/')]);
      if (api.status === 200 && web.status === 200) { ready = true; break; }
    } catch { /* transient startup failure */ }
    await sleep(2000);
  }
  assert.ok(ready, 'Staging HTTPS did not become ready; inspect Caddy/web/API logs');
  await runSmoke(request);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error('STAGING SMOKE FAILED:', error.message);
    process.exitCode = 1;
  });
}
