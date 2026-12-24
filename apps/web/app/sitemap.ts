import type {MetadataRoute} from 'next';
import {siteOrigin} from './site';
// S26-C: only what a visitor can read without signing in.
const origin=()=>siteOrigin(process.env.NEXT_PUBLIC_API_BASE_URL);
/** The same page in each language (?lang=, S06-H). */
export const languages=(path:string)=>({en:origin()+path+'?lang=en',es:origin()+path+'?lang=es','x-default':origin()+path});
export default function sitemap():MetadataRoute.Sitemap{
 return [{url:origin()+'/',changeFrequency:'weekly',priority:1},{url:origin()+'/market',changeFrequency:'hourly',priority:.9},
  ...['/how-it-works','/privacy','/terms'].map(p=>({url:origin()+p,changeFrequency:'monthly' as const,priority:p==='/how-it-works'?.8:.2,alternates:{languages:languages(p)}}))];
}
