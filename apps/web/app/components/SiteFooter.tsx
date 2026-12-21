import {CONTACT_EMAIL} from '../site';
export default function SiteFooter(){
 return <footer className="site-footer"><p>SkinTandem never holds skins or money. Not affiliated with Valve or Steam.</p>
  <nav aria-label="Site"><a href="/privacy">Privacy</a><a href="/terms">Terms</a>{CONTACT_EMAIL&&<a href={'mailto:'+CONTACT_EMAIL}>Contact</a>}</nav></footer>;
}
