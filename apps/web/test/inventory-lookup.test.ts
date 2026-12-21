import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lookupMessage} from '../app/inventory-lookup';

test('a missing title describes import history without claiming an outcome',()=>{
 assert.match(lookupMessage({match:'NONE',sync:'NO_SYNC'}),/No successful/);
 assert.match(lookupMessage({match:'CURRENT',sync:'OK'}),/Clear filters/);
 assert.match(lookupMessage({match:'PREVIOUS',sync:'OK'}),/imported earlier/);
 assert.match(lookupMessage({match:'NONE',sync:'OK'}),/No import record/);
 for(const match of ['NONE','PREVIOUS','CURRENT'] as const){
  const msg=lookupMessage({match,sync:'CHECK_SYNC'});
  assert.match(msg,/latest sync did not finish/);
  assert.doesNotMatch(msg,/declined|reversed|sold|withdrawn|traded away/i);
 }
});
