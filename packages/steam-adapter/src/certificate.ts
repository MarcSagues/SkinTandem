/** ADR-011: read the CS2 item certificate that Steam already returns for an exact asset
 * (asset property 6, the hex in the masked inspect link). Marc approved decoding it on 2026-12-20.
 *
 * Layout (community-documented, e.g. MIT-licensed cs2inspect / cs2-masked-inspect):
 * byte 0 is an XOR key; after XOR, byte 0 is 0x00, the last 4 bytes are a trailer and the rest is a
 * CEconItemPreviewDataBlock protobuf. Steam's own trailer does not match the public checksum, so it is
 * treated as opaque: callers must cross-check the decoded seed/float with Steam's separate properties.
 * Pure and bounded; never throws, never fetches, never trusts the trailer.
 */
import {phaseForFinish} from './finish-catalog.ts';
import type {Accessories} from './stickers.ts';

export type CertificateDecoration={slot:number;id:number;wear:number|null;offsetX:number|null;offsetY:number|null;rotation:number|null;pattern:number|null};
export type Certificate={defIndex:number|null;paintIndex:number|null;paintSeed:number|null;paintWear:number|null;stickers:CertificateDecoration[];keychains:CertificateDecoration[]};

const MAX_HEX=4096,MAX_DECORATIONS=8;
type Field={wire:number;value:number|Uint8Array};

function fields(bytes:Uint8Array):Map<number,Field[]>|null{
 const out=new Map<number,Field[]>();let i=0;
 const varint=():number|null=>{
  // Read the complete uint64. Unknown fields (e.g. item ids) may exceed JS safe
  // integers. Keep them out of numeric comparisons without truncating high bits.
  let value=0n;
  for(let n=0;n<10;n++){
   if(i>=bytes.length)return null;
   const b=bytes[i++]!;
   if(n===9&&b>1)return null;
   value|=BigInt(b&127)<<BigInt(7*n);
   if(b<128)return value>BigInt(Number.MAX_SAFE_INTEGER)?Infinity:Number(value);
  }
  return null;
 };
 while(i<bytes.length){
  const key=varint();if(key===null)return null;
  const field=Math.floor(key/8),wire=key%8;
  if(field<1||field>536870911)return null;
  let value:number|Uint8Array;
  if(wire===0){const v=varint();if(v===null)return null;value=v}
  else if(wire===1){if(i+8>bytes.length)return null;value=bytes.subarray(i,i+8);i+=8}
  else if(wire===5){if(i+4>bytes.length)return null;value=bytes.subarray(i,i+4);i+=4}
  else if(wire===2){const n=varint();if(n===null||i+n>bytes.length)return null;value=bytes.subarray(i,i+n);i+=n}
  else return null;
  const list=out.get(field)??[];list.push({wire,value});out.set(field,list);
 }
 return out;
}
const float32=(v:Uint8Array)=>new DataView(v.buffer,v.byteOffset,4).getFloat32(0,true);
function one(map:Map<number,Field[]>,field:number,wire:number):Field|null|undefined{
 const list=map.get(field);
 if(!list)return null;                       // absent
 if(list.length!==1||list[0]!.wire!==wire)return undefined; // malformed
 return list[0]!;
}
function uint(map:Map<number,Field[]>,field:number,max:number):number|null|undefined{
 const f=one(map,field,0);if(f===null||f===undefined)return f;
 return typeof f.value==='number'&&Number.isSafeInteger(f.value)&&f.value<=max?f.value:undefined;
}
function real(map:Map<number,Field[]>,field:number):number|null|undefined{
 const f=one(map,field,5);if(f===null||f===undefined)return f;
 const v=float32(f.value as Uint8Array);
 return Number.isFinite(v)?v:undefined;
}
function decoration(bytes:Uint8Array):CertificateDecoration|null{
 const map=fields(bytes);if(!map)return null;
 const slot=uint(map,1,63),id=uint(map,2,4294967295),wear=real(map,3),offsetX=real(map,7),offsetY=real(map,8),rotation=real(map,5),pattern=uint(map,10,4294967295);
 if(slot===undefined||id===undefined||id===null||wear===undefined||offsetX===undefined||offsetY===undefined||rotation===undefined||pattern===undefined)return null;
 if(wear!==null&&(wear<0||wear>1))return null;
 return {slot:slot??0,id,wear,offsetX,offsetY,rotation,pattern};
}
export function decodeCertificate(hex:unknown):Certificate|null{
 if(typeof hex!=='string'||hex.length<16||hex.length>MAX_HEX||hex.length%2||!/^[0-9A-Fa-f]+$/.test(hex))return null;
 const raw=Uint8Array.from(hex.match(/../g)!,h=>parseInt(h,16));
 const key=raw[0]!,data=raw.map(b=>b^key); // data[0] is 0x00 by construction
 if(data.length<6)return null;
 const map=fields(data.subarray(1,data.length-4));if(!map)return null;
 const defIndex=uint(map,3,65535),paintIndex=uint(map,4,65535),paintSeed=uint(map,8,1000),wearBits=uint(map,7,4294967295);
 if(defIndex===undefined||paintIndex===undefined||paintSeed===undefined||wearBits===undefined)return null;
 let paintWear:number|null=null;
 if(wearBits!==null){const v=new DataView(new ArrayBuffer(4));v.setUint32(0,wearBits,true);const w=v.getFloat32(0,true);if(!(w>=0&&w<=1))return null;paintWear=w}
 const list=(field:number)=>{
  const rows=map.get(field)??[];
  if(rows.length>MAX_DECORATIONS||rows.some(r=>r.wire!==2))return null;
  const out=rows.map(r=>decoration(r.value as Uint8Array));
  return out.every(Boolean)?out as CertificateDecoration[]:null;
 };
 const stickers=list(12),keychains=list(20);
 if(!stickers||!keychains)return null;
 return {defIndex,paintIndex,paintSeed,paintWear,stickers,keychains};
}
/** The certificate of this asset, only when it agrees with Steam's separate seed and float (ADR-011). */
export function trustedCertificate(properties:unknown,observed:{float:number|null;paintSeed:number|null}):Certificate|null{
 if(!Array.isArray(properties)||properties.length>128)return null;
 const certs=properties.filter(p=>typeof p==='object'&&p!==null&&String((p as Record<string,unknown>).propertyid)==='6');
 if(certs.length!==1)return null;
 const cert=decodeCertificate((certs[0] as Record<string,unknown>).string_value);
 if(!cert||(observed.float===null&&observed.paintSeed===null))return null;
 if(observed.paintSeed!==null&&cert.paintSeed!==observed.paintSeed)return null;
 if(observed.float!==null&&(cert.paintWear===null||Math.fround(observed.float)!==cert.paintWear))return null;
 return cert;
}
/** Paint index of a Doppler / Gamma Doppler, only when the certificate agrees with Steam's separate
 * seed and float for the same asset and the catalog maps it to a phase. Otherwise unknown. */
export function certificateFinish(properties:unknown,marketHashName:string,observed:{float:number|null;paintSeed:number|null}):number|null{
 const cert=trustedCertificate(properties,observed);
 if(!cert||cert.paintIndex===null)return null;
 return phaseForFinish(marketHashName,cert.paintIndex)?cert.paintIndex:null;
}
const shape=(xs:readonly (string|number)[])=>xs.map(x=>xs.indexOf(x)).join(',');
/** S07-E: slot and wear for each applied sticker and the pattern of the charm. Steam's description lists
 * stickers in slot order (checked 32/32 on Marc's inventory); the match must also have the same count and the
 * same repeated-sticker shape, or nothing is added. A sticker without a wear value is unscraped (0). */
export function placeDecorations(accessories:Accessories|undefined,cert:Certificate|null):Accessories|undefined{
 if(!accessories||!cert)return accessories;
 let stickers=accessories.stickers,charms=accessories.charms;
 const slots=[...cert.stickers].sort((a,b)=>a.slot-b.slot);
 if(slots.length===stickers.length&&new Set(slots.map(s=>s.slot)).size===slots.length&&shape(stickers.map(s=>s.name))===shape(slots.map(s=>s.id)))
  stickers=stickers.map((s,i)=>{const w=slots[i]!.wear;return {...s,slot:slots[i]!.slot,wear:w===null?0:Math.min(1,Math.max(0,w))}});
 const pattern=cert.keychains[0]?.pattern;
 if(cert.keychains.length===1&&charms.length===1&&pattern!=null)charms=[{...charms[0]!,pattern}];
 return stickers===accessories.stickers&&charms===accessories.charms?accessories:{stickers,charms};
}
