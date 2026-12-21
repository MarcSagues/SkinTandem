// S07-G: the web Docker image contains only apps/web (infra/deploy/web.Dockerfile) and `next build` typechecks
// every file here, tests included. An import that leaves apps/web passes CI (full repo) but breaks staging.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join,resolve,dirname,relative} from 'node:path';

const root=resolve(__dirname,'..');
function files(dir:string):string[]{
 return readdirSync(dir).flatMap(name=>{
  if(name==='node_modules'||name==='.next')return [];
  const path=join(dir,name);
  return statSync(path).isDirectory()?files(path):/\.(tsx?|mjs|js)$/.test(name)?[path]:[];
 });
}
test('no file in apps/web imports anything outside apps/web',()=>{
 const escapes=files(root).flatMap(file=>[...readFileSync(file,'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)]
  .map(m=>m[1]!).filter(spec=>relative(root,resolve(dirname(file),spec)).startsWith('..')).map(spec=>relative(root,file)+' → '+spec));
 assert.deepEqual(escapes,[]);
});
