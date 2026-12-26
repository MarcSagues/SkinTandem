import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {cache} from 'react';
import {legalLocale} from '../../components/LegalPage';
import {languages} from '../../sitemap';
import {readSkin} from '../../public-skins';
import {euros,rarityVar} from '../../skin-slug';
import SkinsShell,{SkinPicture} from '../SkinsShell';
type Props={params:Promise<{slug:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
const skinOf=cache(async(slug:string)=>readSkin(slug));
const WEARS={en:{FN:'Factory New',MW:'Minimal Wear',FT:'Field-Tested',WW:'Well-Worn',BS:'Battle-Scarred'},es:{FN:'Recién fabricado (Factory New)',MW:'Casi nuevo (Minimal Wear)',FT:'Algo desgastado (Field-Tested)',WW:'Bastante desgastado (Well-Worn)',BS:'Deplorable (Battle-Scarred)'}} as const;
const known=(w:string)=>w as keyof typeof WEARS.en;
export async function generateMetadata(props:Props):Promise<Metadata>{
 const {slug}=await props.params,skin=await skinOf(slug);if(!skin)return {title:'Page not found',robots:{index:false}};
 const lang=await legalLocale(props),es=lang==='es',path='/skins/'+slug;
 const from=skin.minPrice!==null?(es?` Valor estimado desde ${euros(skin.minPrice,lang)}.`:` Estimated value from ${euros(skin.minPrice,lang)}.`):'';
 const title=es?`Cambiar ${skin.name} por tus skins`:`Trade for ${skin.name}`;
 const description=es?(skin.count?`${skin.count===1?'Un jugador cambia':skin.count+' anuncios de'} ${skin.name} en SkinTandem.${from} Ofrece tus skins, sin comisiones.`:`Busca ${skin.name} en SkinTandem y cámbiala por tus skins, sin comisiones.`)
  :(skin.count?`${skin.count===1?'1 listing':skin.count+' listings'} of ${skin.name} on SkinTandem.${from} Offer your skins for it, with no fees.`:`Look for ${skin.name} on SkinTandem and trade your skins for it, with no fees.`);
 // With nobody offering it, the page helps whoever arrives but has nothing to add to a search engine.
 return {title,description,alternates:{canonical:es?path+'?lang=es':path,languages:languages(path)},openGraph:{title,description,type:'website',siteName:'SkinTandem',url:path},...(skin.count?{}:{robots:{index:false,follow:true}})};
}
export default async function Page(props:Props){
 const {slug}=await props.params,skin=await skinOf(slug);if(!skin)notFound();
 const lang=await legalLocale(props),es=lang==='es',q=es?'?lang=es':'?lang=en',wears=(['FN','MW','FT','WW','BS'] as const).filter(w=>skin.wears[w]);
 return <SkinsShell lang={lang} path={'/skins/'+slug}>
  <p className="skins-crumb"><a href={'/skins'+q}>{es?'Todas las skins':'All skins'}</a></p>
  <div className="skins-hero" style={rarityVar(skin.color)}><div><h1>{skin.name}</h1>
   <p>{skin.count?(es?<>Hay {skin.count===1?'un anuncio':skin.count+' anuncios'} de esta skin{skin.minPrice!==null&&<>, con un valor estimado desde <strong>{euros(skin.minPrice,lang)}</strong></>}. Ofrece las tuyas a cambio: lo acordáis aquí y lo completáis en Steam.</>
     :<>There {skin.count===1?'is 1 listing':`are ${skin.count} listings`} of this skin{skin.minPrice!==null&&<>, with an estimated value from <strong>{euros(skin.minPrice,lang)}</strong></>}. Offer yours for it: you agree here and complete it on Steam.</>)
    :(es?'Ahora mismo nadie la ofrece. Di que la buscas y quien la tenga podrá escribirte.':'Nobody offers it right now. Say you are looking for it and whoever has it can write to you.')}</p>
   <div className="skins-actions">{skin.count?<a className="btn primary" href={'/market?listing='+encodeURIComponent(skin.listings[0]!.listing_id)}>{es?'Hacer una oferta':'Make an offer'}</a>:<a className="btn primary" href="/looking-for">{es?'Decir que la busco':'Say I am looking for it'}</a>}<a className="btn outline" href={'/how-it-works'+q}>{es?'Cómo funciona':'How it works'}</a></div></div>
   <figure><SkinPicture icon={skin.icon} title={skin.name} size="512fx384f" eager/></figure></div>
  {wears.length>0&&<><h2>{es?'Por desgaste':'By wear'}</h2><table className="skins-wears"><thead><tr><th>{es?'Desgaste':'Wear'}</th><th>{es?'Anuncios':'Listings'}</th><th>{es?'Estimación desde':'Estimated from'}</th></tr></thead><tbody>{wears.map(w=><tr key={w}><td>{WEARS[lang][w]}</td><td>{skin.wears[w]!.count}</td><td>{skin.wears[w]!.minPrice===null?'—':euros(skin.wears[w]!.minPrice!,lang)}</td></tr>)}</tbody></table></>}
  {skin.listings.length>0&&<><h2>{es?'En el mercado':'On the Market'}</h2><ul className="skins-grid">{skin.listings.map(x=><li key={x.listing_id}><a href={'/market?listing='+encodeURIComponent(x.listing_id)} style={rarityVar(skin.color)}><span className="skins-pic"><SkinPicture icon={x.icon_path??skin.icon} title={x.title}/></span><span className="skins-text"><strong>{x.title}</strong>{x.price_known!==false&&x.price_minor>0&&<b>{euros(x.price_minor,lang)}</b>}<small>{[WEARS.en[known(x.wear)],x.phase,x.float!=null?'Float '+Number(x.float).toFixed(4):null].filter(Boolean).join(' · ')}</small></span></a></li>)}</ul></>}
  <p style={{marginTop:24}}>{es?'Los precios son estimaciones para comparar skins, no ofertas de venta. SkinTandem no compra ni vende.':'Prices are estimates to compare skins, not offers to sell. SkinTandem does not buy or sell.'}</p>
 </SkinsShell>;
}
