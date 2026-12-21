// S06-E: who runs this site. Set both before opening the site to the public (docs/qa/production.md).
export const OPERATOR_NAME=(process.env.NEXT_PUBLIC_OPERATOR_NAME??'').trim();
export const CONTACT_EMAIL=/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(process.env.NEXT_PUBLIC_CONTACT_EMAIL??'')?process.env.NEXT_PUBLIC_CONTACT_EMAIL!:'';
export const LEGAL_UPDATED='21 December 2026';
