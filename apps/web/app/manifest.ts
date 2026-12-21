import type {MetadataRoute} from 'next';
/** Lets people add SkinTandem to their home screen with its own icon and name. */
export default function manifest():MetadataRoute.Manifest{return {name:'SkinTandem',short_name:'SkinTandem',description:'Trade CS2 skins directly with other players.',start_url:'/market',scope:'/',display:'standalone',background_color:'#151514',theme_color:'#151514',
 icons:[{src:'/assets/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/assets/icon-512.png',sizes:'512x512',type:'image/png'},{src:'/assets/icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]}}
