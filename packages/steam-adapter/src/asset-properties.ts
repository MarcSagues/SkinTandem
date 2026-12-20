/** Per-asset properties in the already approved public inventory response.
 * Third-party documentation of the public response identifies 1=seed, 2=wear,
 * 6=current inspect certificate. No decoding/reverse engineering or additional Steam reads.
 */
export type AssetDetails={float:number|null;paintSeed:number|null;inspectLink:string|null};
export const emptyDetails=():AssetDetails=>({float:null,paintSeed:null,inspectLink:null});
const record=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const id=(v:unknown):string|null=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v)&&BigInt(v)<=18446744073709551615n?v:null;
function integer(value:unknown):number|null{
 if(typeof value==='string'&&/^(0|[1-9][0-9]{0,9})$/.test(value))value=Number(value);
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
}
export function normalizeFloat(value:unknown):number|null{
 // Valid finite decimal strings/numbers, not booleans, empty, whitespace or hex.
 if(typeof value==='string'&&/^(?:0|[1-9][0-9]{0,2})(?:\.\d{1,40})?(?:[eE][+-]?\d{1,3})?$/.test(value))value=Number(value);
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1?value:null;
}
export function wearMatches(value:number,wear:string):boolean{
 switch(wear){case 'FN':return value<.07;case 'MW':return value>=.07&&value<.15;case 'FT':return value>=.15&&value<.38;case 'WW':return value>=.38&&value<.45;case 'BS':return value>=.45&&value<=1;default:return false}
}
const MAX_CERT_HEX=4096;
export const validInspectCertificate=(v:unknown):v is string=>typeof v==='string'&&v.length>=16&&v.length<=MAX_CERT_HEX&&v.length%2===0&&/^[0-9A-Fa-f]+$/.test(v);
export const inspectLinkFor=(cert:string)=>'steam://run/730//+csgo_econ_action_preview%20'+cert.toUpperCase();
/** Each row is scoped to the exact asset. Duplicate rows invalidate that asset's metadata only.
 * Optional malformed metadata never turns the complete ownership snapshot into an empty inventory.
 */
export function indexAssetProperties(raw:unknown,assetIds:ReadonlySet<string>,maxRows=2000):ReadonlyMap<string,unknown>{
 const result=new Map<string,unknown>(),duplicate=new Set<string>();
 if(!Array.isArray(raw)||raw.length>maxRows)return result;
 for(const row of raw){
  if(!record(row))continue;
  const assetId=id(row.assetid);if(!assetId||!assetIds.has(assetId)||String(row.appid)!=='730'||String(row.contextid)!=='2')continue;
  if(result.has(assetId)){duplicate.add(assetId);continue}
  result.set(assetId,row.asset_properties);
 }
 for(const key of duplicate)result.delete(key);
 return result;
}
export function readAssetDetails(properties:unknown,wear:string,actions:unknown):AssetDetails{
 const details=emptyDetails();
 if(!Array.isArray(properties)||properties.length>128)return details;
 const known=new Map<number,Record<string,unknown>>(),duplicate=new Set<number>();
 for(const property of properties){
  if(!record(property))continue;
  const propertyId=integer(property.propertyid);
  if(propertyId===null||![1,2,6].includes(propertyId))continue;
  if(known.has(propertyId))duplicate.add(propertyId);
  else known.set(propertyId,property);
 }
 for(const key of duplicate)known.delete(key);
 const value=normalizeFloat(known.get(2)?.float_value);
 // Reject contradicting exterior metadata rather than guessing which is correct.
 details.float=value!==null&&wearMatches(value,wear)?value:null;
 const seed=integer(known.get(1)?.int_value);
 // Only a skin with a recognized exterior is eligible for the seed metadata.
 details.paintSeed=wear!=='No wear'&&seed!==null&&seed<=1000?seed:null;
 const cert=known.get(6)?.string_value;
 // Only build the exact Steam CS2 preview action if Steam's description included that template.
 // No arbitrary URL, navigation or command execution; the visitor must click the link themselves.
 if(validInspectCertificate(cert)&&Array.isArray(actions)&&actions.length<=32&&actions.some(a=>record(a)&&(a.link==='steam://run/730//+csgo_econ_action_preview%20%propid:6%'||a.link==='steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20%propid:6%')))details.inspectLink=inspectLinkFor(cert);
 return details;
}
