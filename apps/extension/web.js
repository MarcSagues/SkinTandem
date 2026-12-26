// SkinTandem Helper · runs only on SkinTandem's own pages. It tells the site that the helper is installed and, when
// the signed-in site asks, hands over the Steam offer states noted on your Steam trade offers pages (phase 3).
// This script never calls SkinTandem's API: the site records them with your own session. background.js does (S16-D).
(function () {
  'use strict';
  var version = chrome.runtime.getManifest().version;
  document.documentElement.setAttribute('data-skintandem-extension', version);
  document.dispatchEvent(new CustomEvent('skintandem-extension', { detail: { version: version } }));
  var core = globalThis.SkinTandemCore;
  // S15-C: remember (as a digest, for 30 minutes) the Steam link the user presses here, so the helper on Steam can tell
  // it from a forged one. Only real clicks count, and only links made for this very site.
  function remember(e) {
    if (!e.isTrusted) return;
    var a = e.target instanceof Element && e.target.closest('a[href^="https://steamcommunity.com/tradeoffer/new/"]');
    var h = a && core.parseHandoff(a.hash);
    if (!h || h.origin !== location.origin) return;
    core.linkDigest(a.href).then(function (digest) {
      if (digest) chrome.storage.local.get({ handoffs: [] }, function (s) { chrome.storage.local.set({ handoffs: core.rememberHandoff(s.handoffs, digest, Date.now()) }); });
    }, function () { /* crypto unavailable: the helper simply stays off */ });
  }
  ['click', 'auxclick', 'contextmenu'].forEach(function (t) { document.addEventListener(t, remember, true); });
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window || e.origin !== location.origin || !d || d.source !== 'skintandem-web') return;
    if (d.type === 'GET_OBSERVATIONS') {
      chrome.storage.local.get({ pending: [] }, function (s) {
        window.postMessage({ source: 'skintandem-ext', type: 'OBSERVATIONS', items: (s.pending || []).slice(0, 50) }, location.origin);
      });
    } else if (d.type === 'OBSERVATIONS_ACK' && Array.isArray(d.items)) {
      // Drop exactly what the site processed (recorded or ignored); anything newer stays for next time.
      chrome.storage.local.get({ pending: [] }, function (s) {
        var left = (s.pending || []).filter(function (p) { return !d.items.some(function (a) { return a && core.sameItem(a, p); }); });
        chrome.storage.local.set({ pending: left });
      });
    } else if (['LINK_STATUS', 'LINK_CONNECT', 'LINK_ON', 'LINK_OFF', 'LINK_SIGN_OUT', 'CHECK_NOW', 'STEAM_AUTO_ON', 'STEAM_AUTO_OFF'].indexOf(d.type) >= 0) {
      // S16-D: the signed-in site connects the background check (background.js), or the user turns it off.
      chrome.runtime.sendMessage({ type: d.type, token: d.token, account: d.account }, function (r) {
        if (chrome.runtime.lastError || !r) return;
        window.postMessage({ source: 'skintandem-ext', type: 'LINK', on: r.on, account: r.account, lastCheck: r.lastCheck, canCheck: r.canCheck === true, steamAuto: r.steamAuto === true, canAuto: true }, location.origin);
      });
    }
  });
})();
