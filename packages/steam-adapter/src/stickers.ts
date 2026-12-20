/** Steam's English inventory may include sticker_info markup or a plain label.
 * Extract display names only. Never return HTML, URLs, wear or inferred slots.
 * Absent/ambiguous data is unknown; do not invalidate the inventory itself. */
function decodeLabel(input:string):string {
 const entities:Record<string,string>={amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>'};
 return input.replace(/&(amp|quot|apos|nbsp|lt|gt|#\d{1,7}|#x[0-9a-f]{1,6});/gi,(_,code:string)=>{
  const token=code.toLowerCase();
  if(token[0]!=='#')return entities[token]!;
  const n=token.startsWith('#x')?parseInt(token.slice(2),16):Number(token.slice(1));
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'\ufffd';
 });
}
export function appliedStickers(descriptions:unknown):readonly string[]|undefined {
 if(!Array.isArray(descriptions)||descriptions.length>128)return;
 const names:string[]=[];
 for(const entry of descriptions){
  if(!entry||typeof entry!=='object'||typeof entry.value!=='string')continue;
  const raw:string=entry.value;
  if(raw.length>16384||!(/stickers?\s*:/i.test(raw)||/sticker_info/i.test(raw)||entry.name==='sticker_info'))continue;
  // Only an explicit label at the start of a line is evidence. Ignore item lore,
  // user-supplied name tags, charm details, image attributes and standalone decals.
  if(entry.name&&entry.name!=='sticker_info'&&!/sticker_info/i.test(raw))continue;
  const lines=raw.replace(/<br\s*\/?\s*>|<\/(?:center|div|p)>/gi,'\n').replace(/<[^<>]*>/g,'');
  for(const line of lines.split(/\r?\n/)){
   const label=/^\s*stickers?\s*:\s*(.+?)\s*$/i.exec(line)?.[1];
   if(!label)continue;
   for(const part of label.split(/,\s+/)){
    const name=decodeLabel(part).trim();
    if(!name||name.length>200||/[<>\u0000-\u001f\u007f\ufffd\u202a-\u202e\u2066-\u2069]/u.test(name)||/(?:https?:|steam:|javascript:|www\.)/i.test(name)||names.length>=5)return;
    names.push(name);
   }
  }
 }
 return names.length?Object.freeze(names):undefined;
}
