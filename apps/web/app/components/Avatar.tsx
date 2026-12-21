import {useState} from 'react';
import {avatarOf,avatarUrl} from '../api-types';
/** S06-G: Steam picture of a trader, or their initials when there is none or it does not load. Always next to the name. */
export default function Avatar({name,hash,id,className='',size='medium'}:{name:string;hash?:string|null;id?:string;className?:string;size?:'medium'|'full'}){
 const url=avatarUrl(hash??avatarOf(id),size),[failed,setFailed]=useState<string|null>(null);
 return <span className={'avatar '+className} aria-hidden="true">{url&&failed!==url?<img src={url} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>:name.slice(0,2).toUpperCase()}</span>;
}
