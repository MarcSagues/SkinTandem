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
/** slot, wear (0 = unscraped) and pattern come from the item certificate (S07-E) and are optional. */
export type Decoration={name:string;icon:string|null;slot?:number;wear?:number;pattern?:number};
export type Accessories={stickers:Decoration[];charms:Decoration[]};
// Steam supplies one image per label in most, but not all, English descriptions.
function artwork(tag:string,kind:keyof Accessories,marked=false):string|null{
 const src=/\ssrc\s*=\s*(?:"([^"]{1,2500})"|'([^']{1,2500})'|([^\s"'<>]{1,2500}))/i.exec(tag)?.slice(1).find(Boolean);
 if(!src||src.includes('..'))return null;
 const url=src.startsWith('//')?'https:'+src:src;
 if(!/^https:\/\/(?:(?:cdn|shared|community)(?:\.(?:akamai|cloudflare|fastly))?\.steamstatic\.com|steamcdn-a\.akamaihd\.net)\//i.test(url))return null;
 const path=new URL(url).pathname;
 if(url.includes('\\')||/[?#\s]/.test(url))return null;
 if(marked&&/^\/economy\/image\/[a-z0-9_-]{1,2048}(?:\/[0-9fx]{1,15})?$/i.test(path))return url;
 if(!/^\/apps\/730\/icons\/econ\/(?:stickers|keychains?|charms?)\/[a-z0-9_./-]+\.png$/i.test(path))return null;
 // A Sticker Slab is a charm whose artwork lives under stickers/: accept it only inside keychain_info.
 return /\/econ\/stickers\//i.test(path)===(kind==='stickers')||(kind==='charms'&&marked)?url:null;
}
function cleanName(value:string){
 const name=decodeLabel(value).trim();
 return name&&name.length<=200&&!/[<>\u0000-\u001f\u007f\ufffd\u202a-\u202e\u2066-\u2069]/u.test(name)&&!/(?:https?:|steam:|javascript:|www\.)/i.test(name)?name:null;
}
/** S07-H: "A, B (Holo, Ranked) | Event" — split on ", " only outside parentheses; names may contain commas. */
function splitNames(list:string):string[]{
 const out:string[]=[];let depth=0,start=0;
 for(let i=0;i<list.length;i++){
  const c=list[i];
  if(c==='(')depth++;else if(c===')')depth=Math.max(0,depth-1);
  else if(c===','&&depth===0&&/\s/.test(list[i+1]??'')){out.push(list.slice(start,i));start=i+1;while(/\s/.test(list[start]??''))start++;i=start-1}
 }
 out.push(list.slice(start));
 return out;
}
export function accessories(descriptions:unknown):Accessories|undefined{
 if(!Array.isArray(descriptions)||descriptions.length>128)return;
 const out:Accessories={stickers:[],charms:[]};
 const invalid=new Set<keyof Accessories>();
 for(const entry of descriptions){
  if(!entry||typeof entry!=='object'||typeof entry.value!=='string')continue;
  const raw:string=entry.value;
  if(raw.length>16384)continue;
  const charmBlock=/^(?:keychain|charm)_info$/i.test(entry.name??'')||/\bid\s*=\s*["']?(?:keychain|charm)_info\b/i.test(raw);
  const stickerBlock=entry.name==='sticker_info'||/\bid\s*=\s*["']?sticker_info\b/i.test(raw);
  if(entry.name&&!charmBlock&&!stickerBlock)continue;
  const lines=raw.replace(/<br\s*\/?\s*>|<\/(?:center|div|p)>/gi,'\n').replace(/<[^<>]*>/g,'');
  const images=raw.match(/<img\b[^<>]*>/gi)??[];
  const batch:Accessories={stickers:[],charms:[]};
  for(const line of lines.split(/\r?\n/)){
   const match=/^\s*(sticker\s+slabs?|stickers?|charms?|keychains?)\s*[:|]\s*(.+?)\s*$/i.exec(line);
   if(!match)continue;
   // "Sticker Slab: <sticker>" is how Steam labels a slab charm; keep the prefix so it is not read as a sticker.
   const slab=/^sticker\s+slab/i.test(match[1]!);
   if(slab&&!charmBlock)continue;
   const kind=/^sticker/i.test(match[1]!)&&!slab?'stickers':'charms';
   for(const part of kind==='stickers'?splitNames(match[2]!):[match[2]!]){
    const name=cleanName(slab?'Sticker Slab: '+part:part);
    if(!name){invalid.add(kind);break}
    batch[kind].push({name,icon:null});
   }
  }
  // Steam may identify an applied charm only by the keychain_info image.
  // Never infer a name from its file path, a separate charm in inventory or lore.
  if(charmBlock&&!batch.charms.length){
   const tags=images.filter(tag=>artwork(tag,'charms',!stickerBlock));
   if(tags.length===1){
    const tag=tags[0]!;
    const title=/\s(?:title|alt)\s*=\s*["']([^"'<>]{1,240})["']/i.exec(tag)?.[1];
    const name=title?cleanName(title.replace(/^(?:charm|keychain)\s*[:|]\s*/i,'')):null;
    batch.charms.push({name:name??'Applied charm',icon:artwork(tag,'charms',!stickerBlock)});
   }
  }
  for(const kind of ['stickers','charms'] as const){
   const rows=batch[kind];
   if(rows.length+out[kind].length>(kind==='stickers'?5:1)){invalid.add(kind);continue}
   const marked=kind==='charms'?charmBlock&&!stickerBlock:stickerBlock&&!charmBlock;
   const icons=images.map(tag=>artwork(tag,kind,marked)).filter(Boolean);
   if(icons.length===rows.length)rows.forEach((row,i)=>{row.icon=icons[i]!});
   out[kind].push(...rows);
  }
 }
 for(const kind of invalid)out[kind]=[];
 return out.stickers.length||out.charms.length?out:undefined;
}
export function appliedStickers(descriptions:unknown){
 const names=accessories(descriptions)?.stickers.map(x=>x.name);
 return names?.length?Object.freeze(names):undefined;
}
