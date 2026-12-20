import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nameOf,rememberName} from '../app/api-types';
test('names: demo IDs keep their capitalized form, real opaque IDs never become a name, API names win',()=>{
 assert.equal(nameOf('alice'),'Alice');
 assert.equal(nameOf('mod2'),'Riley (moderator)');
 assert.equal(nameOf('5f0c1d2e-9b7a-4c41-8f55-2a4e2c7d9b10'),'Trader');
 rememberName('5f0c1d2e-9b7a-4c41-8f55-2a4e2c7d9b10','Steam user 0001');
 assert.equal(nameOf('5f0c1d2e-9b7a-4c41-8f55-2a4e2c7d9b10'),'Steam user 0001');
 rememberName('ignored',null);assert.equal(nameOf('ignored'),'Ignored');
});
