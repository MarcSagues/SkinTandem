import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('S24-D: no screen depends on the 100-listing /listings slice any more',()=>{
 const page=['../app/page.tsx','../app/components/Workspace.tsx'].map(p=>readFileSync(new URL(p,import.meta.url),'utf8')).join('\n');
 assert.doesNotMatch(page,/'\/listings'/,'the app refresh no longer downloads a capped listing slice');
 const lf=readFileSync(new URL('../app/components/LookingFor.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(lf,/market:LFItem\[\]/);
 assert.match(lf,/'\/catalog\?q='/,'skin suggestions come from the API catalog search');
});
