import type {MetadataRoute} from 'next';
import {siteOrigin} from './site';
import {readSkins} from './public-skins';
// S26-C: only what a visitor can read without signing in.
const origin=()=>siteOrigin(process.env.NEXT_PUBLIC_API_BASE_URL);
/** The same page in each language (?lang=, S06-H). */
export const languages=(path:string)=>({en:origin()+path+'?lang=en',es:origin()+path+'?lang=es','x-default':origin()+path});
/** Read when it is asked for: at build time there is no API. */
export const dynamic='force-dynamic';
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
 // Only skins somebody offers. If the API is busy, the rest of the map is still right.
 const skins=await readSkins().catch(()=>[]);
 return [{url:origin()+'/',changeFrequency:'weekly',priority:1},{url:origin()+'/market',changeFrequency:'hourly',priority:.9},{url:origin()+'/skins',changeFrequency:'hourly',priority:.8,alternates:{languages:languages('/skins')}},
  ...['/how-it-works','/privacy','/terms'].map(p=>({url:origin()+p,changeFrequency:'monthly' as const,priority:p==='/how-it-works'?.8:.2,alternates:{languages:languages(p)}})),
  ...skins.map(x=>({url:origin()+'/skins/'+x.slug,changeFrequency:'daily' as const,priority:.6,alternates:{languages:languages('/skins/'+x.slug)}}))];
}
