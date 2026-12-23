// S10-O: /market, /inventory, /trades/<id>, /profile/<id>… are all served by the same app; it reads the path itself.
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import Page from '../page';
import {isKnownPath} from '../routes';
import {readListing,listingPreview} from '../public-listing';
type Props={params:Promise<{path:string[]}>;searchParams:Promise<{listing?:string|string[]}>};
const known=async({params}:Props)=>isKnownPath('/'+(await params).path.join('/'));
/** S20-E: a listing's link shows that skin when it is pasted in a chat or on a social network. */
export async function generateMetadata(props:Props):Promise<Metadata>{
 if(!await known(props))return {title:'Page not found'};
 if((await props.params).path[0]!=='market')return {};
 const {listing:id}=await props.searchParams,listing=typeof id==='string'?await readListing(id):null;
 if(!listing)return {title:'Market',alternates:{canonical:'/market'}};
 const {title,description}=listingPreview(listing),images=[{url:'/share/'+encodeURIComponent(listing.listing_id),width:1200,height:630,alt:title}];
 return {title,description,openGraph:{title,description,type:'website',siteName:'SkinTandem',url:'/market?listing='+encodeURIComponent(listing.listing_id),images},twitter:{card:'summary_large_image',title,description,images}};
}
export default async function Screen(props:Props){
 if(!await known(props))notFound();
 return <Page/>;
}
