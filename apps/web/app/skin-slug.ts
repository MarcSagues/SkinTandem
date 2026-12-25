/** The address of a skin: lower case letters, digits and hyphens. */
export const slugOk=(s:string)=>/^[a-z0-9-]{1,120}$/.test(s);
/** Steam's picture, only for a path Steam itself could have given. */
export const steamIcon=(path:string|null|undefined,size='256fx192f')=>path&&/^[A-Za-z0-9_-]{1,2048}$/.test(path)?`https://community.cloudflare.steamstatic.com/economy/image/${path}/${size}`:null;
export const rarityVar=(color:string|null|undefined)=>color&&/^[0-9a-f]{6}$/i.test(color)?{['--rarity' as string]:'#'+color}:undefined;
export const euros=(minor:number,lang:'en'|'es')=>(minor/100).toLocaleString(lang==='es'?'es-ES':'en-GB',{style:'currency',currency:'EUR'});
