// SkinTandem Helper · phase 3 (S16-B). Runs on YOUR Steam trade offers pages (received and sent). It notes the state
// Steam shows for offers that belong to a SkinTandem trade (code in the message, or an offer you sent with the helper)
// and keeps it in this browser until the extension, or your next visit to SkinTandem, records it as "seen by your browser, not
// verified". It reads nothing else, clicks nothing and sends nothing itself.
(function () {
  'use strict';
  var core = globalThis.SkinTandemCore;
  if (!core) return;
  function scan(known) {
    var found = [];
    document.querySelectorAll('.tradeoffer[id^="tradeofferid_"]').forEach(function (card) {
      var offerId = card.id.slice('tradeofferid_'.length);
      if (!/^[1-9][0-9]{0,19}$/.test(offerId)) return;
      var msg = card.querySelector('.tradeoffer_message');
      var code = core.codeIn(msg && msg.textContent) || known[offerId] || null;
      if (!code) return;
      var ctn = card.querySelector('.tradeoffer_items_ctn'), banner = card.querySelector('.tradeoffer_items_banner');
      var state = core.classifyOffer({ active: !!(ctn && ctn.classList.contains('active')), bannerText: banner && banner.textContent, bannerClass: banner && banner.className });
      if (state) found.push({ code: code, offerId: offerId, state: state, seenAt: new Date().toISOString() });
    });
    return found;
  }
  function note(n) {
    var host = document.createElement('div'), sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>div{position:fixed;right:18px;bottom:18px;z-index:2147483000;max-width:300px;font:13px/1.45 system-ui,sans-serif;color:#e8e6df;background:#1c1c1a;border:1px solid #3a3a35;border-radius:10px;padding:10px 12px;box-shadow:0 10px 30px rgba(0,0,0,.45)}b{color:#ff9d0a}</style><div role="status"></div>';
    sh.querySelector('div').innerHTML = /^(es|ca|gl|eu)/.test(chrome.i18n.getUILanguage())
      ? '<b>SkinTandem</b> ha anotado ' + n + (n === 1 ? ' oferta' : ' ofertas') + '. SkinTandem actualiza el intercambio.'
      : '<b>SkinTandem</b> noted ' + n + ' trade offer' + (n === 1 ? '' : 's') + '. SkinTandem updates the trade.';
    document.body.appendChild(host); setTimeout(function () { host.remove(); }, 7000);
  }
  chrome.storage.local.get({ offers: {}, pending: [] }, function (s) {
    var found = scan(s.offers || {});
    if (!found.length) return;
    var pending = s.pending || [];
    found.forEach(function (f) { pending = core.mergePending(pending, f); });
    chrome.storage.local.set({ pending: pending }, function () { note(found.length); });
  });
})();
