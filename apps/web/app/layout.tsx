import type {Metadata,Viewport} from 'next';
import {connection} from 'next/server';
import {preconnect,preload} from 'react-dom';
import {siteOrigin} from './site';
import './globals.css';
import './design.css';
import './site.css';
import './cut.css';
const description='Agree CS2 skin swaps directly with other players and complete them on Steam. No deposits, no fees, no custody.';
export const metadata:Metadata={metadataBase:new URL(siteOrigin(process.env.NEXT_PUBLIC_API_BASE_URL)),title:{default:'SkinTandem · Trade CS2 skins, skin for skin',template:'%s · SkinTandem'},description,applicationName:'SkinTandem',alternates:{canonical:'/'},
 openGraph:{title:'SkinTandem',description,type:'website',siteName:'SkinTandem',locale:'en_GB'},twitter:{card:'summary_large_image'},appleWebApp:{title:'SkinTandem',statusBarStyle:'black'},formatDetection:{telephone:false,email:false,address:false},referrer:'strict-origin-when-cross-origin'};
export const viewport:Viewport={themeColor:'#151514',viewportFit:'cover',colorScheme:'dark light'};
export default async function RootLayout({children}:{children:React.ReactNode}){
 await connection(); // Rendered per request: the CSP nonce (proxy.ts) must match this response.
 preconnect('https://community.cloudflare.steamstatic.com');
 preload('/assets/fonts/plex-regular.woff2',{as:'font',type:'font/woff2',crossOrigin:'anonymous'});
 return <html lang="en"><body data-clarity-mask="true"><noscript><p style={{maxWidth:640,margin:'40px auto',padding:'0 20px'}}><strong>SkinTandem</strong>: {description} It needs JavaScript. <a href="/how-it-works">How it works</a></p></noscript>{children}</body></html>;
}
