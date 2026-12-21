import type { NextConfig } from 'next';
const config:NextConfig={output:'standalone',poweredByHeader:false,devIndicators:false,
 // S06-F: files in public/ are otherwise revalidated on every visit. Rename a file to change it before the month ends.
 async headers(){return [{source:'/assets/fonts/:file*',headers:[{key:'Cache-Control',value:'public, max-age=2592000'}]},{source:'/assets/:file*.png',headers:[{key:'Cache-Control',value:'public, max-age=86400'}]}]}};
export default config;
