// S06-H: every sentence of the interface has a Spanish text, with the same blanks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {ES} from '../app/es';
import {pickLocale,translate,trServer} from '../app/i18n';
const ts=createRequire(import.meta.url)('typescript') as typeof import('typescript');
const app=new URL('../app/',import.meta.url);
/** The same word in both languages, or not a sentence: names, codes, addresses and game terms. */
const SAME=new Set(['float','· HTTP','HTTP','· EUR.','Float','Float ≤','Float {0}','Fade','Zeus x27','Phase 1','Phase 2','Phase 3','Phase 4','Black Pearl','Ruby','Sapphire','Emerald','thin','error','Sticker |','Sticker Slab |','Charm |','StatTrak™','Souvenir','Factory New','Minimal Wear','Field-Tested','Well-Worn','Battle-Scarred','SkinTandem Helper','ST-1A2B3C4D','apps/extension','chrome://extensions','partner=','token=','600px 0px',
 'https://steamcommunity.com','https://steamcommunity.com/tradeoffer/new/?partner=…&token=…','butterfly knife | doppler','m9 bayonet | doppler','karambit | doppler','karambit | tiger tooth','sport gloves | vice']);
/** Moderator screens stay in English for now. */
const STAFF=/^(\{0\} issued to|Sanction|Issue sanction|You decide what fits|Warning: notice|Remove listing|Restrict trading|Days \(|Blocks new offers|Reason shown to)/;
function keys():Map<string,string>{
 const found=new Map<string,string>();
 for(const dir of ['','components/'])for(const f of readdirSync(new URL(dir,app)).filter(f=>/\.tsx?$/.test(f)&&f!=='es.ts')){
  const file=ts.createSourceFile(f,readFileSync(new URL(dir+f,app),'utf8'),ts.ScriptTarget.Latest,true,f.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  const visit=(n:import('typescript').Node)=>{
   if(ts.isCallExpression(n)&&/^(tr|t)$/.test(n.expression.getText(file)))n.arguments[0]?.forEachChild(function deep(c){if(ts.isStringLiteralLike(c)&&n.arguments[0]!.kind===ts.SyntaxKind.ConditionalExpression)found.set(c.text.trim(),dir+f);c.forEachChild(deep)});
   if(ts.isCallExpression(n)&&/^(tr|t)$/.test(n.expression.getText(file))&&n.arguments[0]&&ts.isStringLiteralLike(n.arguments[0]))found.set(n.arguments[0].text.trim(),dir+f);
   n.forEachChild(visit)};
  visit(file);
 }
 return found;
}
test('every tr() sentence is translated',()=>{
 const all=keys();assert.ok(all.size>800,String(all.size));
 assert.deepEqual([...all].filter(([k])=>!(k in ES)&&!SAME.has(k)&&!STAFF.test(k)).map(([k,f])=>f+': '+k),[]);
});
test('translations keep the blanks and no stray spaces',()=>{
 const blanks=(s:string)=>[...new Set(s.match(/\{\d\}/g)??[])].sort().join();
 for(const [en,es] of Object.entries(ES)){assert.equal(blanks(es),blanks(en),en);assert.equal(es,es.trim(),en);assert.equal(en,en.trim(),en);assert.ok(es,en)}
});
test('language: saved choice first, then the browser; blanks are filled once',()=>{
 assert.equal(pickLocale('en',['es-ES']),'en');assert.equal(pickLocale(null,['ca-ES','en']),'es');assert.equal(pickLocale('xx',['fr-FR','es']),'en');assert.equal(pickLocale(undefined),'en');
 assert.equal(translate('es','Waiting for {0}','{0}$&'),'Esperando a {0}$&');
 assert.equal(translate('es',' · unverified'),' · sin verificar','joined sentences keep their spaces');
 assert.equal(translate('es','Not in the dictionary'),'Not in the dictionary');
});
test('API messages: exact, with names inside, and unknown ones untouched',()=>{
 assert.equal(trServer('New offer sent','es'),'Nueva oferta enviada');
 assert.equal(trServer('Ana opened a dispute on your trade. A moderator will review it. The trade status does not change.','es'),'Ana ha abierto una disputa en tu intercambio. La revisará un moderador. El estado del intercambio no cambia.');
 assert.equal(trServer('Too many requests. Try again in 12 s.','es'),'Demasiadas peticiones. Prueba en 12 s.');
 assert.equal(trServer('Something new','es'),'Something new');assert.equal(trServer('New offer sent','en'),'New offer sent');
});
