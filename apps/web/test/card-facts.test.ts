import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cardFacts} from '../app/card-facts';

test('S10-G: a card shows one line of facts',()=>{
 assert.deepEqual(cardFacts({title:'AWP | Chromatic Aberration',category:'sniper',float:0.23269521,paint_seed:372}),{left:'0.23269521',right:'#372'});
 assert.deepEqual(cardFacts({title:'M4A1-S | Fade',category:'rifle',float:0.03221105,paint_seed:436}),{left:'0.03221105',right:'#436'});
 assert.deepEqual(cardFacts({title:'★ M9 Bayonet | Doppler',category:'knife',float:0.01,phase:'Phase 2',paint_seed:743}),{left:'0.01000000',right:'#743'},'the phase is under the name');
 assert.deepEqual(cardFacts({title:'★ Karambit | Doppler',category:'knife',float:null,paint_seed:null}),{left:'Float unavailable',right:'Phase unknown'});
 assert.deepEqual(cardFacts({title:'Sealed Graffiti | Bling (Wire Blue)',category:'graffiti'}),{left:'Graffiti',right:''});
 assert.deepEqual(cardFacts({title:'M4A1-S | Fade',category:'rifle',float:0.03}),{left:'0.03000000',right:''},'no seed: no "unavailable" noise on the card');
});
