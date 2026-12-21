/**
 * S06-G: the public name and avatar of a verified Steam account.
 * Source: Steam Community's public profile page in XML (https://steamcommunity.com/profiles/{steamId64}/?xml=1).
 * Same egress policy as the inventory (ADR-001, ADR-015): one fixed host, HTTPS, no key, bounded time and size. Steam
 * redirects accounts with a custom URL to /id/{name}/; exactly that one redirect is followed, and the answer only
 * counts if it carries the SteamID that was asked for.
 */
import { isSteamId, type InventoryFetch } from './inventory.ts';

export type SteamProfile = { readonly name: string | null; readonly avatarHash: string | null };
export type SteamProfileResult = { readonly kind: 'OK'; readonly profile: SteamProfile } | { readonly kind: 'UNAVAILABLE' };
const MAX_BYTES = 512 * 1024;
const CUSTOM_URL = /^https:\/\/steamcommunity\.com\/id\/[A-Za-z0-9_-]{2,64}\/?\?xml=1$/;
const AVATAR = /^https:\/\/[a-z0-9.-]+\/(?:[a-z0-9_/]*\/)?([0-9a-f]{40})(?:_medium|_full)?\.jpg$/;

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))\\s*</${name}>`).exec(xml);
  return m ? (m[1] ?? m[2] ?? '').trim() : null;
};
/** Names are chosen by strangers: no control, invisible or direction-changing characters, and none that poses as staff. */
export function safePersonaName(raw: string | null): string | null {
  if (!raw) return null;
  const name = [...raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0]/gu, '').replace(/\s+/g, ' ').replace(/\p{M}{3,}/gu, '').trim()].slice(0, 32).join('').trim();
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return null;
  const plain = name.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '');
  return /skintandem|moderator|deletedaccount|steamsupport|steamadmin|valvesupport/.test(plain) || plain === 'steam' ? null : name;
}
export function parseSteamProfile(xml: string, steamId64: string): SteamProfile | null {
  if (tag(xml, 'steamID64') !== steamId64) return null;
  return { name: safePersonaName(tag(xml, 'steamID')), avatarHash: AVATAR.exec(tag(xml, 'avatarMedium') ?? tag(xml, 'avatarIcon') ?? '')?.[1] ?? null };
}

export class SteamProfileClient {
  constructor(private readonly fetchImpl: InventoryFetch, private readonly timeoutMs = 3_000) {}
  async fetchProfile(steamId64: string): Promise<SteamProfileResult> {
    if (!isSteamId(steamId64)) return { kind: 'UNAVAILABLE' };
    const signal = AbortSignal.timeout(this.timeoutMs);
    const get = (url: string) => this.fetchImpl(url, { method: 'GET', headers: { accept: 'text/xml', 'user-agent': 'SkinTandem/0.10 (+profile)' }, redirect: 'manual', signal });
    try {
      let res = await get(`https://steamcommunity.com/profiles/${steamId64}/?xml=1`);
      if (res.status === 301 || res.status === 302) {
        const next = res.headers.get('location') ?? '';
        if (!CUSTOM_URL.test(next)) return { kind: 'UNAVAILABLE' };
        res = await get(next);
      }
      if (res.status !== 200 || Number(res.headers.get('content-length') ?? '0') > MAX_BYTES) return { kind: 'UNAVAILABLE' };
      let text = '';
      if (res.body) {
        const reader = res.body.getReader(), chunks: Uint8Array[] = []; let bytes = 0;
        for (let c = await reader.read(); !c.done; c = await reader.read()) {
          bytes += c.value.byteLength;
          if (bytes > MAX_BYTES) { await reader.cancel(); return { kind: 'UNAVAILABLE' }; }
          chunks.push(c.value);
        }
        text = Buffer.concat(chunks).toString('utf8');
      } else text = await res.text();
      const profile = text.length <= MAX_BYTES ? parseSteamProfile(text, steamId64) : null;
      return profile ? { kind: 'OK', profile } : { kind: 'UNAVAILABLE' };
    } catch { return { kind: 'UNAVAILABLE' }; }
  }
}
