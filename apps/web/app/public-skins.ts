// S26-S: what the web server reads to draw the page of each skin. Public data: never who has it.
import type {Listing} from './api-types';
import {slugOk} from './skin-slug';
export type SkinSummary={slug:string;name:string;category:string;count:number;minPrice:number|null;icon:string|null;color:string|null};
export type SkinPageData=SkinSummary&{wears:Record<string,{count:number;minPrice:number|null}>;listings:Pick<Listing,'listing_id'|'title'|'wear'|'phase'|'float'|'price_minor'|'price_known'|'icon_path'|'catalog_key'>[]};
const base=()=>process.env.API_INTERNAL_URL||process.env.NEXT_PUBLIC_API_BASE_URL||'http://127.0.0.1:4000/api/v1';
/** Null only when the API says it does not exist. Any other problem throws: a busy minute must not tell Google the page is gone. */
async function read<T>(path:string):Promise<T|null>{
 const r=await fetch(base()+path,{next:{revalidate:120},signal:AbortSignal.timeout(4000)});
 if(r.status===404)return null;if(!r.ok)throw Error('Skins are not available right now');
 return await r.json() as T;
}
export const readSkins=async()=>(await read<{items:SkinSummary[]}>('/public/skins'))?.items??[];
export const readSkin=async(slug:string)=>slugOk(slug)?read<SkinPageData>('/public/skins/'+slug):null;
