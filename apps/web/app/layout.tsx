import type {Metadata,Viewport} from 'next';
import {connection} from 'next/server';
import './globals.css';
import './design.css';
import './site.css';
const description='Agree CS2 skin swaps directly with other players and complete them on Steam. No deposits, no fees, no custody.';
export const metadata:Metadata={title:{default:'SkinTandem · Trade CS2 skins, skin for skin',template:'%s · SkinTandem'},description,applicationName:'SkinTandem',
 openGraph:{title:'SkinTandem',description,type:'website',siteName:'SkinTandem'},referrer:'strict-origin-when-cross-origin'};
export const viewport:Viewport={themeColor:'#151514',colorScheme:'dark light'};
export default async function RootLayout({children}:{children:React.ReactNode}){
 await connection(); // Rendered per request: the CSP nonce (proxy.ts) must match this response.
 return <html lang="en"><body>{children}</body></html>;
}
