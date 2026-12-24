import { createECDH, createHmac, createPrivateKey, hkdfSync, type KeyObject } from 'node:crypto';

// Keys for new uses come from the one secret every deployment already has (TRADE_LINK_KEY), each with its own label, so a
// deployment needs no new secret. The demo uses a published key: its data is fictional.
const root = (base64Key?: string) => base64Key ? Buffer.from(base64Key, 'base64') : Buffer.from('skintandem-local-demo-root-key!!');
const derive = (key: Buffer, label: string) => Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), 'skintandem:' + label, 32));

/** Same SteamID → same 64 hex characters, only for whoever has the key. A plain hash of a SteamID could be guessed by trying them all. */
export function identityHasher(base64Key?: string): (steamId: string) => string {
  const key = derive(root(base64Key), 'penalty-identity-v1');
  return steamId => createHmac('sha256', key).update(steamId).digest('hex');
}

export type VapidKey = { publicKey: string; privateKey: KeyObject };
/** The P-256 key that identifies SkinTandem to the browsers' push services. Stable while TRADE_LINK_KEY is. */
export function vapidKey(base64Key?: string): VapidKey {
  for (let i = 0; ; i++) {
    const d = derive(root(base64Key), 'web-push-vapid-v1:' + i), ec = createECDH('prime256v1');
    try { ec.setPrivateKey(d); } catch { continue; } // outside the curve's range: about once in 2^32
    const pub = ec.getPublicKey();
    return { publicKey: pub.toString('base64url'), privateKey: createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: d.toString('base64url'), x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } }) };
  }
}
