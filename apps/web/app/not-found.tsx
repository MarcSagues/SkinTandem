import Brandmark from './components/Brandmark';
import SiteFooter from './components/SiteFooter';
export default function NotFound(){
 return <><header className="topbar"><a className="brand" href="/" aria-label="SkinTandem home"><Brandmark/><span className="wordmark">SKIN<em>TANDEM</em></span></a></header>
  <main className="main"><div className="empty"><h1>Page not found</h1><p>This address does not exist. The link may be incomplete.</p><p><a className="btn primary" href="/market">Go to the Market</a></p></div></main><SiteFooter/></>;
}
