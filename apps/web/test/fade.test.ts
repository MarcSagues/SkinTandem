import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fadeFor,fadeFinish,fadeLabel} from '../app/fade';
import {itemDetailText} from '../app/api-types';

// Golden values from chescos/csgo-fade-percentage-calculator 2.0.0 (the port matched all 34,034 values).
const near=(a:number|undefined,b:number)=>assert.ok(a!==undefined&&Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);

test('Fade percentage and ranking match the reference calculator',()=>{
 near(fadeFor('★ Karambit | Fade (Factory New)',763)?.percentage,80);          // reversed weapon: 763 is the worst
 near(fadeFor('★ M9 Bayonet | Fade (Factory New)',763)?.percentage,100);
 assert.equal(fadeFor('★ M9 Bayonet | Fade (Factory New)',763)?.ranking,1);
 near(fadeFor('M4A1-S | Fade (Factory New)',436)?.percentage,98.01562743154444);  // own x/rotation config
 assert.equal(fadeFor('M4A1-S | Fade',436)?.ranking,100);
 near(fadeFor('MP7 | Fade (Field-Tested)',298)?.percentage,93.50636477456942);     // own config, reversed
 assert.equal(fadeFor('MAC-10 | Amber Fade (Factory New)',0)?.finish,'Amber Fade');
 assert.equal(fadeFor('SSG 08 | Acid Fade (Field-Tested)',0)?.finish,'Acid Fade');
 for(const seed of [0,1000])assert.ok(fadeFor('★ Talon Knife | Fade (Factory New)',seed)!.percentage>=80);
});

test('only real Fade finishes, with a valid seed',()=>{
 assert.deepEqual(fadeFinish('★ StatTrak™ Butterfly Knife | Fade (Minimal Wear)'),{finish:'Fade',weapon:'Butterfly Knife'});
 assert.deepEqual(fadeFinish('Souvenir MAC-10 | Amber Fade (Factory New)'),{finish:'Amber Fade',weapon:'MAC-10'});
 for(const title of ['★ Karambit | Marble Fade (Factory New)','★ Specialist Gloves | Fade (Field-Tested)','AK-47 | Fade (Factory New)','AUG | Fade (Factory New)','MP7 | Fade Away','M4A1-S | Fade (Brand New)'])
  assert.equal(fadeFinish(title),null,title);
 for(const seed of [null,undefined,-1,1001,1.5,Number.NaN])assert.equal(fadeFor('M4A1-S | Fade',seed as number),null);
});

test('item details show the Fade %, or say it is unavailable without a seed',()=>{
 assert.equal(fadeLabel('M4A1-S | Fade',436),'Fade 98.0%');
 assert.equal(fadeLabel('★ M9 Bayonet | Fade',763),'Fade 100.0%');
 assert.equal(fadeLabel('★ M9 Bayonet | Fade',575),'Fade 99.9%');            // rounded down, never shown as 100
 assert.equal(fadeLabel('M4A1-S | Fade',null),'Fade % unavailable');
 assert.equal(fadeLabel('AK-47 | Redline',12),null);
 assert.equal(fadeLabel(undefined,12),null);
 assert.equal(itemDetailText({title:'MP7 | Fade',wear:'FT',paint_seed:298}),'FT · Pattern #298 · Fade 93.5%');
 assert.equal(itemDetailText({title:'AK-47 | Redline',wear:'FT',paint_seed:298}),'FT · Pattern #298');
});

test('S10-I: the card badge shows the Fade % in its finish colour, rounded down, only when known',async()=>{
 const {fadeBadge}=await import('../app/fade');
 assert.deepEqual(fadeBadge('M4A1-S | Fade (Factory New)',436),{value:'98.0',tone:'fade',label:'Fade 98.0%',title:'Fade 98.0% · pattern #436 ranks 100 of 1,001 for this weapon'});
 assert.equal(fadeBadge('MAC-10 | Amber Fade (Factory New)',0)?.tone,'amber');
 assert.equal(fadeBadge('M4A1-S | Fade',null),null,'no seed: no badge');
 assert.equal(fadeBadge('AK-47 | Redline (Field-Tested)',436),null);
 assert.equal(fadeBadge(undefined,436),null);
});
