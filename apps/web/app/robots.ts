import type {MetadataRoute} from 'next';
/** Only the public pages are worth indexing; everything else needs a session. */
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:'*',allow:['/$','/privacy','/terms'],disallow:'/'}}}
