// SkinTandem Helper · the small panel on Steam's trade offer page (isolated world). It only appears when the tab was
// opened from SkinTandem (checked with a digest), and it adds the agreed items only when you press its button (S26-K, ADR-019).
// Sending stays on Steam's own button.
(function () {
  'use strict';
  var core = globalThis.SkinTandemCore;
  var handoff = core && core.parseHandoff(location.hash);
  if (!handoff) return;
  // S15-C: the fragment proves nothing by itself. Wait briefly for the record web.js makes on the click, then decide.
  (async function () {
    var digest = await core.linkDigest(location.href).catch(function () { return null; });
    for (var i = 0; i < 12; i++) {
      var s = await chrome.storage.local.get({ handoffs: [] });
      if (core.isKnownHandoff(s.handoffs, digest, Date.now())) return start();
      await new Promise(function (r) { setTimeout(r, 250); });
    }
    warn();
  })();

  function warn() {
    var box = document.createElement('div'), sh = box.attachShadow({ mode: 'open' });
    box.id = 'skintandem-helper-warning';
    sh.innerHTML = '<style>div{position:fixed;right:18px;bottom:18px;z-index:2147483000;width:300px;font:13px/1.45 system-ui,sans-serif;color:#e8e6df;background:#1c1c1a;border:1px solid #b5483b;border-radius:10px;padding:14px;box-shadow:0 10px 30px rgba(0,0,0,.45)}b{display:block;color:#ff8a7a;margin-bottom:4px}</style>' +
      '<div role="alert"><b>Not opened from SkinTandem</b>This link was not opened from a SkinTandem trade in this browser in the last 30 minutes, so the helper is off. If someone sent you this link, do not trade here. Otherwise open the trade on SkinTandem and press the Steam button again.</div>';
    (document.body || document.documentElement).appendChild(box);
  }

  function start() {

  var host = document.createElement('div');
  host.id = 'skintandem-helper';
  var shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<style>' +
    ':host{all:initial}' +
    '.box{position:fixed;right:18px;bottom:18px;z-index:2147483000;width:300px;font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#e8e6df;background:#1c1c1a;border:1px solid #3a3a35;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.45);padding:14px}' +
    '.head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.head b{font-size:14px}.code{color:#f5b301;font-variant-numeric:tabular-nums}' +
    'p{margin:6px 0;color:#bdbab0}.msg{margin-top:8px}.ok{color:#8bd17c}.bad{color:#ff8a7a}' +
    'button{all:unset;box-sizing:border-box;display:block;width:100%;text-align:center;margin-top:10px;padding:9px 10px;border-radius:8px;background:#f5b301;color:#151513;font-weight:700;cursor:pointer}' +
    'button[hidden]{display:none}button[disabled]{opacity:.55;cursor:default}button.secondary{background:#2b2b28;color:#e8e6df}' +
    '.x{all:unset;cursor:pointer;color:#8d8a80;font-size:16px;padding:0 4px;width:auto;margin:0;background:none}' +
    '</style>' +
    '<div class="box" role="region" aria-label="SkinTandem helper">' +
    '<div class="head"><b>SkinTandem</b><span><span class="code"></span> <button class="x" title="Hide" aria-label="Hide">×</button></span></div>' +
    '<p class="summary"></p><button class="select">Add the agreed items</button><div class="msg" role="status"></div>' +
    '<button class="report secondary" hidden>Report it to SkinTandem</button>' +
    '<p>You review the offer and press Send yourself. SkinTandem never sends, accepts or confirms anything, and Valve has not authorised this extension.</p></div>';
  var $ = function (s) { return shadow.querySelector(s); };
  $('.code').textContent = handoff.code;
  $('.summary').textContent = 'You give ' + handoff.give.length + ' item' + (handoff.give.length === 1 ? '' : 's') + ' · you receive ' + handoff.receive.length + '.';
  $('.x').addEventListener('click', function () { host.remove(); });
  function say(text, tone) { var m = $('.msg'); m.textContent = text; m.className = 'msg ' + (tone || ''); }

  var selectBtn = $('.select');
  function select() {
    selectBtn.hidden = true; say('Adding the agreed items…');
    window.postMessage({ source: 'skintandem-ext', type: 'SELECT', give: handoff.give, receive: handoff.receive, note: core.offerNote(handoff) }, location.origin);
  }
  selectBtn.addEventListener('click', select);
  var reported = null;
  $('.report').addEventListener('click', function () { if (reported) window.open(reported, '_blank', 'noopener'); });

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window || !d || d.source !== 'skintandem-page') return;
    if (d.type === 'SELECT_RESULT') {
      if (d.ok) { say(d.selected + ' agreed item' + (d.selected === 1 ? '' : 's') + ' added. Check both sides, then send the offer.', 'ok'); return; }
      selectBtn.hidden = false; selectBtn.textContent = 'Try again';
      if (d.reason === 'ITEMS_MISSING') say(d.missing + ' agreed item' + (d.missing === 1 ? ' was' : 's were') + ' not found (' + d.missingGive + ' yours, ' + d.missingReceive + ' theirs). Nothing was added. If an inventory did not load, try again; otherwise ask in the SkinTandem chat.', 'bad');
      else if (d.reason === 'EXTRA_ITEMS') say('This offer has items that were not agreed. Remove them, or close this window and open the trade from SkinTandem again.', 'bad');
      else if (d.reason === 'NOT_ADDED') say('Steam did not take every agreed item. Check both sides before you send.', 'bad');
      else say('Steam\'s trade window changed and the helper could not add anything. Add the items by hand.', 'bad');
    } else if (d.type === 'OFFER_SENT' && /^[1-9][0-9]{0,19}$/.test(String(d.offerId))) {
      reported = core.returnUrl(handoff, d.offerId);
      // Remember which SkinTandem trade this offer belongs to, so the trade offers page can recognise it later
      // even if the message was edited. Stored only in this browser.
      try { chrome.storage.local.get({ offers: {} }, function (s) { var o = s.offers || {}; o[d.offerId] = handoff.code; var k = Object.keys(o); while (k.length > 200) delete o[k.shift()]; chrome.storage.local.set({ offers: o }); }); } catch (e) { /* storage unavailable */ }
      say('Offer ' + d.offerId + ' created. Confirm it in the Steam app if Steam asks, then report it.', 'ok');
      var r = $('.report'); r.hidden = !reported; r.textContent = 'Report offer ' + d.offerId + ' to SkinTandem';
    }
  });
  (document.body || document.documentElement).appendChild(host);
  }
})();
