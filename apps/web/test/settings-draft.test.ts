// S26-AF: what counts as a change in Settings, and what cannot be saved.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pending,wrong,type Saved} from '../app/settings-draft';
import {toEuroCents} from '../app/currency';
const saved:Saved={visible:false,steamProfile:true,push:false,heatmaps:false,alerts:true,auto:true,autoMin:150,margin:8,discount:null,mode:'dark',accent:'amber',locale:'es',currency:'EUR'};
const cents=(t:string)=>toEuroCents(t,1);
test('only what ends up different is a change',()=>{
 assert.deepEqual(pending(saved,{},cents),[]);
 assert.deepEqual(pending(saved,{visible:true,mode:'light'},cents),['visible','mode']);
 assert.deepEqual(pending(saved,{visible:false,margin:'8,00',discount:' ',autoMin:'1,5',mode:'dark'},cents),[],'typed another way, or put back');
 assert.deepEqual(pending(saved,{margin:'',discount:'0',autoMin:''},cents),['margin','discount','autoMin']);
});
test('the minimum counts only while listing by itself is on',()=>{
 assert.deepEqual(pending(saved,{auto:false,autoMin:'abc'},cents),['auto']);
 assert.deepEqual(pending({...saved,auto:false},{autoMin:'9'},cents),[]);
 assert.deepEqual(pending({...saved,auto:false},{auto:true,autoMin:'9'},cents),['auto','autoMin']);
});
test('amounts out of range are not sent',()=>{
 for(const [e,field] of [[{margin:''},'margin'],[{margin:'501'},'margin'],[{margin:'-91'},'margin'],[{discount:'96'},'discount'],[{discount:'-1'},'discount'],[{discount:'x'},'discount'],[{autoMin:'x'},'autoMin'],[{margin:'-90',discount:'95',autoMin:'0'},null],[{discount:''},null]] as const)assert.equal(wrong(pending(saved,e,cents),e,cents),field,JSON.stringify(e));
});
