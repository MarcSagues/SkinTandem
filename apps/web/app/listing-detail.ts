// S10-T (Marc, 2026-12-21): helpers for the listing sheet. Mirrors apps/api/src/market-search.ts skinOf/skinKey so the
// "Similar listings" column asks the API for exactly the same skin (Doppler phases are separate skins).
export const skinOf=(title:string)=>title.replace(/^★\s*/,'').replace(/^(StatTrak™|Souvenir)\s+/,'').replace(/^★\s*/,'').trim();
export const skinKey=(title:string,phase:string|null|undefined)=>{const base=skinOf(title);return phase&&/\| (Gamma )?Doppler$/i.test(base)?`${base} (${phase})`:base};
/** Larger Steam render for the sheet and the viewer (the CDN serves the size in the path). */
export const largeImage=(url:string|null)=>url?url.replace(/\/\d+fx\d+f$/,'/1024fx768f'):null;
/** Position of a float on the 0–1 wear bar, clamped. */
export const floatPercent=(f:unknown)=>{const n=Number(f);return f==null||!Number.isFinite(n)?null:Math.min(100,Math.max(0,n*100))};
/** Other listings of the same skin, cheapest first, without the one open. */
export function similarQuery(title:string,phase:string|null|undefined):string{
 const p=new URLSearchParams({skin:skinKey(title,phase),sort:'value-low',limit:'13'});return '/market?'+p.toString();
}
