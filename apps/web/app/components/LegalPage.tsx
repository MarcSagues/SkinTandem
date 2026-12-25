import Brandmark from './Brandmark';
import type {ReactNode} from 'react';
import {headers} from 'next/headers';
import SiteFooter from './SiteFooter';
import {CONTACT_EMAIL,OPERATOR_NAME,legalDate} from '../site';
import {pickLocale,type Locale} from '../i18n';
export type LegalProps={searchParams:Promise<{lang?:string|string[]}>};
/** The language of the link (?lang=es), or the browser's. No cookie is needed. */
export async function legalLocale({searchParams}:LegalProps):Promise<Locale>{
 const {lang}=await searchParams;return pickLocale(typeof lang==='string'?lang:null,((await headers()).get('accept-language')??'').split(','));
}
/** The contact address of this installation, wherever a text needs it. */
export function Mail(){return CONTACT_EMAIL?<a href={'mailto:'+CONTACT_EMAIL}>{CONTACT_EMAIL}</a>:<>—</>}
/** Who runs the site. `controller`: said the way a privacy policy has to. */
export function Operator({lang,controller=false}:{lang:Locale;controller?:boolean}){
 if(!OPERATOR_NAME||!CONTACT_EMAIL)return <p className="safety-notice" role="note">{lang==='es'?'Esta instalación no tiene titular ni dirección de contacto. No está lista para el público.':'This installation has no operator or contact address configured. It is not ready for public use.'}</p>;
 const who=<strong>{OPERATOR_NAME}</strong>;
 return lang==='es'?<p>{controller?'El responsable de tus datos es':'SkinTandem lo gestiona'} {who}, en España. Contacto: <Mail/>.</p>:<p>{controller?'The controller of your data is':'SkinTandem is run by'} {who}, in Spain. Contact: <Mail/>.</p>;
}
export default function LegalPage({title,lang,path,children,dated=true,date}:{date?:string;title:string;lang:Locale;path:string;children:ReactNode;dated?:boolean}){
 return <><header className="topbar"><a className="brand" href="/" aria-label="SkinTandem"><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></a></header>
  <main className="main legal" lang={lang}><p className="legal-lang">{lang==='es'?<a href={path+'?lang=en'} lang="en">English</a>:<a href={path+'?lang=es'} lang="es">Español</a>}</p><h1>{title}</h1>{dated&&<p className="muted">{(lang==='es'?'Versión del ':'Version of ')+legalDate(lang,date)}</p>}{children}</main><SiteFooter lang={lang}/></>;
}
