// SkinTandem Helper · pure logic shared by the content scripts (no DOM, no network). Tested in test/core.test.mjs.
// The trade window link carries a fragment `#skintandem=<base64url JSON>`. A fragment is never sent to any server.
(function (root) {
  'use strict';
  var VERSION = 1;
  // SkinTandem sites the helper answers to. Production is added here when it has a domain (and to manifest.json).
  var ALLOWED_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000', 'https://skintandem-staging.lvh.me'];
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
    if (!give || !receive || give.length + receive.length === 0) return null;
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

  root.SkinTandemCore = { VERSION: VERSION, ALLOWED_ORIGINS: ALLOWED_ORIGINS, MAX_ITEMS: MAX_ITEMS, parseHandoff: parseHandoff, returnUrl: returnUrl, offerNote: offerNote, offerIdFrom: offerIdFrom };
})(typeof globalThis !== 'undefined' ? globalThis : this);
