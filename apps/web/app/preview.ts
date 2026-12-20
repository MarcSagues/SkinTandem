import {safeInspectLink} from './api-types';
// Send only an item certificate, never an account, asset ID, or trade URL.
export function inspectURL(value?:string|null){
 const link=safeInspectLink(value);
 return link?link.replace('steam://run/730//','steam://rungame/730/76561202255233023/'):null;
}
export function renderURL(value:string|null,view:'front'|'back',key?:string){
 const inspect=inspectURL(value);
 if(!inspect||!key||!/^cs2pk_[a-zA-Z0-9_-]{1,58}$/.test(key))return null;
 const params=new URLSearchParams({inspect:inspect.replace('%20',' '),view,bg:'transparent',w:'1600',h:'1000',key});
 return 'https://inspekt.gg/api/still?'+params.toString().replace(/\+/g,'%20');
}
