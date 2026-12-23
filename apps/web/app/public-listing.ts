// S20-E: what the web server needs of one listing to describe its link. Read from the public endpoint (no owner).
export type PublicListing={listing_id:string;title:string;wear:string;phase?:string|null;float?:string|number|null;price_minor:number;price_known?:boolean;icon_path?:string|null;rarity_color?:string|null;rarity?:string|null};
const ID=/^[A-Za-z0-9_.:-]{1,80}$/;
// Inside the deployment the web reaches the API directly; the browser's address may not work from there.
const base=()=>process.env.API_INTERNAL_URL||process.env.NEXT_PUBLIC_API_BASE_URL||'http://127.0.0.1:4000/api/v1';
/** Null when the listing is gone or the API does not answer in time: the page then opens with the general description. */
export async function readListing(id:string):Promise<PublicListing|null>{
 if(!ID.test(id))return null;
 try{const r=await fetch(base()+'/public/listings/'+encodeURIComponent(id),{next:{revalidate:60},signal:AbortSignal.timeout(2500)});
  if(!r.ok)return null;const x=await r.json() as PublicListing;return typeof x.title==='string'&&x.listing_id===id?x:null}
 catch{return null}
}
const WEAR:Record<string,string>={FN:'Factory New',MW:'Minimal Wear',FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'};
export const euros=(minor:number)=>'€'+(minor/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
export function listingPreview(x:PublicListing){
 const wear=WEAR[x.wear]??null,float=x.float!=null&&Number.isFinite(Number(x.float))?Number(x.float).toFixed(4):null;
 const facts=[wear,x.phase,float?'Float '+float:null].filter(Boolean) as string[];
 const price=x.price_known!==false&&x.price_minor>0?euros(x.price_minor):null;
 return {title:x.title,facts,price,description:[facts.join(', '),price?'Estimated '+price:'','Offer your skins for it on SkinTandem. No fees.'].filter(Boolean).join('. ')};
}
/** Steam's image of the skin, only for a path Steam itself could have given. */
export const listingImage=(x:PublicListing)=>x.icon_path&&/^[A-Za-z0-9_-]{1,2048}$/.test(x.icon_path)?`https://community.cloudflare.steamstatic.com/economy/image/${x.icon_path}/512fx384f`:null;
export const rarityHex=(x:PublicListing)=>x.rarity_color&&/^[0-9a-f]{6}$/i.test(x.rarity_color)?'#'+x.rarity_color:'#5a5952';
/** The picture's font has Latin letters only: ★ or a Chinese skin name would be drawn as a box or fetched from Google. */
export const drawable=(title:string)=>title.replace(/[^\u0020-\u024f™]/g,'').replace(/\s+/g,' ').replace(/\(\s*(.*?)\s*\)/g,'($1)').trim();
