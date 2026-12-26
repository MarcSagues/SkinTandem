import type {Metadata} from 'next';
import {legalLocale,type LegalProps} from '../components/LegalPage';
import {languages} from '../sitemap';
import {readSkins} from '../public-skins';
import {euros,rarityVar} from '../skin-slug';
import SkinsShell,{SkinPicture} from './SkinsShell';
// S26-S: every skin somebody offers right now, for people and search engines. The Market itself needs JavaScript; this does not.
export async function generateMetadata(props:LegalProps):Promise<Metadata>{const es=await legalLocale(props)==='es';
 return {title:es?'Skins de CS2 para intercambiar':'CS2 skins to trade',description:es?'Las skins de CS2 que otros jugadores cambian ahora mismo en SkinTandem. Ofreces las tuyas y completáis en Steam, sin comisiones.':'The CS2 skins other players are trading right now on SkinTandem. Offer yours and complete it on Steam, with no fees.',alternates:{canonical:es?'/skins?lang=es':'/skins',languages:languages('/skins')}}}
export default async function Page(props:LegalProps){
 const lang=await legalLocale(props),es=lang==='es',skins=await readSkins(),q=es?'?lang=es':'?lang=en';
 return <SkinsShell lang={lang} path="/skins"><h1>{es?'Skins de CS2 para intercambiar':'CS2 skins to trade'}</h1>
  <p>{es?'Esto es lo que ofrecen otros jugadores ahora mismo. Eliges una, ofreces las tuyas y completáis el cambio en Steam. No cobramos comisión ni guardamos skins.':'This is what other players offer right now. Pick one, offer yours and complete the swap on Steam. We charge no fee and never hold skins.'}</p>
  {skins.length?<ul className="skins-grid">{skins.slice(0,600).map((x,i)=><li key={x.slug}><a href={'/skins/'+x.slug+q} style={rarityVar(x.color)}><span className="skins-pic"><SkinPicture icon={x.icon} title={x.name} eager={i<4}/></span><span className="skins-text"><strong>{x.name}</strong>{x.minPrice!==null&&<b>{es?'desde ':'from '}{euros(x.minPrice,lang)}</b>}<small>{x.count===1?(es?'1 anuncio':'1 listing'):x.count+(es?' anuncios':' listings')}</small></span></a></li>)}</ul>
  :<p>{es?'Ahora mismo no hay skins publicadas. ':'There are no skins listed right now. '}<a href="/market">{es?'Publica la tuya':'List yours'}</a>.</p>}
 </SkinsShell>;
}
