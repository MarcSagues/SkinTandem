// SkinTandem Helper · runs only on SkinTandem's own pages. It tells the site that the helper is installed, nothing else.
(function () {
  'use strict';
  var version = chrome.runtime.getManifest().version;
  document.documentElement.setAttribute('data-skintandem-extension', version);
  document.dispatchEvent(new CustomEvent('skintandem-extension', { detail: { version: version } }));
})();
