// SkinTandem Helper · runs in the page of steamcommunity.com/tradeoffer/new/ (MAIN world), and only when the tab was
// opened from SkinTandem (the link carries #skintandem=…). It uses Steam's own trade-window functions to move the agreed
// items into the offer, and notices the offer number after YOU press Send. It never presses Send, never confirms,
// never reads cookies and never talks to any server.
(function () {
  'use strict';
  if (!/(?:^#|&)skintandem=/.test(location.hash)) return;
  var APP = 730, CONTEXT = '2', WAIT_MS = 20000;
  function post(msg) { msg.source = 'skintandem-page'; window.postMessage(msg, location.origin); }

  // The offer number Steam returns when the user sends. Only the number leaves this hook.
  var open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) { this.__skintandemUrl = String(url); return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    if (/\/tradeoffer\/new\/send(?:[?#]|$)/.test(this.__skintandemUrl || '')) {
      var xhr = this;
      xhr.addEventListener('load', function () {
        try { var id = String(JSON.parse(xhr.responseText).tradeofferid); if (/^[1-9][0-9]{0,19}$/.test(id)) post({ type: 'OFFER_SENT', offerId: id }); } catch (e) { /* not an offer */ }
      });
    }
    return send.apply(this, arguments);
  };

  function el(assetId) { return document.getElementById('item' + APP + '_' + CONTEXT + '_' + assetId); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(ids, user) {
    try { if (typeof window.TradePageSelectInventory === 'function') window.TradePageSelectInventory(user, APP, CONTEXT); } catch (e) { /* Steam changed */ }
    var until = Date.now() + WAIT_MS;
    for (;;) {
      var missing = ids.filter(function (id) { return !el(id); });
      if (!missing.length || Date.now() > until) return missing;
      await sleep(250);
    }
  }
  async function select(give, receive) {
    if (typeof window.MoveItemToTrade !== 'function' || !window.UserYou || !window.UserThem) return { ok: false, reason: 'STEAM_CHANGED', missing: give.length + receive.length };
    var missingGive = await waitFor(give, window.UserYou);
    var missingReceive = await waitFor(receive, window.UserThem);
    try { window.TradePageSelectInventory(window.UserYou, APP, CONTEXT); } catch (e) { /* ignore */ }
    var missing = missingGive.length + missingReceive.length;
    // Fail closed: if any agreed item is not there, nothing is moved.
    if (missing) return { ok: false, reason: 'ITEMS_MISSING', missingGive: missingGive.length, missingReceive: missingReceive.length, missing: missing };
    var already = 0;
    give.concat(receive).forEach(function (id) {
      var e = el(id);
      if (e.closest && e.closest('#your_slots, #their_slots')) { already++; return; }
      window.MoveItemToTrade(e);
    });
    return { ok: true, selected: give.length + receive.length, already: already };
  }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window || !d || d.source !== 'skintandem-ext' || d.type !== 'SELECT') return;
    var asset = /^[1-9][0-9]{0,19}$/;
    if (!Array.isArray(d.give) || !Array.isArray(d.receive) || !d.give.concat(d.receive).every(function (x) { return asset.test(x); })) return;
    select(d.give, d.receive).then(function (r) { r.type = 'SELECT_RESULT'; post(r); }, function () { post({ type: 'SELECT_RESULT', ok: false, reason: 'STEAM_CHANGED' }); });
    if (typeof d.note === 'string' && d.note.length <= 60) {
      var note = document.getElementById('trade_offer_note');
      if (note && !note.value) note.value = d.note;
    }
  });
})();
