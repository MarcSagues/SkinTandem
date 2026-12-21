import type { Metadata } from 'next';
import './globals.css';
import './design.css';
export const metadata:Metadata={title:'SkinTandem · Trade skins',description:'Peer-to-peer skin swaps, local integration demo'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
