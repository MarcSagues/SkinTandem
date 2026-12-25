import type {ReactNode} from 'react';
import Brandmark from '../components/Brandmark';
import SiteFooter from '../components/SiteFooter';
import {steamIcon} from '../skin-slug';
import './skins.css';
/** S26-S: header, language link and footer of the public skin pages. */
export default function SkinsShell({lang,path,children}:{lang:'en'|'es';path:string;children:ReactNode}){
 const es=lang==='es';
 return <><header className="topbar"><a className="brand" href="/" aria-label="SkinTandem"><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></a><div className="topright"><a className="btn primary" href="/market">{es?'Ver el mercado':'See the Market'}</a></div></header>
  <main className="main skins-page" lang={lang}><p className="legal-lang">{es?<a href={path+'?lang=en'} lang="en">English</a>:<a href={path+'?lang=es'} lang="es">Español</a>}</p>{children}</main><SiteFooter lang={lang}/></>;
}
export function SkinPicture({icon,title,size,eager=false}:{icon:string|null|undefined;title:string;size?:string;eager?:boolean}){
 const src=steamIcon(icon,size);
 return src?<img src={src} alt={title} width={256} height={192} loading={eager?'eager':'lazy'} fetchPriority={eager?'high':undefined} referrerPolicy="no-referrer"/>:null;
}
