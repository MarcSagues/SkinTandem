import {VIEWER_ORIGIN} from './preview';
const HEATMAPS='https://*.clarity.ms https://c.bing.com';
/** Pure, so it can be tested. The API origin is only listed when it differs from the site (local development). */
export function contentSecurityPolicy(nonce:string,dev:boolean,apiBase?:string,clarity=false):string{
 let api='';
 try{api=apiBase?new URL(apiBase).origin:''}catch{/* a relative or missing base means the same origin */}
 const connect=["'self'",api,...(clarity?[HEATMAPS]:[]),...(dev?['http://localhost:4000','http://127.0.0.1:4000','ws:']:[])].filter(Boolean).join(' ');
 return [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev?" 'unsafe-eval'":''}`,
  "style-src 'self' 'unsafe-inline'",
  // Skins come from one Steam host; sticker and charm artwork keeps the CDN Steam chose (steam-adapter/src/stickers.ts).
  "img-src 'self' data: https://*.steamstatic.com https://steamcdn-a.akamaihd.net"+(clarity?' '+HEATMAPS:''),
  "font-src 'self'","worker-src 'self'",`connect-src ${connect}`,
  "object-src 'none'","base-uri 'none'","form-action 'self'",`frame-src ${VIEWER_ORIGIN}`,"frame-ancestors 'none'",
  ...(dev?[]:['upgrade-insecure-requests']),
 ].join('; ');
}
