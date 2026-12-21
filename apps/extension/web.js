// SkinTandem Helper · runs only on SkinTandem's own pages. It tells the site that the helper is installed and, when
// the signed-in site asks, hands over the Steam offer states noted on your Steam trade offers pages (phase 3).
// It never calls SkinTandem's API itself: the site records them with your own session.
(function () {
  'use strict';
  var version = chrome.runtime.getManifest().version;
  document.documentElement.setAttribute('data-skintandem-extension', version);
  document.dispatchEvent(new CustomEvent('skintandem-extension', { detail: { version: version } }));
  var core = { sameItem: function (a, b) { return a.code === b.code && a.offerId === b.offerId && a.state === b.state && a.seenAt === b.seenAt; } };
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
    }
  });
})();
