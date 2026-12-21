import type {ReactNode} from 'react';
import SiteFooter from './SiteFooter';
import {CONTACT_EMAIL,LEGAL_UPDATED,OPERATOR_NAME} from '../site';
export function Operator(){
 return OPERATOR_NAME&&CONTACT_EMAIL?<p>SkinTandem is run by <strong>{OPERATOR_NAME}</strong>. Contact: <a href={'mailto:'+CONTACT_EMAIL}>{CONTACT_EMAIL}</a>.</p>
  :<p className="safety-notice" role="note">This installation has no operator or contact address configured. It is not ready for public use.</p>;
}
export default function LegalPage({title,children}:{title:string;children:ReactNode}){
 return <><header className="topbar"><a className="brand" href="/" aria-label="SkinTandem home"><span className="brandmark"><i/><i/></span><span className="wordmark">SKIN<em>TANDEM</em></span></a></header>
  <main className="main legal"><h1>{title}</h1><p className="muted">Last updated: {LEGAL_UPDATED}</p>{children}</main><SiteFooter/></>;
}
