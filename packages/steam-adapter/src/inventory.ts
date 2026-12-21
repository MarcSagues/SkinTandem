import {phaseForFinish} from './finish-catalog.ts';
import {accessories,type Accessories} from './stickers.ts';
import {indexAssetProperties,readAssetDetails,type AssetDetails} from './asset-properties.ts';
import {certificateFinish,trustedCertificate,placeDecorations} from './certificate.ts';
/**
 * CS2 inventory reader (MVP 0.10, approved by Marc on 2026-12-19: option A).
 *
 * Source: Steam Community's public inventory endpoint
 *   GET https://steamcommunity.com/inventory/{steamId64}/730/2?l=english&count=N[&start_assetid=X]
 * It is the endpoint Steam's own inventory page uses. It is not part of the documented Steam Web API:
 * - it only answers for inventories set to Public (private → 403 with body "null");
 * - its rate limit is strict and unpublished (429). Callers must cache and throttle;
 * - it carries no prices. Optional asset details may be present.
 * Egress policy, as for OpenID: one fixed host, HTTPS, no redirects, bounded time, size and pages.
 * Unexpected or interrupted responses are UNAVAILABLE. A single terminal page
 * can contain fewer publicly visible assets than its reported inventory total.
 * Only returned, validated assets are observations; the count is not ownership evidence.
 */

export const STEAM_INVENTORY_HOST = 'https://steamcommunity.com';
export const CS2_APP_ID = 730;
export const CS2_CONTEXT_ID = 2;
const PAGE_SIZE = 2000;
const MAX_PAGES = 5; // 10 000 items: more than Steam's default CS2 inventory limit
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export type InventoryFetch = (url: string, init: { method: 'GET'; headers: Record<string, string>; redirect: 'manual'; signal: AbortSignal }) =>
  Promise<{ status: number; headers: { get(name: string): string | null }; text(): Promise<string>; body?: ReadableStream<Uint8Array> | null }>;

export type Category = 'knife' | 'glove' | 'rifle' | 'pistol' | 'sniper' | 'smg' | 'shotgun' | 'machinegun' | 'equipment'
  | 'sticker' | 'agent' | 'charm' | 'container' | 'graffiti' | 'musickit' | 'patch' | 'collectible' | 'tool' | 'other';

export interface SteamInventoryItem {
  readonly assetId: string;
  readonly marketHashName: string;
  /** market_hash_name without the exterior suffix, e.g. "AK-47 | Redline". */
  readonly title: string;
  readonly category: Category;
  /** FN, MW, FT, WW, BS, or "No wear" for items without an exterior. */
  readonly wear: string;
  readonly tradable: boolean;
  /** Steam economy image path (appended to the Steam CDN image URL), or null. */
  readonly iconPath: string | null;
  /** S07-M: Steam's rarity tag (e.g. "Covert") with its colour, and the collection (ItemSet tag). */
  readonly rarity?: string;
  readonly rarityColor?: string;
  readonly collection?: string;
  readonly details?: AssetDetails;
  readonly attachments?: Accessories;
  readonly paintIndex?: number;
  readonly stickers?: readonly string[];
}

export type SteamInventoryResult =
  | { readonly kind: 'OK'; readonly items: readonly SteamInventoryItem[]; readonly total: number }
  | { readonly kind: 'PRIVATE' }
  | { readonly kind: 'RATE_LIMITED' }
  | { readonly kind: 'UNAVAILABLE' };

const MAX_UINT64=18_446_744_073_709_551_615n;
const isAssetId=(v:unknown):v is string=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v)&&BigInt(v)<=MAX_UINT64;
export const isSteamId=(v:unknown):v is string=>typeof v==='string'&&/^[1-9][0-9]{16}$/.test(v)&&BigInt(v)>76_561_197_960_265_728n&&BigInt(v)<=76_561_202_255_233_023n;
const isInstanceId=(v:unknown)=>v==='0'||isAssetId(v);
const ICON_PATH = /^[A-Za-z0-9_-]{1,2048}$/;
const WEARS: Record<string, string> = { WearCategory0: 'FN', WearCategory1: 'MW', WearCategory2: 'FT', WearCategory3: 'WW', WearCategory4: 'BS' };
// S07-F: Steam's Type tag (the internal names Steam's own market filters use). Anything unknown stays 'other'.
const TYPES: Record<string, Category> = {
  CSGO_Type_Knife: 'knife', Type_Hands: 'glove', CSGO_Type_Rifle: 'rifle', CSGO_Type_Pistol: 'pistol',
  CSGO_Type_SniperRifle: 'sniper', CSGO_Type_SMG: 'smg', CSGO_Type_Shotgun: 'shotgun', CSGO_Type_Machinegun: 'machinegun',
  CSGO_Type_Equipment: 'equipment', CSGO_Tool_Sticker: 'sticker', Type_CustomPlayer: 'agent', CSGO_Tool_Keychain: 'charm',
  CSGO_Type_WeaponCase: 'container', CSGO_Type_Spray: 'graffiti', CSGO_Type_MusicKit: 'musickit', CSGO_Tool_Patch: 'patch',
  CSGO_Type_Collectible: 'collectible', CSGO_Type_Tool: 'tool', CSGO_Tool_Name_TagTag: 'tool', CSGO_Tool_WeaponCase_KeyTag: 'tool',
  CSGO_Type_Ticket: 'tool', CSGO_Tool_GiftTag: 'tool',
};

export function inventoryPageUrl(steamId64: string, startAssetId?: string): string {
  if (!isSteamId(steamId64)) throw new Error('Invalid SteamID64');
  if (startAssetId !== undefined && !isAssetId(startAssetId)) throw new Error('Invalid asset id');
  const url = new URL(`/inventory/${steamId64}/${CS2_APP_ID}/${CS2_CONTEXT_ID}`, STEAM_INVENTORY_HOST);
  url.searchParams.set('l', 'english');
  url.searchParams.set('count', String(PAGE_SIZE));
  if (startAssetId) url.searchParams.set('start_assetid', startAssetId);
  return url.href;
}

type Page = { items: SteamInventoryItem[]; total: number; more: boolean; lastAssetId?: string };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : undefined);

/** Parses one page. Returns null when the body is not a well-formed successful inventory page. */
export function parseInventoryPage(body: unknown): Page | null {
  if (!isObject(body) || body.success !== 1) return null;
  const total = typeof body.total_inventory_count === 'number' && Number.isSafeInteger(body.total_inventory_count) && body.total_inventory_count >= 0 ? body.total_inventory_count : null;
  if (total === null || total > PAGE_SIZE * MAX_PAGES) return null;
  // An empty inventory has no assets/descriptions keys at all.
  const assets = body.assets === undefined ? [] : body.assets, descriptions = body.descriptions === undefined ? [] : body.descriptions;
  if (!Array.isArray(assets) || !Array.isArray(descriptions) || assets.length > PAGE_SIZE || descriptions.length > PAGE_SIZE || assets.length > total) return null;
  const byClass = new Map<string, Record<string, unknown>>();
  for (const d of descriptions) {
    if (!isObject(d)) return null;
    const classId = str(d.classid), instanceId = str(d.instanceid) ?? '0';
    if (!isAssetId(classId) || !isInstanceId(instanceId) || str(d.appid)!==String(CS2_APP_ID)) return null;
    const key=`${classId}_${instanceId}`;
    if(byClass.has(key)) return null;
    byClass.set(key, d);
  }
  const items: SteamInventoryItem[] = [];
  const actionByAsset=new Map<string,unknown>();
  const pageIds=new Set<string>();
  for (const a of assets) {
    if (!isObject(a)) return null;
    const assetId = str(a.assetid), classId = str(a.classid), instanceId = str(a.instanceid) ?? '0';
    if (!isAssetId(assetId) || !isAssetId(classId) || !isInstanceId(instanceId) || pageIds.has(assetId) || str(a.amount)!=='1') return null;
    pageIds.add(assetId);
    if (str(a.appid) !== String(CS2_APP_ID) || str(a.contextid) !== String(CS2_CONTEXT_ID)) return null;
    const d = byClass.get(`${classId}_${instanceId}`);
    if (!d) return null;
    const item = toItem(assetId, d);
    if (!item) return null;
    const index=str(a.paint_index??a.paintindex);
    const exact=index&&/^[1-9][0-9]{0,8}$/.test(index)&&phaseForFinish(item.marketHashName,Number(index));
    items.push(exact?Object.freeze({...item,paintIndex:Number(index)}):item);actionByAsset.set(assetId,d.actions);
  }
  const properties=indexAssetProperties(body.asset_properties,pageIds,PAGE_SIZE);
  const enriched=items.map(item=>{
   const raw=properties.get(item.assetId),details=readAssetDetails(raw,item.wear,actionByAsset.get(item.assetId));
   // ADR-011: Doppler phase from the certificate Steam returned for this asset, cross-checked with its seed and float.
   const paintIndex=item.paintIndex??certificateFinish(raw,item.marketHashName,details);
   // S07-E: sticker slot/wear and charm pattern from the same trusted certificate.
   const attachments=placeDecorations(item.attachments,item.attachments?trustedCertificate(raw,details):null);
   const withFinish=paintIndex!=null&&item.paintIndex==null||attachments!==item.attachments?{...item,...(paintIndex!=null?{paintIndex}:{}),...(attachments?{attachments}:{})}:item;
   return details.float!==null||details.paintSeed!==null||details.inspectLink!==null?Object.freeze({...withFinish,details:Object.freeze(details)}):withFinish===item?item:Object.freeze(withFinish)});
  if(body.more_items!==undefined&&![0,1,false,true].includes(body.more_items as number|boolean))return null;
  const more = body.more_items === 1 || body.more_items === true;
  const lastAssetId = str(body.last_assetid);
  if (more && (!isAssetId(lastAssetId) || !items.length || items.length>=total || items[items.length-1]?.assetId!==lastAssetId)) return null;
  return { items:enriched, total, more, lastAssetId };
}

function toItem(assetId: string, d: Record<string, unknown>): SteamInventoryItem | null {
  const marketHashName = typeof d.market_hash_name === 'string' ? d.market_hash_name.trim() : '';
  if (!marketHashName || marketHashName.length > 200 || /[\x00-\x1f\x7f]/.test(marketHashName) || ![0,1,true,false].includes(d.tradable as number|boolean)) return null;
  const tags = Array.isArray(d.tags) ? d.tags.filter(isObject) : [];
  const tag = (category: string) => tags.find(t => t.category === category);
  const typeTag = str(tag('Type')?.internal_name) ?? '';
  const wear = WEARS[str(tag('Exterior')?.internal_name) ?? ''] ?? 'No wear';
  const title = marketHashName.replace(/ \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/, '');
  const icon = typeof d.icon_url === 'string' && ICON_PATH.test(d.icon_url) ? d.icon_url : null;
  // S07-M: display text only; bounded and free of control characters. The colour must be a plain 6-digit hex.
  const label=(v:unknown,max:number)=>{const s=typeof v==='string'?v.trim():'';return s&&s.length<=max&&!/[\x00-\x1f\x7f<>]/.test(s)?s:undefined};
  const rarityTag=tag('Rarity'),rarity=label(rarityTag?.localized_tag_name??rarityTag?.name,40);
  const rarityColor=rarity&&typeof rarityTag?.color==='string'&&/^[0-9a-fA-F]{6}$/.test(rarityTag.color)?rarityTag.color.toLowerCase():undefined;
  const collection=label(tag('ItemSet')?.localized_tag_name??tag('ItemSet')?.name,80);
  const attachments = (wear!=='No wear'||/ \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/.test(marketHashName)) && !['CSGO_Type_Knife','Type_Hands','CSGO_Tool_Sticker','CSGO_Tool_Keychain'].includes(typeTag)
    ? accessories(d.descriptions) : undefined;
  const stickers=attachments?.stickers.map(x=>x.name);
  return Object.freeze({
    ...(stickers?.length ? {stickers} : {}),
    ...(attachments && (attachments.charms.length||attachments.stickers.some(x=>x.icon))?{attachments}:{}),
    assetId, marketHashName, title, category: TYPES[typeTag] ?? 'other', wear,
    tradable: d.tradable === 1 || d.tradable === true, iconPath: icon,
    ...(rarity?{rarity}:{}),...(rarityColor?{rarityColor}:{}),...(collection?{collection}:{}),
  });
}

export class SteamInventoryClient {
  constructor(private readonly fetchImpl: InventoryFetch = fetch as unknown as InventoryFetch, private readonly timeoutMs = 10_000) {}

  async fetchInventory(steamId64: string): Promise<SteamInventoryResult> {
    if (!isSteamId(steamId64)) return { kind: 'UNAVAILABLE' };
    const items: SteamInventoryItem[] = [];
    const seen = new Set<string>();
    let start: string | undefined, total: number|undefined;
    const cursors=new Set<string>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await this.getPage(inventoryPageUrl(steamId64, start));
      if (res.kind !== 'PAGE') return res;
      if(total===undefined)total=res.page.total;
      if(res.page.total!==total)return {kind:'UNAVAILABLE'};
      for(const item of res.page.items){
        if(seen.has(item.assetId))return {kind:'UNAVAILABLE'};
        seen.add(item.assetId);items.push(item);
      }
      if(items.length>total)return {kind:'UNAVAILABLE'};
      if(!res.page.more){
        // Live 0.15 validation: a successful single terminal page reported 174
        // total, but exposed 171 assets. Steam's public visibility can differ
        // from the owner's inventory. Accept only the observed, validated assets.
        // Keep the strict exact-count rule for paginated/oversized inventories;
        // never turn a positive reported count with no assets into an empty sync.
        const terminalVisibilityGap=page===0&&total<=PAGE_SIZE&&items.length>0&&items.length<total;
        return items.length===total||terminalVisibilityGap?{kind:'OK',items:Object.freeze(items),total}:{kind:'UNAVAILABLE'};
      }
      if(items.length>=total||!res.page.lastAssetId||cursors.has(res.page.lastAssetId))return {kind:'UNAVAILABLE'};
      cursors.add(res.page.lastAssetId);start=res.page.lastAssetId;
    }
    // Too large to read whole: never present a truncated inventory as complete.
    return { kind: 'UNAVAILABLE' };
  }

  private async getPage(url: string): Promise<{ kind: 'PAGE'; page: Page } | Exclude<SteamInventoryResult, { kind: 'OK' }>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Steam inventory timed out')), this.timeoutMs);
    let status: number, text: string;
    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers: { accept: 'application/json', 'user-agent': 'SkinTandem/0.10 (+inventory sync)' },
        redirect: 'manual',
        signal: controller.signal,
      });
      status = res.status;
      if (Number(res.headers.get('content-length') ?? '0') > MAX_RESPONSE_BYTES) return { kind: 'UNAVAILABLE' };
      // A Content-Length header is optional/untrusted. Bound actual bytes from
      // the native fetch stream, including chunked responses. Text-only is the
      // injected unit-test transport seam, not a live response.
      if(res.body){
        const reader=res.body.getReader(), chunks:Uint8Array[]=[];let bytes=0;
        try{
          while(true){const chunk=await reader.read();if(chunk.done)break;
            bytes+=chunk.value.byteLength;if(bytes>MAX_RESPONSE_BYTES){controller.abort();return {kind:'UNAVAILABLE'}}
            chunks.push(chunk.value);
          }
          text=Buffer.concat(chunks).toString('utf8');
        }finally{reader.releaseLock()}
      }else{text=await res.text();if(Buffer.byteLength(text,'utf8')>MAX_RESPONSE_BYTES)return {kind:'UNAVAILABLE'}}
    } catch { return { kind: 'UNAVAILABLE' }; }
    finally { clearTimeout(timer); }
    if (status === 429) return { kind: 'RATE_LIMITED' };
    // Private (or friends-only) inventories answer 403 with "null".
    if (status === 403 || status === 401) return { kind: 'PRIVATE' };
    if (status !== 200 || text.length > MAX_RESPONSE_BYTES) return { kind: 'UNAVAILABLE' };
    let body: unknown;
    try { body = JSON.parse(text); } catch { return { kind: 'UNAVAILABLE' }; }
    if (body === null) return { kind: 'PRIVATE' };
    const page = parseInventoryPage(body);
    return page ? { kind: 'PAGE', page } : { kind: 'UNAVAILABLE' };
  }
}

/** Steam CDN image URL for an icon path. Only ever built from a validated path. */
export const steamIconUrl = (iconPath: string) =>
  ICON_PATH.test(iconPath) ? `https://community.cloudflare.steamstatic.com/economy/image/${iconPath}/256fx256f` : null;
