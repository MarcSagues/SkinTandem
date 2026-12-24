import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceOf} from '../app/arrival';
test('the source of a visit: the link first, then who links here, never anything personal',()=>{
 const s=(q:string,r='')=>sourceOf(q,r,'skintandem.com');
 assert.equal(s('?utm_source=X&utm_campaign=Launch Day!'),'x.launch-day');assert.equal(s('?ref=discord'),'discord');assert.equal(s('?utm_source=x.launch-day'),'x.launch-day','survives the link to the Market');
 assert.equal(s('','https://t.co/abc'),'x');assert.equal(s('','https://www.reddit.com/r/x?user=me'),'reddit');assert.equal(s('','https://www.google.es/search?q=a'),'search');
 assert.equal(s('','https://skintandem.com/market'),'direct');assert.equal(s('','https://notreddit.com/'),'other-site');assert.equal(s(''),'direct');assert.match(s('?utm_source='+'ñ'.repeat(99)+'a'.repeat(99)),/^[a-z0-9_.-]{1,40}$/);
});
