// S06-E: who runs this site. Set both before opening the site to the public (docs/qa/production.md).
export const OPERATOR_NAME=(process.env.NEXT_PUBLIC_OPERATOR_NAME??'').trim();
export const CONTACT_EMAIL=/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(process.env.NEXT_PUBLIC_CONTACT_EMAIL??'')?process.env.NEXT_PUBLIC_CONTACT_EMAIL!:'';
/** Public address of the site: absolute links in previews need it. Same origin as the API in production. */
export const siteOrigin=(apiBase:string|undefined):string=>{try{const u=new URL(apiBase??'');return u.hostname==='localhost'||u.hostname==='127.0.0.1'?'http://localhost:3000':u.origin}catch{return 'http://localhost:3000'}};
// S26-K (ADR-019): the date of the texts is the version people accept (TERMS_VERSION in packages/contracts; a test keeps them equal).
export const LEGAL_VERSION='2026-12-29';
// S26-Q: the privacy page can change without asking everybody to accept the terms again. Set it to the day it is published.
export const PRIVACY_DATE='2026-12-27';
export const legalDate=(lang:'en'|'es',date=LEGAL_VERSION)=>new Date(date+'T12:00:00Z').toLocaleDateString(lang==='es'?'es-ES':'en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
// S26-E: Microsoft Clarity (heatmaps). Empty: nothing is loaded, asked or allowed by the CSP.
export const CLARITY_ID=/^[a-z0-9]{6,20}$/i.test(process.env.NEXT_PUBLIC_CLARITY_ID??'')?process.env.NEXT_PUBLIC_CLARITY_ID!:'';
// S26-BC: the public invitation to the SkinTandem Discord. It must never expire. Empty: no link is shown anywhere.
export const discordInvite=(url:string)=>/^https:\/\/discord\.gg\/[A-Za-z0-9-]{2,32}$/.test(url)?url:'';
export const DISCORD_URL=discordInvite('https://discord.gg/SAb6sGRf3T');
