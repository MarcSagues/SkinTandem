import {CONTACT_EMAIL,DISCORD_URL} from '../site';
import {locale,translate,type Locale} from '../i18n';
/** Also rendered by the server in the legal pages, which pass their own language. */
export default function SiteFooter({lang=locale}:{lang?:Locale}){
 const t=(text:string)=>translate(lang,text),q=lang==='en'?'':'?lang='+lang;
 return <footer className="site-footer"><p>{t('SkinTandem never holds skins or money. Not affiliated with Valve or Steam.')}</p>
  <nav aria-label="Site"><a href={'/skins'+q}>{t('All skins')}</a><a href={'/how-it-works'+q}>{t('How it works')}</a><a href={'/privacy'+q}>{t('Privacy')}</a><a href={'/terms'+q}>{t('Terms')}</a>{DISCORD_URL&&<a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Discord</a>}{CONTACT_EMAIL&&<a href={'mailto:'+CONTACT_EMAIL}>{t('Contact')}</a>}</nav></footer>;
}
