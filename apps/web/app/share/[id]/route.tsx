// S20-E: the 1200×630 picture a chat or social network shows for a listing's link.
import {ImageResponse} from 'next/og';
import {BRAND_COLOR,LOGO_PATH,LOGO_VIEWBOX} from '../../components/Brandmark';
import {drawable,readListing,listingPreview,listingImage,rarityHex} from '../../public-listing';
/** The skin's picture, or null: the card is still useful without it. */
async function picture(url:string|null):Promise<string|null>{
 if(!url)return null;
 try{const r=await fetch(url,{next:{revalidate:86_400},signal:AbortSignal.timeout(4000)}),type=r.headers.get('content-type')??'';
  if(!r.ok||!/^image\/(png|jpeg)$/.test(type))return null;
  const body=await r.arrayBuffer();return body.byteLength>2_000_000?null:`data:${type};base64,${Buffer.from(body).toString('base64')}`}
 catch{return null}
}
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const listing=await readListing((await params).id);
 if(!listing)return new Response('Not found',{status:404});
 const {title,facts,price}=listingPreview(listing),image=await picture(listingImage(listing)),color=rarityHex(listing);
 const [weapon,...rest]=drawable(title).split(' | '),name=rest.join(' | ');
 return new ImageResponse(<div style={{width:'100%',height:'100%',display:'flex',background:'#151514',color:'#f4f1e8'}}>
  <div style={{width:600,height:'100%',display:'flex',flexDirection:'column',padding:'56px 0 52px 60px'}}>
   <div style={{display:'flex',alignItems:'center'}}>
    <svg width="50" height="46" viewBox={LOGO_VIEWBOX}><path fill={BRAND_COLOR} d={LOGO_PATH}/></svg>
    <span style={{marginLeft:16,fontSize:32,letterSpacing:1}}>SKINTANDEM</span>
   </div>
   <div style={{display:'flex',flexDirection:'column',marginTop:'auto',marginBottom:'auto'}}>
    {name?<span style={{fontSize:34,color:'#b9b6ab'}}>{weapon}</span>:null}
    <span style={{fontSize:(name||weapon!).length>22?50:66,lineHeight:1.1,marginTop:6}}>{name||weapon}</span>
    <span style={{fontSize:28,color:'#b9b6ab',marginTop:18}}>{facts.join(' · ')}</span>
    {price?<div style={{display:'flex',alignItems:'baseline',marginTop:26}}><span style={{fontSize:58,color:BRAND_COLOR}}>{price}</span><span style={{fontSize:26,color:'#b9b6ab',marginLeft:14}}>est.</span></div>:null}
   </div>
   <span style={{fontSize:27,color:'#b9b6ab'}}>Offer your skins for it. No fees.</span>
  </div>
  <div style={{width:600,height:'100%',display:'flex',alignItems:'center',justifyContent:'center',background:`linear-gradient(180deg, #1f1f1c 0%, ${color}88 100%)`,borderBottom:`14px solid ${color}`}}>
   {image?<img src={image} width={540} height={405} style={{objectFit:'contain'}} alt=""/>:null}
  </div>
 </div>,{width:1200,height:630,headers:{'Cache-Control':'public, max-age=300, s-maxage=300'}});
}
