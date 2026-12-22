// S06-J: what a visitor sees before signing in, and "sign out everywhere".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
const origin = 'http://127.0.0.1:3000';

test('visitors see listed skins and never who has them; sign out everywhere closes every session', async () => {
  const { app, close } = await makeApp(await testConfig());
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl() + '/api/v1';
    const res = await fetch(url + '/public/listings');
    assert.equal(res.status, 200);
    const data = await res.json() as { total: number; items: Record<string, unknown>[] };
    assert.equal(data.total, 4);
    assert.equal(new Set(data.items.map(x => x.title)).size, data.items.length);
    assert.deepEqual(Object.keys(data.items[0]!).sort(), ['catalog_key', 'category', 'icon_path', 'phase', 'price_minor', 'rarity_color', 'title', 'wear']);
    assert.equal((await fetch(url + '/market')).status, 401, 'the rest still needs a session');
    const login = async (actor: string) => {
      const r = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ actor }) });
      const { csrfToken } = await r.json() as { csrfToken: string };
      return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'x-csrf-token': csrfToken, origin };
    };
    const phone = await login('alice'), laptop = await login('alice'), bob = await login('bob');
    const me = async (h: Record<string, string>) => (await fetch(url + '/me', { headers: h })).status;
    assert.deepEqual([await me(phone), await me(laptop)], [200, 200]);
    assert.equal((await fetch(url + '/auth/logout-all', { method: 'POST', headers: phone })).status, 200);
    assert.deepEqual([await me(phone), await me(laptop), await me(bob)], [401, 401, 200]);
  } finally { await close(); }
});
