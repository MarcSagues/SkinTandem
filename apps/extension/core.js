// SkinTandem Helper · pure logic shared by the content scripts (no DOM, no network). Tested in test/core.test.mjs.
// The trade window link carries a fragment `#skintandem=<base64url JSON>`. A fragment is never sent to any server.
(function (root) {
  'use strict';
  var VERSION = 1;
  // SkinTandem sites the helper answers to (same list in manifest.json). The store build keeps only production.
  var ALLOWED_ORIGINS = ['https://skintandem.com', 'http://localhost:3000', 'http://127.0.0.1:3000', 'https://skintandem-staging.lvh.me'];
  var ASSET = /^[1-9][0-9]{0,19}$/;
  var TRADE = /^[A-Za-z0-9_.:-]{1,80}$/;
  var CODE = /^ST-[A-Z0-9]{8}$/;
  var MAX_ITEMS = 50;

  function b64urlDecode(s) {
    if (!/^[A-Za-z0-9_-]{1,4000}$/.test(s)) return null;
    var b = s.replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    try { return decodeURIComponent(escape(atob(b))); } catch (e) { return null; }
  }
  function assets(list) {
    if (!Array.isArray(list) || list.length > MAX_ITEMS) return null;
    for (var i = 0; i < list.length; i++) if (typeof list[i] !== 'string' || !ASSET.test(list[i])) return null;
    if (new Set(list).size !== list.length) return null;
    return list.slice();
  }
  /** Reads the handoff from a location.hash. Anything malformed or from another site → null (the helper stays silent). */
  function parseHandoff(hash) {
    var m = /(?:^#|&)skintandem=([^&]+)/.exec(String(hash || ''));
    if (!m) return null;
    var raw = b64urlDecode(m[1]);
    if (!raw) return null;
    var d;
    try { d = JSON.parse(raw); } catch (e) { return null; }
    if (!d || typeof d !== 'object' || d.v !== VERSION) return null;
    if (typeof d.trade !== 'string' || !TRADE.test(d.trade)) return null;
    if (typeof d.code !== 'string' || !CODE.test(d.code)) return null;
    if (ALLOWED_ORIGINS.indexOf(d.origin) < 0) return null;
    var give = assets(d.give), receive = assets(d.receive);
    if (!give || !receive || !give.length || !receive.length) return null; // an agreed trade always has both sides
    return { v: VERSION, trade: d.trade, code: d.code, origin: d.origin, give: give, receive: receive };
  }
  /** Where "Report it to SkinTandem" goes: the trade room, with the offer number in a fragment the site pre-fills. */
  function returnUrl(handoff, offerId) {
    if (!handoff || ALLOWED_ORIGINS.indexOf(handoff.origin) < 0 || !TRADE.test(handoff.trade) || !ASSET.test(String(offerId))) return null;
    return handoff.origin + '/trades/' + encodeURIComponent(handoff.trade) + '#steamOffer=' + offerId;
  }
  function offerNote(handoff) { return 'SkinTandem trade ' + handoff.code; }
  /** Steam answers /tradeoffer/new/send with JSON carrying `tradeofferid`. Only that number is kept. */
  function offerIdFrom(responseText) {
    try { var id = String(JSON.parse(responseText).tradeofferid); return ASSET.test(id) ? id : null; } catch (e) { return null; }
  }

  // ── S15-C: only links the user pressed on SkinTandem ──
  // Anyone can write a Steam link with a #skintandem fragment, so the fragment alone proves nothing. web.js records a
  // digest of the exact link (recipient, token and items) when the user presses it on SkinTandem; steam.js accepts only
  // a recorded, recent one. A digest, so the recipient's private trade token is never stored.
  var HANDOFF_TTL_MS = 30 * 60 * 1000, MAX_HANDOFFS = 10;
  function normalLink(href) {
    var u;
    try { u = new URL(String(href)); } catch (e) { return null; }
    if (u.origin !== 'https://steamcommunity.com' || !/^\/tradeoffer\/new\/?$/.test(u.pathname) || u.username || u.password) return null;
    var partner = u.searchParams.getAll('partner'), token = u.searchParams.getAll('token');
    if (partner.length !== 1 || token.length !== 1 || !parseHandoff(u.hash)) return null;
    return partner[0] + '\n' + token[0] + '\n' + u.hash;
  }
  async function linkDigest(href) {
    var text = normalLink(href);
    if (!text) return null;
    var d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('skintandem-handoff-v1\n' + text));
    return Array.from(new Uint8Array(d)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function rememberHandoff(list, digest, now) {
    var out = (Array.isArray(list) ? list : []).filter(function (x) { return x && x.digest !== digest && isKnownHandoff([x], x.digest, now); });
    if (/^[0-9a-f]{64}$/.test(String(digest))) out.push({ digest: digest, at: now });
    return out.slice(-MAX_HANDOFFS);
  }
  function isKnownHandoff(list, digest, now) {
    return !!digest && (Array.isArray(list) ? list : []).some(function (x) { return x && x.digest === digest && typeof x.at === 'number' && x.at <= now && now - x.at < HANDOFF_TTL_MS; });
  }

  // ── Phase 3 (S16-B): what Steam's own trade offers page shows for an offer ──
  var STATES = ['ACTIVE', 'NEEDS_CONFIRMATION', 'ACCEPTED', 'DECLINED', 'CANCELED', 'COUNTERED', 'IN_ESCROW', 'EXPIRED', 'INVALID'];
  // Banner text in English and Spanish (Steam's language follows the account). Unknown text → null (not reported).
  var BANNERS = [
    ['NEEDS_CONFIRMATION', /mobile confirmation|confirmaci[oó]n (m[oó]vil|en el m[oó]vil)|awaiting (email|mobile)/i],
    ['ACCEPTED', /trade accepted|intercambio aceptado|oferta aceptada/i],
    ['DECLINED', /trade declined|declined|intercambio rechazado|rechazad/i],
    ['CANCELED', /cancel(l)?ed|cancelad/i],
    ['COUNTERED', /counter ?offer|contraoferta/i],
    ['IN_ESCROW', /on hold|in escrow|en espera|retenid/i],
    ['EXPIRED', /expired|caducad|expirad/i],
    ['INVALID', /no longer available|invalid|ya no (est[aá]n|est[aá]) disponible|no v[aá]lid/i],
  ];
  /** State of one offer card: an active card without a banner is ACTIVE; Steam's "accepted" class wins over text. */
  function classifyOffer(card) {
    var cls = ' ' + String(card.bannerClass || '') + ' ';
    if (/ accepted /.test(cls)) return 'ACCEPTED';
    var text = String(card.bannerText || '').trim();
    if (text) { for (var i = 0; i < BANNERS.length; i++) if (BANNERS[i][1].test(text)) return BANNERS[i][0]; return null; }
    return card.active ? 'ACTIVE' : null;
  }
  /** The trade code SkinTandem writes into the offer message (phase 1). */
  function codeIn(text) { var m = /SkinTandem trade (ST-[A-Z0-9]{8})\b/.exec(String(text || '')); return m ? m[1] : null; }
  /** Pending sightings waiting for SkinTandem: one per offer, newest wins, at most 50. */
  function mergePending(list, item) {
    if (!item || !CODE.test(item.code) || !ASSET.test(item.offerId) || STATES.indexOf(item.state) < 0 || isNaN(Date.parse(item.seenAt))) return list.slice(0, MAX_ITEMS);
    var out = (Array.isArray(list) ? list : []).filter(function (x) { return x && x.offerId !== item.offerId; });
    out.push({ code: item.code, offerId: item.offerId, state: item.state, seenAt: item.seenAt });
    return out.slice(-MAX_ITEMS);
  }
  /** S16-D: the API of a SkinTandem site the helper answers to; anything else → null. */
  function apiFor(origin) {
    if (ALLOWED_ORIGINS.indexOf(origin) < 0) return null;
    return (/^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(origin) ? origin.replace(/:3000$/, ':4000') : origin) + '/api/v1';
  }
  /**
   * S16-D: the same reading as offers.js, from the page's HTML text (a service worker has no DOM). One entry per offer that
   * carries a SkinTandem code or was sent with the helper. Unknown markup → the offer is skipped.
   */
  function parseOffers(html, known) {
    var out = [], text = String(html || ''), re = /<div\b[^>]*\bid=["']tradeofferid_([1-9][0-9]{0,19})["'][^>]*>/g, starts = [], m;
    while ((m = re.exec(text))) starts.push({ id: m[1], from: re.lastIndex, at: m.index });
    starts.forEach(function (s, i) {
      var card = text.slice(s.from, i + 1 < starts.length ? starts[i + 1].at : undefined);
      var msg = /<div\b[^>]*class=["'][^"']*\btradeoffer_message\b[^"']*["'][^>]*>([\s\S]*?)<div\b[^>]*class=["'][^"']*\btradeoffer_items/.exec(card);
      var code = codeIn(msg && msg[1].replace(/<[^>]*>/g, ' ')) || (known && known[s.id]) || null;
      if (!code) return;
      var ctn = /<div\b[^>]*class=["']([^"']*\btradeoffer_items_ctn\b[^"']*)["']/.exec(card);
      var banner = /<div\b[^>]*class=["']([^"']*\btradeoffer_items_banner\b[^"']*)["'][^>]*>([\s\S]*?)<\/div>/.exec(card);
      var state = classifyOffer({ active: !!ctn && / active /.test(' ' + ctn[1] + ' '), bannerClass: banner && banner[1], bannerText: banner && banner[2].replace(/<[^>]*>/g, ' ') });
      if (state) out.push({ code: code, offerId: s.id, state: state, seenAt: new Date().toISOString() });
    });
    return out;
  }
  function sameItem(a, b) { return a.code === b.code && a.offerId === b.offerId && a.state === b.state && a.seenAt === b.seenAt; }

  root.SkinTandemCore = { VERSION: VERSION, ALLOWED_ORIGINS: ALLOWED_ORIGINS, MAX_ITEMS: MAX_ITEMS, STATES: STATES, parseHandoff: parseHandoff, returnUrl: returnUrl, offerNote: offerNote, offerIdFrom: offerIdFrom, classifyOffer: classifyOffer, codeIn: codeIn, mergePending: mergePending, sameItem: sameItem, apiFor: apiFor, parseOffers: parseOffers, linkDigest: linkDigest, rememberHandoff: rememberHandoff, isKnownHandoff: isKnownHandoff, HANDOFF_TTL_MS: HANDOFF_TTL_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
