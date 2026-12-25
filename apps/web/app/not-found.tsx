import {headers} from 'next/headers';
import Brandmark from './components/Brandmark';
import SiteFooter from './components/SiteFooter';
import {pickLocale} from './i18n';
export default async function NotFound(){
 const lang=pickLocale(null,((await headers()).get('accept-language')??'').split(',')),es=lang==='es';
 return <><header className="topbar"><a className="brand" href="/" aria-label="SkinTandem"><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></a></header>
  <main className="main" lang={lang}><div className="empty"><h1>{es?'Esta página no existe':'Page not found'}</h1><p>{es?'Puede que el enlace esté incompleto.':'This address does not exist. The link may be incomplete.'}</p><p><a className="btn primary" href="/market">{es?'Ir al mercado':'Go to the Market'}</a></p></div></main><SiteFooter lang={lang}/></>;
}
