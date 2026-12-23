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

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // Checked against Steam's public scripts (economy.js, economy_trade.js, economy_tradeoffer.js) on 2026-12-23.
  /** Steam sets GTradeStateManager when the trade window has started; before that nothing can be added. */
  function windowReady() {
    return typeof window.MoveItemToTrade === 'function' && typeof window.TradePageSelectInventory === 'function' &&
      !!window.UserYou && !!window.UserThem && (!('GTradeStateManager' in window) || !!window.GTradeStateManager);
  }
  /** The loaded CS2 inventory of a trader, or null. Reads what Steam already has: CUser.getInventory would start another
   *  download each time it is asked after a failure. */
  function inventoryOf(user) {
    try { var inv = user.rgContexts[APP][CONTEXT].inventory; return inv && typeof inv.LocateAsset === 'function' && !(inv.BIsPendingInventory && inv.BIsPendingInventory()) ? inv : null; } catch (e) { return null; }
  }
  /** Steam's element for an item, only when MoveItemToTrade can use it. The other trader's items may be drawn on demand. */
  function find(user, id) {
    var inv = inventoryOf(user);
    if (inv) {
      var item = inv.LocateAsset(id);
      if (!item) return null;
      if (!item.element && typeof user.findAssetElement === 'function') { try { user.findAssetElement(APP, CONTEXT, id); } catch (e) { /* not drawn yet */ } }
      return item.element && item.homeElement && String(item.id) === id ? item.element : null;
    }
    return user.rgContexts ? null : document.getElementById('item' + APP + '_' + CONTEXT + '_' + id);
  }
  async function waitFor(ids, user) {
    try { window.TradePageSelectInventory(user, APP, CONTEXT); } catch (e) { /* Steam changed */ }
    var until = Date.now() + WAIT_MS, loadedAt = 0;
    for (;;) {
      var missing = ids.filter(function (id) { return !find(user, id); });
      if (!missing.length || Date.now() > until) return missing;
      // Loaded and still not there: it is not in that inventory. No need to wait the whole time.
      if (inventoryOf(user)) { loadedAt = loadedAt || Date.now(); if (Date.now() - loadedAt > 2500) return missing; }
      await sleep(250);
    }
  }
  /** Asset ids Steam has in the offer on one side, or null when Steam does not say. */
  function inOffer(side) {
    try { return window.g_rgCurrentTradeStatus[side].assets.map(function (a) { return String(a.assetid); }); } catch (e) { return null; }
  }
  function inSlot(e) { return !!(e.closest && e.closest('#your_slots, #their_slots')); }
  async function select(give, receive) {
    var until = Date.now() + WAIT_MS;
    while (!windowReady() && Date.now() < until) await sleep(200);
    if (!windowReady()) return { ok: false, reason: 'STEAM_CHANGED', missing: give.length + receive.length };
    var missingReceive = await waitFor(receive, window.UserThem);
    var missingGive = await waitFor(give, window.UserYou); // yours last: Steam is left showing your inventory
    var missing = missingGive.length + missingReceive.length;
    // Fail closed: if any agreed item is not there, nothing is moved.
    if (missing) return { ok: false, reason: 'ITEMS_MISSING', missingGive: missingGive.length, missingReceive: missingReceive.length, missing: missing };
    [[window.UserYou, give], [window.UserThem, receive]].forEach(function (s) {
      s[1].forEach(function (id) { var e = find(s[0], id); if (!inSlot(e)) window.MoveItemToTrade(e); });
    });
    // What the offer really holds, not what was asked for.
    var mine = inOffer('me'), theirs = inOffer('them');
    if (mine && theirs) {
      var added = give.every(function (id) { return mine.indexOf(id) >= 0; }) && receive.every(function (id) { return theirs.indexOf(id) >= 0; });
      if (!added) return { ok: false, reason: 'NOT_ADDED', missing: 0 };
      if (mine.length !== give.length || theirs.length !== receive.length) return { ok: false, reason: 'EXTRA_ITEMS', missing: 0 };
    }
    return { ok: true, selected: give.length + receive.length };
  }
  var running = false;
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window || !d || d.source !== 'skintandem-ext' || d.type !== 'SELECT') return;
    var asset = /^[1-9][0-9]{0,19}$/;
    if (!Array.isArray(d.give) || !Array.isArray(d.receive) || !d.give.concat(d.receive).every(function (x) { return asset.test(x); })) return;
    if (running) return;
    running = true;
    select(d.give, d.receive).then(function (r) { running = false; r.type = 'SELECT_RESULT'; post(r); }, function () { running = false; post({ type: 'SELECT_RESULT', ok: false, reason: 'STEAM_CHANGED' }); });
    if (typeof d.note === 'string' && d.note.length <= 60) {
      var note = document.getElementById('trade_offer_note');
      if (note && !note.value) note.value = d.note;
    }
  });
})();
