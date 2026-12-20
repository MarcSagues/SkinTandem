/** Steam's English inventory may include sticker_info markup or a plain label.
 * Allow only Steam CDN artwork. Do not retain HTML or infer placement.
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
export type Decoration={name:string;icon:string|null};
export type Accessories={stickers:Decoration[];charms:Decoration[]};
// Steam supplies one image per label in most, but not all, English descriptions.
function artwork(tag:string,kind:keyof Accessories):string|null{
 const src=/\ssrc\s*=\s*["']([^"']{1,1024})["']/i.exec(tag)?.[1];
 if(!src||!/^https:\/\/(?:(?:cdn|shared|community)(?:\.(?:akamai|cloudflare|fastly))?\.steamstatic\.com|steamcdn-a\.akamaihd\.net)\/apps\/730\/icons\/econ\/(?:stickers|keychains|charms)\/[a-z0-9_./-]+\.png$/i.test(src)||src.includes('..'))return null;
 return /\/econ\/stickers\//i.test(src)===(kind==='stickers')?src:null;
}
export function accessories(descriptions:unknown):Accessories|undefined{
 if(!Array.isArray(descriptions)||descriptions.length>128)return;
 const out:Accessories={stickers:[],charms:[]};
 for(const entry of descriptions){
  if(!entry||typeof entry!=='object'||typeof entry.value!=='string')continue;
  const raw:string=entry.value;
  if(raw.length>16384||!/(?:stickers?|charms?|keychains?)\s*:/i.test(raw))continue;
  if(entry.name&&!/^(?:sticker|keychain|charm)_info$/i.test(entry.name)&&!/(?:sticker|keychain|charm)_info/i.test(raw))continue;
  const lines=raw.replace(/<br\s*\/?\s*>|<\/(?:center|div|p)>/gi,'\n').replace(/<[^<>]*>/g,'');
  const images=raw.match(/<img\b[^<>]*>/gi)??[];
  const batch:Accessories={stickers:[],charms:[]};
  for(const line of lines.split(/\r?\n/)){
   const match=/^\s*(stickers?|charms?|keychains?)\s*:\s*(.+?)\s*$/i.exec(line);
   if(!match)continue;
   const kind=/^sticker/i.test(match[1]!)?'stickers':'charms';
   for(const part of match[2]!.split(/,\s+/)){
    const name=decodeLabel(part).trim();
    if(!name||name.length>200||/[<>\u0000-\u001f\u007f\ufffd\u202a-\u202e\u2066-\u2069]/u.test(name)||/(?:https?:|steam:|javascript:|www\.)/i.test(name))return;
    batch[kind].push({name,icon:null});
   }
  }
  for(const kind of ['stickers','charms'] as const){
   const rows=batch[kind];
   if(rows.length+out[kind].length>(kind==='stickers'?5:1))return;
   const icons=images.map(tag=>artwork(tag,kind)).filter(Boolean);
   if(icons.length===rows.length)rows.forEach((row,i)=>{row.icon=icons[i]!});
   out[kind].push(...rows);
  }
 }
 return out.stickers.length||out.charms.length?out:undefined;
}
export function appliedStickers(descriptions:unknown){
 const names=accessories(descriptions)?.stickers.map(x=>x.name);
 return names?.length?Object.freeze(names):undefined;
}
