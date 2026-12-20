// The Markdown board is the only hand-maintained source. Read-only and offline.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const read=file=>readFileSync(new URL('../docs/product/'+file,import.meta.url),'utf8');
const parents=new Set(JSON.parse(read('backlog.json')).tickets.map(t=>t.id));
const rows=new Map(),roles=['Codex','Claude'];
const role=process.argv[2];
if(role&&!roles.includes(role))throw Error('Use node scripts/work.mjs [Claude|Codex]');
for(const line of read('COORDINATION.md').split(/\r?\n/).filter(l=>l.startsWith('| S'))){
 const cells=line.split('|').slice(1,-1).map(x=>x.trim());
 const [id,priority,status,owner,deps,paths,goal]=cells;
 if(cells.length!==7||cells.some(c=>!c)||!/^S\d\d-[A-Z]+$/.test(id)||!parents.has(id.split('-')[0])||rows.has(id)||
  !/^P[012]$/.test(priority)||!roles.includes(owner)||!['READY','ACTIVE','REVIEW','VERIFY','WAIT','BLOCKED','DONE'].includes(status))
  throw Error('Invalid or duplicate task: '+line);
 rows.set(id,{id,priority,status,owner,deps:deps==='-'?[]:deps.split(', '),paths:paths.split(', '),goal});
}
if(!rows.size)throw Error('No tasks found');
const seen=new Set(),pending=new Set();
function check(id){
 if(seen.has(id))return;
 if(!rows.has(id)||pending.has(id))throw Error('Unknown or cyclic dependency: '+id);
 pending.add(id);
 const task=rows.get(id);
 task.deps.forEach(check);
 if(['ACTIVE','READY','REVIEW','VERIFY','DONE'].includes(task.status)&&task.deps.some(d=>rows.get(d).status!=='DONE'))
  throw Error('Unmet dependencies for '+id);
 pending.delete(id);seen.add(id);
}
for(const id of rows.keys())check(id);
const active=[...rows.values()].filter(t=>t.status==='ACTIVE');
const overlaps=(a,b)=>a===b||a.startsWith(b+'/')||b.startsWith(a+'/');
for(const [i,t] of active.entries())for(const other of active.slice(i+1)){
 const paths=other.paths.map(x=>x.replace(/\/$/,''));
 if(t.paths.some(x=>paths.some(y=>overlaps(x.replace(/\/$/,''),y))))throw Error('Shared edit: '+t.id+' / '+other.id);
}
let refs=[];
try{
 refs=execFileSync('git',['branch','-r','--format=%(refname:short)','--list','origin/work/*'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).split(/\r?\n/);
}catch{}
console.log('SkinTandem · Antes de reservar, actualiza origin y revisa las PR. Las ramas mostradas son las de tu copia local.');
for(const t of rows.values()){
 if(role&&t.owner!==role&&t.status!=='REVIEW')continue;
 const missing=t.deps.filter(id=>rows.get(id).status!=='DONE');
 const state=t.status==='WAIT'&&!missing.length?'REVISAR PARA DESBLOQUEAR':t.status;
 console.log([t.priority,t.id,state,t.owner,refs.includes('origin/work/'+t.id)?'RAMA EXISTENTE':'',missing.length?'Depende de '+missing.join(', '):'',t.goal].filter(Boolean).join(' · '));
}
