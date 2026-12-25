import { test } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ORIGIN, createRequester, runSmoke } from './staging-smoke.mjs';

const reply = (status, data, headers = {}) => ({ status, body: typeof data === 'string' ? data : JSON.stringify(data), headers });
const state = 'A'.repeat(43);
const location = 'https://steamcommunity.com/openid/login?' + new URLSearchParams({
  'openid.mode': 'checkid_setup', 'openid.realm': ORIGIN + '/',
  'openid.return_to': ORIGIN + '/api/v1/auth/steam/callback?state=' + state
});
const binding = 'skintandem_steam_binding=fixture; Path=/api/v1/auth/steam; HttpOnly; Secure; SameSite=Lax';
const responses = {
  '/api/v1/health/ready': reply(200,{ status:'ready', schema:'034_human_review_and_consent', steamVerification:false }),
  '/': reply(200,'<html><body>SkinTandem</body></html>', {
    'content-type':'text/html', 'x-content-type-options':'nosniff', 'x-frame-options':'DENY'
  }),
  '/api/v1/auth/capabilities': reply(200,{ mode:'steam',demoSignIn:false,steamSignIn:{available:true,startPath:'/api/v1/auth/steam/start'} }),
  '/api/v1/auth/demo': reply(403,{error:'DEMO_DISABLED'}),
  '/api/v1/auth/session': reply(401,{}),
  '/api/v1/me/inventory': reply(401,{}),
  '/metrics': reply(404,''), '/docs': reply(404,''), '/docs-json': reply(404,''), '/docs-yaml': reply(404,''),
  '/api/v1/auth/steam/start': reply(303,'',{ location, 'set-cookie':[binding], 'cache-control':'no-store' }),
};
const fake = (overrides = {}) => async (path, opts) => {
  if (path === '/api/v1/auth/demo') assert.equal(opts.method, 'POST');
  const response = overrides[path] ?? responses[path];
  assert.ok(response, 'unexpected request path');
  return response;
};
const options = { report: () => {} };

test('valid local staging contract passes, no redirect is followed', async () => {
  const calls = [];
  await runSmoke(async (...args) => { calls.push(args[0]); return fake()(...args); }, options);
  assert.deepEqual(calls, Object.keys(responses));
});
test('stale migration or unexpected Steam verification fails closed', async () => {
  await assert.rejects(runSmoke(fake({'/api/v1/health/ready':reply(200,{status:'ready',schema:'old',steamVerification:false})}),options), /Unexpected schema/);
  await assert.rejects(runSmoke(fake({'/api/v1/health/ready':reply(200,{status:'ready',schema:'034_human_review_and_consent',steamVerification:true})}),options), /Unexpected schema/);
});
test('demo mode, anonymous inventory or exposed private routes fail closed', async () => {
  await assert.rejects(runSmoke(fake({'/api/v1/auth/demo':reply(200,{})}),options),/Demo login/);
  await assert.rejects(runSmoke(fake({'/api/v1/me/inventory':reply(200,[])}),options),/Anonymous inventory/);
  await assert.rejects(runSmoke(fake({'/docs-json':reply(200,{})}),options),/Private gateway/);
});
test('incorrect destination, realm, callback and missing secure attributes are rejected', async () => {
  const redirect = (url, cookie = binding) => reply(303,'',{location:url,'set-cookie':[cookie],'cache-control':'no-store'});
  for (const url of [
    location.replace('steamcommunity.com','example.test'),
    location.replace(encodeURIComponent(ORIGIN + '/'),encodeURIComponent('https://other.test/')),
    location.replace('%2Fcallback%3F','%2Fwrong%3F')
  ]) await assert.rejects(runSmoke(fake({'/api/v1/auth/steam/start':redirect(url)}),options),/OpenID target/);
  for (const cookie of [binding.replace('; Secure',''), binding.replace('SameSite=Lax','SameSite=None'),binding + '; Domain=lvh.me']) {
    await assert.rejects(runSmoke(fake({'/api/v1/auth/steam/start':redirect(location,cookie)}),options),/Unsafe Steam binding/);
  }
});
test('requester refuses nonlocal network targets and missing CA', () => {
  assert.throws(() => createRequester({target:'steamcommunity.com',ca:'fixture'}),/local/);
  assert.throws(() => createRequester({target:'caddy'}),/certificate/);
});
test('actual loopback TLS validates CA and hostname, sends expected Host, never follows redirects', async t => {
  const dir = await mkdtemp(join(tmpdir(),'skintandem-staging-'));
  let server;
  try {
    try {
      execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
        '-subj','/CN=skintandem-staging.lvh.me','-addext','subjectAltName=DNS:skintandem-staging.lvh.me',
        '-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
    } catch (error) {
      if (error.code === 'ENOENT') { t.skip('OpenSSL not installed'); return; }
      throw error;
    }
    const key = await readFile(join(dir,'key.pem'));
    const cert = await readFile(join(dir,'cert.pem'));
    const calls = [];
    server = https.createServer({key,cert},(req,res) => {
      calls.push(req.url);
      if (req.headers.host !== new URL(ORIGIN).hostname || req.headers.origin !== ORIGIN) { res.writeHead(400); res.end(); return; }
      req.resume();
      const fixture = responses[req.url];
      if (!fixture) { res.writeHead(500); res.end(); return; }
      res.writeHead(fixture.status,fixture.headers);
      res.end(fixture.body);
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    const request = createRequester({target:'127.0.0.1',port:server.address().port,ca:cert});
    await runSmoke(request,options);
    assert.deepEqual(calls,Object.keys(responses));
    const untrusted = createRequester({target:'127.0.0.1',port:server.address().port,ca:'not a trusted certificate'});
    await assert.rejects(untrusted('/'));
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(dir,{recursive:true,force:true});
  }
});

test('the smoke expects the newest migration', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const newest = (await readdir(new URL('../infra/db/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort().at(-1).replace('.sql', '');
  assert.ok((await readFile(new URL('./staging-smoke.mjs', import.meta.url), 'utf8')).includes(`'${newest}'`), newest);
});
