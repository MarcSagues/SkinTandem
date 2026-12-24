// S06-E: who runs this site. Set both before opening the site to the public (docs/qa/production.md).
export const OPERATOR_NAME=(process.env.NEXT_PUBLIC_OPERATOR_NAME??'').trim();
export const CONTACT_EMAIL=/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(process.env.NEXT_PUBLIC_CONTACT_EMAIL??'')?process.env.NEXT_PUBLIC_CONTACT_EMAIL!:'';
/** Public address of the site: absolute links in previews need it. Same origin as the API in production. */
export const siteOrigin=(apiBase:string|undefined):string=>{try{const u=new URL(apiBase??'');return u.hostname==='localhost'||u.hostname==='127.0.0.1'?'http://localhost:3000':u.origin}catch{return 'http://localhost:3000'}};
export const LEGAL_UPDATED='24 December 2026';
// S26-E: Microsoft Clarity (heatmaps). Empty: nothing is loaded, asked or allowed by the CSP.
export const CLARITY_ID=/^[a-z0-9]{6,20}$/i.test(process.env.NEXT_PUBLIC_CLARITY_ID??'')?process.env.NEXT_PUBLIC_CLARITY_ID!:'';
