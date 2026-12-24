// S06-E: a strict Content Security Policy with a per-request nonce. Next's own scripts carry the nonce; any injected
// inline script or third-party script is refused by the browser. Inline style attributes are used by the UI (React
// style props), so styles keep 'unsafe-inline'; scripts never do.
import {NextResponse,type NextRequest} from 'next/server';
import {contentSecurityPolicy} from './app/csp';
import {CLARITY_ID} from './app/site';

export function proxy(request:NextRequest){
 const nonce=btoa(crypto.randomUUID());
 const csp=contentSecurityPolicy(nonce,process.env.NODE_ENV==='development',process.env.NEXT_PUBLIC_API_BASE_URL,!!CLARITY_ID);
 const headers=new Headers(request.headers);
 headers.set('x-nonce',nonce);headers.set('Content-Security-Policy',csp);
 const response=NextResponse.next({request:{headers}});
 response.headers.set('Content-Security-Policy',csp);
 return response;
}
export const config={matcher:[{source:'/((?!api|_next/static|_next/image|assets/|icon.svg|favicon.ico|apple-icon.png|opengraph-image.png|manifest.webmanifest|robots.txt|sitemap.xml|sw.js).*)',missing:[{type:'header',key:'next-router-prefetch'},{type:'header',key:'purpose',value:'prefetch'}]}]};
