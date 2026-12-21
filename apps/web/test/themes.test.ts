import {test} from 'node:test';
import assert from 'node:assert/strict';
import {themeTokens,contrast,ACCENTS,parseAppearance,resolveMode,type Mode} from '../app/themes';

// Text pairs that carry body or small text must reach WCAG AA (4.5:1) in every mode and accent.
const PAIRS:[string,string][]=[['text','bg'],['text','surface'],['text','surface-2'],['text','surface-3'],['muted','surface'],['muted','surface-2'],['muted','bg'],
 ['soft','surface'],['soft','bg'],['green','surface'],['red','surface'],['amber','surface'],['accent','bg'],['accent','surface'],['accent-text','accent'],['accent-text','accent-strong'],['overlay-fg','overlay-bg']];
test('every theme and accent meets WCAG AA for text',()=>{
 const failures:string[]=[];
 for(const mode of ['dark','light'] as Mode[])for(const {id} of ACCENTS){
  const t=themeTokens(mode,id);
  for(const [fg,bg] of PAIRS){const r=contrast(t[fg]!.slice(0,7),t[bg]!.slice(0,7));if(r<4.5)failures.push(`${mode}/${id}: ${fg} on ${bg} = ${r.toFixed(2)}`)}
 }
 assert.deepEqual(failures,[]);
});
test('the default stays SkinTandem amber on dark, and stored choices are validated',()=>{
 assert.equal(themeTokens('dark','amber').accent,'#ffb84c');
 assert.deepEqual(parseAppearance(null),{mode:'dark',accent:'amber'});
 assert.deepEqual(parseAppearance('{"mode":"light","accent":"violet"}'),{mode:'light',accent:'violet'});
 assert.deepEqual(parseAppearance('{"mode":"neon","accent":"pink"}'),{mode:'dark',accent:'amber'});
 assert.equal(resolveMode('system',true),'light');assert.equal(resolveMode('system',false),'dark');
});
