// S26-W: what people type on a phone keyboard in Spain is what is saved.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePercent} from '../app/percent';
import {toEuroCents} from '../app/currency';
test('percentages accept the comma and refuse what is not a number',()=>{
 for(const [text,n] of [['8,5',8.5],['8.5',8.5],[' 12 ',12],['-10',-10],['−10',-10],['0',0]] as const)assert.equal(parsePercent(text),n,text);
 for(const text of ['','abc','1e3','8,5,5','12.345','--1'])assert.ok(Number.isNaN(parsePercent(text)),text);
});
test('amounts with thousands, in both notations',()=>{
 for(const [text,cents] of [['1.200,50',120050],['1,200.50',120050],['1.200',120000],['1 200',120000],['1.234.567',123456700],['1200,5',120050],['12,50',1250],['0,05',5]] as const)assert.equal(toEuroCents(text,1),cents,text);
 for(const text of ['abc','0.123','12,3456','-5','1.20.300'])assert.equal(toEuroCents(text,1),undefined,text);
});
test('saying you have your skins asks first when nobody has seen the offer on Steam',()=>{
 const src=readFileSync(new URL('../app/components/HandedPanel.tsx',import.meta.url),'utf8');
 assert.equal(src.match(/setClaiming\(true\)\}>\{tr\('I already have my skins'\)\}/g)?.length,2);
 const page=['EditListing','Settings'].map(f=>readFileSync(new URL('../app/components/'+f+'.tsx',import.meta.url),'utf8')).join('');assert.doesNotMatch(page,/type="number"/,'a number field loses the comma in some browsers');
});
