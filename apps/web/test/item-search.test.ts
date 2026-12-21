import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fuzzyMatches} from '../app/item-search';

test('AK-47 search with or without a hyphen, including a named finish',()=>{
 const title='AK-47 | B the Monster rifle FT';
 for(const query of ['monster','AK B the Monster','ak-47','ak 47','ak47','ak47 b the monster','AK47 | Monster']){
  assert.ok(fuzzyMatches(title,query),query);
 }
 assert.equal(fuzzyMatches(title,'ak47 vulcan'),false);
 assert.equal(fuzzyMatches('M4A1-S | Printstream','ak47'),false);
 assert.ok(fuzzyMatches('M9 Bayonet | Doppler','dopler'));
});
