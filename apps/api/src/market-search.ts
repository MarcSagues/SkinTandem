// S10-J: the Market search, moved to the API so it covers every listing. Same rules as the web's fuzzyMatches
// (apps/web/app/components/Market.tsx); apps/api/test/market-page.test.ts checks both agree.
export const WEAR_NAMES:Record<string,string>={FN:'Factory New',MW:'Minimal Wear',FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
// S07-J: "ak47" is how players type it; Steam writes "AK-47".
function normalized(s:string){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\bak47\b/g,'ak 47').trim()}
function editDistance(a:string,b:string):number{
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min((next[j]??0)+1,(prev[j+1]??0)+1,(prev[j]??0)+(a[i]===b[j]?0:1)));prev=next;}
 return prev[b.length]??0;
}
/** Short queries stay exact; longer words tolerate common one-/two-character typos. */
export function fuzzyMatches(value:string,query:string){
 const source=normalized(value), q=normalized(query);
 if(!q||source.includes(q))return true;
 const words=source.split(' ');
 return q.split(' ').every(term=>words.some(word=>word.includes(term)||
  (term.length>=4&&Math.abs(term.length-word.length)<=2&&editDistance(term,word)<=(term.length>=8?2:1))));
}
type Searchable={title:string;phase?:string|null;category:string;wear:string;stickers?:unknown;attachments?:{charms?:{name:string}[]}|null};
/** What a Market search looks through: skin, phase, category, wear (code and name), stickers and first charm. Traders have their own search (S26-AW). */
export const marketHaystack=(l:Searchable)=>[l.title,l.phase,l.category,l.wear,WEAR_NAMES[l.wear],...(Array.isArray(l.stickers)?l.stickers as string[]:[]),l.attachments?.charms?.[0]?.name].filter(Boolean).join(' ');

/** Titles repeat: with 100 000 listings there are a few thousand different ones. */
function memo<T>(f:(s:string)=>T){const seen=new Map<string,T>();return (s:string):T=>{let v=seen.get(s);if(v===undefined){if(seen.size>=50_000)seen.clear();seen.set(s,v=f(s))}return v}}
/** S10-N: the weapon (or item kind) a title belongs to: "★ StatTrak™ Karambit | Fade (FN)" → "Karambit". */
export const weaponOf=memo((title:string):string=>{
 const t=title.replace(/^★\s*/,'').replace(/^(StatTrak™|Souvenir)\s+/,'').replace(/^★\s*/,'');
 return (t.split(' | ')[0]??t).trim();
});
/** StatTrak™, Souvenir or a normal item. */
export const specialOf=memo((title:string):'stattrak'|'souvenir'|'normal'=>{
 const t=title.replace(/^★\s*/,'');
 return t.startsWith('StatTrak™')?'stattrak':t.startsWith('Souvenir ')?'souvenir':'normal';
});

/** S10-Q: the skin a listing belongs to, whatever its StatTrak™/Souvenir/★ prefix: "★ StatTrak™ Karambit | Fade" → "Karambit | Fade". */
export const skinOf=(title:string)=>title.replace(/^★\s*/,'').replace(/^(StatTrak™|Souvenir)\s+/,'').replace(/^★\s*/,'').trim();

/** S10-R (Marc): Dopplers and Gamma Dopplers are separate skins per phase: "Butterfly Knife | Doppler (Phase 2)". */
export const skinKey=(title:string,phase:string|null|undefined)=>{const base=skinOf(title);return phase&&/\| (Gamma )?Doppler$/i.test(base)?`${base} (${phase})`:base};
