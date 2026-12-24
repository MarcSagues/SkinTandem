import {tr} from './i18n';
// S07-F: one list for the market rail, filters, listing wants and requests. Must match the API
// (packages/contracts Category); apps/api/test/item-categories.test.ts checks it (S07-G).
export type ItemCategory='knife'|'glove'|'rifle'|'pistol'|'sniper'|'smg'|'shotgun'|'machinegun'|'equipment'
 |'sticker'|'agent'|'charm'|'container'|'graffiti'|'musickit'|'patch'|'collectible'|'tool'|'other';
type Entry={id:ItemCategory;name:string;singular:string;image?:string;group:'weapons'|'items'};
export const ITEM_CATEGORIES:readonly Entry[]=[
 {id:'knife',name:tr('Knives'),singular:tr('knife'),image:'butterfly.png',group:'weapons'},
 {id:'glove',name:tr('Gloves'),singular:tr('glove'),image:'vice.png',group:'weapons'},
 {id:'rifle',name:tr('Rifles'),singular:tr('rifle'),image:'vulcan.png',group:'weapons'},
 {id:'pistol',name:tr('Pistols'),singular:tr('pistol'),image:'fade.png',group:'weapons'},
 {id:'sniper',name:tr('Snipers'),singular:tr('sniper'),image:'gungnir.png',group:'weapons'},
 {id:'smg',name:tr('SMGs'),singular:tr('SMG'),group:'weapons'},
 {id:'shotgun',name:tr('Shotguns'),singular:tr('shotgun'),group:'weapons'},
 {id:'machinegun',name:tr('Machine guns'),singular:tr('machine gun'),group:'weapons'},
 {id:'equipment',name:tr('Zeus x27'),singular:tr('Zeus x27'),group:'weapons'},
 {id:'sticker',name:tr('Stickers'),singular:tr('sticker'),group:'items'},
 {id:'agent',name:tr('Agents'),singular:tr('agent'),group:'items'},
 {id:'charm',name:tr('Charms'),singular:tr('charm'),group:'items'},
 {id:'container',name:tr('Cases & capsules'),singular:tr('case or capsule'),group:'items'},
 {id:'graffiti',name:tr('Graffiti'),singular:tr('graffiti'),group:'items'},
 {id:'musickit',name:tr('Music kits'),singular:tr('music kit'),group:'items'},
 {id:'patch',name:tr('Patches'),singular:tr('patch'),group:'items'},
 {id:'collectible',name:tr('Collectibles'),singular:tr('collectible'),group:'items'},
 {id:'tool',name:tr('Keys, tags & tools'),singular:tr('key, tag or tool'),group:'items'},
 {id:'other',name:tr('Other items'),singular:tr('other item'),group:'items'},
];
export const CATEGORY_IDS:readonly ItemCategory[]=ITEM_CATEGORIES.map(c=>c.id);
export const categorySingular=(id:string|null|undefined)=>ITEM_CATEGORIES.find(c=>c.id===id)?.singular??id??'item';
/** Market rail: weapons always; other item types only when something is listed or it is the active filter. */
// S10-L: the five main weapon types (with their own artwork) always show; any other type only when something is listed.
export const railCategories=(counts:Readonly<Record<string,number>>,active:string)=>ITEM_CATEGORIES.filter(c=>c.image!==undefined||(counts[c.id]??0)>0||c.id===active);
/** Skins have exterior, float and pattern; other item types do not. */
export const isSkinCategory=(id:string|null|undefined)=>ITEM_CATEGORIES.some(c=>c.id===id&&c.group==='weapons');
/** S26-B (Marc, like CSFloat): fewer tabs, some with several categories inside. The same groups as the API (contracts CATEGORY_GROUPS). */
export const GROUPS:Readonly<Record<string,readonly ItemCategory[]>>={rifles:['rifle','sniper'],heavy:['shotgun','machinegun'],more:['graffiti','equipment','tool','other']};
export const inGroup=(tab:string|null|undefined):readonly string[]=>tab?GROUPS[tab]??[tab]:[];
/** S10-R (Marc): the top bar always shows every category, whatever the search or filters, in this order. Short names: it has to fit. */
export const topBarCategories=():{id:string;name:string}[]=>[['rifles',tr('Rifles')],['pistol',tr('Pistols')],['smg',tr('SMGs')],['heavy',tr('Heavy')],['knife',tr('Knives')],['glove',tr('Gloves')],['agent',tr('Agents')],['container',tr('Cases')],['sticker',tr('Stickers')],['charm',tr('Charms')],['patch',tr('Patches')],['collectible',tr('Collectibles')],['musickit',tr('Music')],['more',tr('More')]].map(([id,name])=>({id:id!,name:name!}));
/** The name of a category or of a tab that joins several. */
export const categoryName=(id:string)=>topBarCategories().find(c=>c.id===id)?.name??ITEM_CATEGORIES.find(c=>c.id===id)?.name??id;
/** Weapons of an open tab, whatever categories it joins. */
export const tabWeapons=(tab:string,weapons:Readonly<Record<string,Record<string,number>>>|undefined)=>Object.assign({},...inGroup(tab).map(id=>weapons?.[id]??{})) as Record<string,number>;
/** S06-I: «any knife». Gloves come in pairs in Spanish, so they have their own sentence. */
export const anyCategory=(id:string|null|undefined)=>id==='glove'?tr('Any glove'):tr('Any {0}',categorySingular(id));
