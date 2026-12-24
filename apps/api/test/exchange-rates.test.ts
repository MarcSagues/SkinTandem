// S25-B: the ECB file, read strictly; an outage never breaks prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_RATES, ExchangeRates, parseEcb } from '../src/exchange-rates.ts';
const xml = (date = '2026-12-23', usd = '1.0707') => `<?xml version="1.0"?><gesmes:Envelope><Cube><Cube time='${date}'><Cube currency='USD' rate='${usd}'/>${['JPY', 'CZK', 'DKK', 'GBP', 'HUF', 'PLN', 'RON', 'SEK', 'CHF', 'NOK'].map((c, i) => `<Cube currency='${c}' rate='${i + 1}.5'/>`).join('')}</Cube></Cube></gesmes:Envelope>`;
test('reads date and rates; refuses anything else', () => {
  const r = parseEcb(xml())!;
  assert.deepEqual([r.date, r.rates.USD, Object.keys(r.rates).length], ['2026-12-23', 1.0707, 11]);
  for (const bad of ['', '<html>error</html>', xml('soon'), xml().replace("currency='USD'", "currency='XXX'"), "<Cube time='2026-12-23'><Cube currency='USD' rate='1.07'/>"]) assert.equal(parseEcb(bad), null);
});
test('asks a few times a day at most, keeps the last table during an outage', async () => {
  let clock = 0, calls = 0, answer = async () => xml();
  const r = new ExchangeRates(() => { calls++; return answer(); }, null, undefined, () => clock);
  await Promise.all([r.current(), r.current()]); await r.current();
  assert.equal(calls, 1);
  clock += 7 * 3_600_000; answer = async () => { throw new Error('down'); };
  assert.equal((await r.current())!.date, '2026-12-23'); await new Promise(f => setImmediate(f)); await r.current();
  assert.equal(calls, 2, 'not again at once');
  clock += 16 * 60_000; answer = async () => xml('2026-12-24'); await r.current(); await new Promise(f => setImmediate(f));
  assert.equal((await r.current())!.date, '2026-12-24');
});
test('with no table at all it says so, and the demo never calls anyone', async () => {
  assert.equal(await new ExchangeRates(async () => 'x').current(), null);
  assert.equal((await new ExchangeRates(null, DEMO_RATES).current())!.rates.USD, 1.07);
});
