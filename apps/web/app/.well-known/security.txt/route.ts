import {CONTACT_EMAIL,siteOrigin} from '../../site';
export const dynamic='force-dynamic';
/** RFC 9116: how to tell us about a security problem. Nothing without a real contact. */
export function GET(){
 if(!CONTACT_EMAIL)return new Response('Not found',{status:404});
 const site=siteOrigin(process.env.NEXT_PUBLIC_API_BASE_URL),expires=new Date(Date.now()+180*86_400_000).toISOString().slice(0,10)+'T00:00:00.000Z';
 return new Response(`Contact: mailto:${CONTACT_EMAIL}\nExpires: ${expires}\nPreferred-Languages: es, en\nCanonical: ${site}/.well-known/security.txt\nPolicy: ${site}/how-it-works#safety\n`,{headers:{'content-type':'text/plain; charset=utf-8','cache-control':'public, max-age=86400'}});
}
