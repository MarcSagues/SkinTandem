import type {ReactNode} from 'react';
import {headers} from 'next/headers';
import SiteFooter from './SiteFooter';
import {CONTACT_EMAIL,LEGAL_UPDATED,OPERATOR_NAME} from '../site';
import {pickLocale,type Locale} from '../i18n';
export type LegalProps={searchParams:Promise<{lang?:string|string[]}>};
/** The language of the link (?lang=es), or the browser's. No cookie is needed. */
export async function legalLocale({searchParams}:LegalProps):Promise<Locale>{
 const {lang}=await searchParams;return pickLocale(typeof lang==='string'?lang:null,((await headers()).get('accept-language')??'').split(','));
}
export function Operator({lang}:{lang:Locale}){
 if(!OPERATOR_NAME||!CONTACT_EMAIL)return <p className="safety-notice" role="note">{lang==='es'?'Esta instalación no tiene titular ni dirección de contacto. No está lista para el público.':'This installation has no operator or contact address configured. It is not ready for public use.'}</p>;
 const mail=<a href={'mailto:'+CONTACT_EMAIL}>{CONTACT_EMAIL}</a>;
 return lang==='es'?<p>SkinTandem lo gestiona <strong>{OPERATOR_NAME}</strong>. Contacto: {mail}.</p>:<p>SkinTandem is run by <strong>{OPERATOR_NAME}</strong>. Contact: {mail}.</p>;
}
export default function LegalPage({title,lang,path,children,dated=true}:{title:string;lang:Locale;path:string;children:ReactNode;dated?:boolean}){
 return <><header className="topbar"><a className="brand" href="/" aria-label="SkinTandem"><span className="brandmark"><i/><i/></span><span className="wordmark">SKIN<em>TANDEM</em></span></a></header>
  <main className="main legal" lang={lang}><p className="legal-lang">{lang==='es'?<a href={path+'?lang=en'} lang="en">English</a>:<a href={path+'?lang=es'} lang="es">Español</a>}</p><h1>{title}</h1>{dated&&<p className="muted">{lang==='es'?'Última actualización: 24 de diciembre de 2026':'Last updated: '+LEGAL_UPDATED}</p>}{children}</main><SiteFooter lang={lang}/></>;
}
