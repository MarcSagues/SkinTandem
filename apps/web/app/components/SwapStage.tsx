'use client';
import {useState} from 'react';
import {tr} from '../i18n';
import {money} from '../currency';
import {Pic,Seam,type Picture} from './Swap';
export type PublicListing=Picture&{listing_id:string;wear:string|null;price_minor:number};
export type Now={total:number;items:PublicListing[]};
/** S26-AD: the product in one picture. Real listings when there are enough; until then, two example skins without a price. */
const EXAMPLE:StageItem[]=[{title:'★ Butterfly Knife | Doppler',catalog_key:'butterfly',price_minor:null},{title:'★ Karambit | Tiger Tooth',catalog_key:'tigertooth',price_minor:null},{title:'★ Sport Gloves | Vice',catalog_key:'vice',price_minor:null}];
type StageItem=Picture&{price_minor:number|null};
export default function SwapStage({items}:{items:StageItem[]}){
 const real=items.length>1,pool=real?items:EXAMPLE,[pick,setPick]=useState<[number,number]>([0,1]);
 const at=(n:number)=>pool[n%pool.length]!,give=at(pick[0]),get=at(pick[1]);
 // The next skin that is not already on the other side.
 const next=(side:0|1)=>setPick(p=>{let n=(p[side]+1)%pool.length;if(n===p[side===0?1:0]%pool.length)n=(n+1)%pool.length;return side===0?[n,p[1]]:[p[0],n]});
 const slab=(side:0|1,x:StageItem)=><button type="button" className={'slab '+(side===0?'slab-give':'slab-get')} onClick={()=>next(side)}>
  <span className="slab-side">{tr(side===0?'You offer':'You receive')}</span><Pic key={x.title+x.price_minor} size="lg" item={x}/><span className="slab-name">{x.title.replace('★ ','')}</span><span className="sr-only">{tr('Change this skin')}</span></button>;
 return <section className="stage" aria-label={tr('Try a swap')}><div className="stage-slabs">{slab(0,give)}{slab(1,get)}</div>
  {give.price_minor!=null&&get.price_minor!=null&&<Seam give={give.price_minor} get={get.price_minor} giveText={money(give.price_minor)} getText={money(get.price_minor)}/>}
  <p>{real?tr('Skins on the Market now, with their estimated value. Press one to change it.'):tr('An example. Press a skin to change it.')}</p></section>;
}

