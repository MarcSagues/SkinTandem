// S10-T: listing sheet helpers and per-phase pictures in the skin suggestions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {skinKey,largeImage,floatPercent,similarQuery} from '../app/listing-detail';
import {skinOptions} from '../app/request-target';

test('similar listings ask for the same skin (Doppler phases are separate skins)', () => {
 assert.equal(skinKey('★ StatTrak™ Karambit | Doppler','Phase 2'),'Karambit | Doppler (Phase 2)');
 assert.equal(skinKey('AK-47 | Redline',null),'AK-47 | Redline');
 assert.equal(similarQuery('★ M9 Bayonet | Doppler','Ruby'),'/market?skin=M9+Bayonet+%7C+Doppler+%28Ruby%29&sort=value-low&limit=13');
});

test('large image and float position', () => {
 assert.equal(largeImage('https://community.cloudflare.steamstatic.com/economy/image/abc/256fx256f'),'https://community.cloudflare.steamstatic.com/economy/image/abc/1024fx768f');
 assert.equal(largeImage(null),null);
 assert.equal(floatPercent('0.25'),25);assert.equal(floatPercent(null),null);assert.equal(floatPercent(2),100);
});

test('each phase gets its own icon, never another phase\'s', () => {
 const o=skinOptions([{catalog_key:'m9',title:'★ M9 Bayonet | Doppler',category:'knife',icons:{'Phase 1':'p1','Phase 4':'p4'}}]);
 const by=Object.fromEntries(o.map(x=>[x.phase??'any',x.icon]));
 assert.equal(by['Phase 1'],'p1');assert.equal(by['Phase 4'],'p4');assert.equal(by['Phase 2'],null);assert.equal(by['any'],'p1');
});
