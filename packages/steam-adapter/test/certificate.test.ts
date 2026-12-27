import {test} from 'node:test';
import assert from 'node:assert/strict';
import {anonymousCertificate,decodeCertificate,certificateFinish} from '../src/certificate.ts';
import {parseInventoryPage} from '../src/inventory.ts';

// Synthetic certificates only (fictional item ids). Real ones stay out of Git (S07-C handoff).
const varint=(n:number)=>{const out:number[]=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;out.push(b)}while(n);return out};
const f32=(v:number)=>{const b=new Uint8Array(4);new DataView(b.buffer).setFloat32(0,v,true);return [...b]};
const bits=(v:number)=>{const d=new DataView(new ArrayBuffer(4));d.setFloat32(0,v,true);return d.getUint32(0,true)};
const vfield=(f:number,n:number)=>[...varint(f*8),...varint(n)];
const ffield=(f:number,v:number)=>[...varint(f*8+5),...f32(v)];
const bfield=(f:number,b:number[])=>[...varint(f*8+2),...varint(b.length),...b];
const deco=(slot:number,id:number,extra:number[]=[])=>[...vfield(1,slot),...vfield(2,id),...extra];
// Byte 0 is the XOR key (0x00 after XOR); the 4-byte trailer is opaque.
const cert=(proto:number[],key=0x5a)=>[0,...proto,0xde,0xad,0xbe,0xef].map(b=>(b^key).toString(16).padStart(2,'0')).join('').toUpperCase();
const m9=(over:{paint?:number;seed?:number;wear?:number}={})=>[...vfield(2,10000000001),...vfield(3,508),...vfield(4,over.paint??419),...vfield(5,6),...vfield(6,3),...vfield(7,bits(over.wear??0.0123)),...vfield(8,over.seed??743),...vfield(13,119),...vfield(14,8)];

test('decodes a masked certificate: finish, seed, float, sticker slots and charm offsets',()=>{
 const proto=[...m9(),...bfield(12,deco(0,7340)),...bfield(12,deco(3,11326,ffield(3,0.5))),...bfield(20,deco(0,37,[...ffield(7,24.5),...ffield(8,0.25)]))];
 const c=decodeCertificate(cert(proto))!;
 assert.equal(c.defIndex,508);assert.equal(c.paintIndex,419);assert.equal(c.paintSeed,743);
 assert.equal(c.paintWear,Math.fround(0.0123));
 assert.deepEqual(c.stickers,[{slot:0,id:7340,wear:null,offsetX:null,offsetY:null,rotation:null,pattern:null},{slot:3,id:11326,wear:0.5,offsetX:null,offsetY:null,rotation:null,pattern:null}]);
 assert.deepEqual(c.keychains,[{slot:0,id:37,wear:null,offsetX:24.5,offsetY:0.25,rotation:null,pattern:null}]);
 // Any XOR key gives the same result; lower-case hex is accepted.
 assert.deepEqual(decodeCertificate(cert(proto,0x00)),c);
 assert.deepEqual(decodeCertificate(cert(proto,0xc3).toLowerCase()),c);
});

test('malformed or out-of-bounds certificates are unknown, never partially trusted',()=>{
 const good=cert(m9());
 for(const bad of [null,12,'',good.slice(1),good+'G1','00','0011223344'.repeat(500),
   cert([...m9(),0x80]),                                 // truncated varint
   cert([...m9(),...varint(9*8+3)]),                    // group wire type
   cert([...m9(),...vfield(4,420)]),                    // duplicate paint index
   cert(m9({seed:1001})),                               // seed outside 0..1000
   cert(m9({wear:1.5})),                                // float outside 0..1
   cert([...m9(),...Array.from({length:9},(_,i)=>bfield(12,deco(i,1))).flat()]), // too many stickers
   cert([...m9(),...bfield(12,[...vfield(1,0)])]),      // sticker without id
   cert([...m9(),...bfield(20,[0xff])])])               // broken charm message
  assert.equal(decodeCertificate(bad),null,String(bad).slice(0,40));
});

test('a Doppler phase comes only from a certificate that agrees with Steam seed and float',()=>{
 const hash='★ M9 Bayonet | Doppler (Factory New)',props=(c:string)=>[{propertyid:1,int_value:'743'},{propertyid:2,float_value:'0.0123'},{propertyid:6,string_value:c}];
 const good=cert(m9());
 assert.equal(certificateFinish(props(good),hash,{float:0.0123,paintSeed:743}),419);
 assert.equal(certificateFinish(props(good),hash,{float:null,paintSeed:743}),419);
 assert.equal(certificateFinish(props(good),hash,{float:0.0123,paintSeed:744}),null);  // other seed
 assert.equal(certificateFinish(props(good),hash,{float:0.0124,paintSeed:743}),null);  // other float
 assert.equal(certificateFinish(props(good),hash,{float:null,paintSeed:null}),null);   // nothing to cross-check
 assert.equal(certificateFinish(props(cert(m9({paint:44}))),hash,{float:0.0123,paintSeed:743}),null); // not a Doppler kit
 assert.equal(certificateFinish(props(good),'AK-47 | Redline (Factory New)',{float:0.0123,paintSeed:743}),null);
 assert.equal(certificateFinish([...props(good),{propertyid:6,string_value:good}],hash,{float:0.0123,paintSeed:743}),null); // ambiguous
 assert.equal(certificateFinish('x',hash,{float:0.0123,paintSeed:743}),null);
});

test('inventory import sets the exact paint index for a Doppler from its certificate',()=>{
 const hash='★ M9 Bayonet | Doppler (Factory New)';
 const body=(c:string,seed='743')=>({success:1,total_inventory_count:1,assets:[{appid:730,contextid:'2',assetid:'101',classid:'1',instanceid:'0',amount:'1'}],
  descriptions:[{appid:730,classid:'1',instanceid:'0',tradable:1,market_hash_name:hash,tags:[{category:'Type',internal_name:'CSGO_Type_Knife'},{category:'Exterior',internal_name:'WearCategory0'}],actions:[{link:'steam://run/730//+csgo_econ_action_preview%20%propid:6%'}]}],
  asset_properties:[{appid:730,contextid:'2',assetid:'101',asset_properties:[{propertyid:1,int_value:seed},{propertyid:2,float_value:'0.0123'},{propertyid:6,string_value:c}]}]});
 const item=parseInventoryPage(body(cert(m9())))!.items[0]!;
 assert.equal(item.paintIndex,419);
 assert.equal(item.details?.paintSeed,743);
 assert.equal(parseInventoryPage(body(cert(m9()),'744'))!.items[0]!.paintIndex,undefined);
});

test('S07-E: slot and wear go to each sticker only when the certificate clearly matches',async()=>{
 const {placeDecorations}=await import('../src/certificate.ts');
 const d=(slot:number,id:number,wear:number|null=null,pattern:number|null=null)=>({slot,id,wear,offsetX:null,offsetY:null,rotation:null,pattern});
 const cert=(stickers:ReturnType<typeof d>[],keychains:ReturnType<typeof d>[]=[])=>({defIndex:7,paintIndex:1,paintSeed:1,paintWear:0.2,stickers,keychains});
 const acc=(...names:string[])=>({stickers:names.map(name=>({name,icon:null})),charms:[{name:"Lil' Cat",icon:null}]});
 // Certificate order is not slot order; the description is (checked on a real inventory).
 assert.deepEqual(placeDecorations(acc('A','B','B'),cert([d(2,9,0.25),d(0,7),d(1,9,0.25)],[d(0,58,null,82500)])),
  {stickers:[{name:'A',icon:null,slot:0,wear:0},{name:'B',icon:null,slot:1,wear:0.25},{name:'B',icon:null,slot:2,wear:0.25}],charms:[{name:"Lil' Cat",icon:null,pattern:82500}]});
 const same=acc('A','B','B');
 assert.equal(placeDecorations(same,cert([d(0,7),d(1,9)]))!.stickers,same.stickers,'different count: names only');
 assert.equal(placeDecorations(same,cert([d(0,7),d(1,8),d(2,9)]))!.stickers,same.stickers,'repeated names must be repeated ids');
 assert.equal(placeDecorations(same,cert([d(3,7),d(3,9),d(5,9)]))!.stickers,same.stickers,'stickers sharing a slot (custom placement) have no defined order');
 assert.equal(placeDecorations(undefined,cert([])),undefined);
 assert.equal(placeDecorations(same,null),same);
});

test('numeric bounds apply before conversion to a JS number, including uint64 fields',()=>{
 const huge=[128,128,128,128,128,128,128,128,1];
 assert.equal(decodeCertificate(cert([...vfield(8,10),32,...huge])),null);
 assert.equal(decodeCertificate(cert([...m9(),16,...huge.slice(0,8),128,2])),null);
 // A valid 64-bit item identifier is ignored without losing the paint metadata.
 assert.equal(decodeCertificate(cert([...vfield(4,419),16,...Array(9).fill(255),1]))?.paintIndex,419);
 assert.equal(decodeCertificate(cert([...m9(),...bfield(12,deco(1,1,ffield(3,1.5)))])),null);
});

test('S26-AV: the copy for visitors keeps the skin, its stickers and charm, and nothing that says which item it is',()=>{
 const skin=[...vfield(3,7),...vfield(4,707),...vfield(5,6),...vfield(6,9),...vfield(7,bits(0.18630345)),...vfield(8,439),...vfield(9,0)];
 const worn=[...bfield(12,deco(0,7340,[...ffield(3,0.5),...ffield(4,1),...ffield(5,-12),...ffield(7,0.01),...ffield(8,-0.02)])),...bfield(12,deco(3,37)),...bfield(20,deco(0,37,[...ffield(7,9),...vfield(10,82500),...vfield(12,7340)]))];
 const name=[...Buffer.from('Marc')],secret=[...vfield(10,1337),...bfield(11,name),...vfield(13,119),...vfield(14,8),...vfield(16,4),...vfield(18,99)];
 const original=cert([...vfield(1,123456),...vfield(2,46000000001),...skin,...secret,...worn,...vfield(30,7)]),copy=anonymousCertificate(original)!;
 assert.match(copy,/^00[0-9A-F]+$/,'no mask, so what is inside is plain to see');
 // Exactly the skin and what it wears: nothing else fits in these bytes.
 assert.equal(copy.slice(0,-8),[0,...skin,...worn].map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase());
 assert.deepEqual(decodeCertificate(copy),decodeCertificate(original));
 // Two items that only differ in who and which are the same to a visitor.
 assert.equal(anonymousCertificate(cert([...vfield(1,5),...vfield(2,777),...skin,...worn],0xc3)),copy);
 assert.equal(anonymousCertificate(copy),copy);
 // A worn sticker keeps only known fields.
 assert.equal(anonymousCertificate(cert([...skin,...bfield(12,deco(1,37,vfield(20,46000000)))])),anonymousCertificate(cert([...skin,...bfield(12,deco(1,37))])));
 for(const bad of [null,'','zz',original.slice(0,20)+'FF'])assert.equal(anonymousCertificate(bad),null);
});
