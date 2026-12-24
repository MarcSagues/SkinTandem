// S25-B: other currencies are only for showing and typing; everything else stays in euro cents.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {currency,currencyOrder,formatter,fromEuroCents,money,readSaved,toEuroCents} from '../app/currency';
const now=Date.parse('2026-12-24T12:00:00Z'),ok={code:'USD',rate:1.07,date:'2026-12-23',at:now-3_600_000};
test('euros unless a valid, recent choice is saved',()=>{
 assert.equal(currency,'EUR');assert.equal(money(123456),'€1,234.56');
 assert.equal(readSaved(JSON.stringify(ok),now)?.code,'USD');
 for(const bad of [null,'','{','{}',JSON.stringify({...ok,rate:0}),JSON.stringify({...ok,rate:'1'}),JSON.stringify({...ok,code:'usd'}),JSON.stringify({...ok,at:now-11*86_400_000})])assert.equal(readSaved(bad,now),null,String(bad));
});
test('shows and reads amounts in the chosen currency',()=>{
 assert.match(formatter('USD',1.07)(10_000),/107\.00/);assert.match(formatter('JPY',173)(10_000),/17,300$/,'yen have no decimals');
 assert.equal(toEuroCents('107',1.07),10_000);assert.equal(toEuroCents(' 2,5 ',1),250);assert.equal(toEuroCents('',1.07),null);assert.equal(toEuroCents('abc',1),undefined);assert.equal(toEuroCents('-3',1),undefined);
 for(const c of [1,199,10_001,999_999])assert.ok(Math.abs(toEuroCents(fromEuroCents(c,1.07),1.07)!-c)<=1);
 assert.deepEqual(currencyOrder(['ZAR','USD','AUD','HUF']),['EUR','USD','AUD','HUF','ZAR']);
});
test('no screen writes euros by hand any more',()=>{
 const dir=new URL('../app/components/',import.meta.url);
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.tsx')))assert.doesNotMatch(readFileSync(new URL(f,dir),'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g,''),/€|currency:'EUR'/,f);
});
