import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accessoryMarketName,decorationLines,wearPercent} from '../app/accessories';

test('sticker tooltip: name, wear, slot and reference price, like CSFloat',()=>{
 const prices={'Sticker | Counter Logic Gaming (Holo) | MLG Columbus 2016':3856};
 assert.deepEqual(decorationLines({name:'Counter Logic Gaming (Holo) | MLG Columbus 2016',icon:null,slot:0,wear:0},'Sticker',prices),
  ['Sticker | Counter Logic Gaming (Holo) | MLG Columbus 2016','0% wear','Slot 1','Reference price: €38.56']);
 assert.deepEqual(decorationLines({name:'KOI (Holo)',icon:null,slot:3,wear:0.4927},'Sticker',{}),['Sticker | KOI (Holo)','49% wear','Slot 4']);
 assert.deepEqual(decorationLines({name:'Plain',icon:null},'Sticker'),['Sticker | Plain'],'without certificate data: the name only');
});

test('charm tooltip: pattern and price; sticker slabs keep their own label',()=>{
 assert.deepEqual(decorationLines({name:"Lil' Moments",icon:null,pattern:82500},'Charm',{"Charm | Lil' Moments":120}),["Charm | Lil' Moments",'Pattern #82500','Reference price: €1.20']);
 assert.deepEqual(decorationLines({name:'Sticker Slab: KOI (Holo) | Copenhagen 2024',icon:null},'Charm',{'Sticker Slab | KOI (Holo) | Copenhagen 2024':950}),
  ['Sticker Slab: KOI (Holo) | Copenhagen 2024','Reference price: €9.50']);
});

test('market names match migration 018 and wear reads like Steam',()=>{
 assert.equal(accessoryMarketName('Sticker','A | B'),'Sticker | A | B');
 assert.equal(accessoryMarketName('Charm','Sticker Slab: X'),'Sticker Slab | X');
 assert.equal(accessoryMarketName('Charm','Applied charm'),null);
 assert.equal(wearPercent(0),'0% wear');assert.equal(wearPercent(0.004),'0.4% wear');assert.equal(wearPercent(1),'100% wear');
});
