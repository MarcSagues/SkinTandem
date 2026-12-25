// S26-L · Countdown shown while the site is closed (SITE_MODE=closed). It never opens the site: scripts/site.sh does.
'use strict';
const $ = s => document.querySelector(s), all = s => document.querySelectorAll(s);
const root = document.documentElement, opens = new Date($('main').dataset.opens), button = $('#lang');

function speak(lang) {
  root.lang = lang;
  button.hidden = false; button.textContent = lang === 'es' ? 'English' : 'Español'; button.lang = lang === 'es' ? 'en-GB' : 'es-ES';
  for (const n of all('[data-day]')) n.textContent = opens.toLocaleDateString(n.closest('[lang=es]') ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long' });
  // In the visitor's own time zone.
  for (const n of all('[data-time]')) n.textContent = opens.toLocaleString(n.closest('[lang=es]') ? 'es-ES' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
  document.title = 'SkinTandem · ' + $('h1 > [lang=' + lang + ']').textContent;
}
speak(/^(es|ca|gl|eu)\b/i.test(navigator.language || '') ? 'es' : 'en');
button.addEventListener('click', () => speak(root.lang === 'es' ? 'en' : 'es'));

let asked = 0;
function tick() {
  const left = Math.max(0, Math.ceil((opens - Date.now()) / 1000));
  const v = { d: Math.floor(left / 86400), h: Math.floor(left / 3600) % 24, m: Math.floor(left / 60) % 60, s: left % 60 };
  for (const n of all('[data-unit]')) n.textContent = String(v[n.dataset.unit]).padStart(2, '0');
  $('#clock').hidden = !left; $('#when').hidden = !left; $('#now').hidden = !!left;
  // From the opening time on, ask once a minute whether the site is open yet.
  if (!left && Date.now() - asked > 60000) {
    asked = Date.now();
    fetch('/', { cache: 'no-store' }).then(r => { if (r.ok && r.headers.get('X-Site') !== 'closed') location.reload(); }, () => {});
  }
}
tick(); setInterval(tick, 1000);
