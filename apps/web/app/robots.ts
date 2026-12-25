import type {MetadataRoute} from 'next';
import {siteOrigin} from './site';
/** Only the public pages are worth indexing (S20-E: the Market too); everything else needs a session. The share image must stay readable:
 * some networks check robots.txt before they show a link preview. */
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:'*',allow:['/$','/market','/skins','/how-it-works','/.well-known/security.txt','/sitemap.xml','/share/','/api/v1/public/','/privacy','/terms','/opengraph-image','/icon','/apple-icon','/favicon.ico','/manifest.webmanifest','/assets/icon'],disallow:'/'},sitemap:siteOrigin(process.env.NEXT_PUBLIC_API_BASE_URL)+'/sitemap.xml'}}
