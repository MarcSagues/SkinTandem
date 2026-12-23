// SkinTandem Helper · background (S16-D, ADR-016). While you have an agreed trade waiting on Steam, it opens YOUR trade
// offers page every few minutes with your own browser, looks for the offers of those trades and tells SkinTandem the state
// Steam shows. With nothing to watch it asks SkinTandem only, and never touches Steam. It reads no cookie, no login and
// no other offer, and it never sends, accepts, confirms or cancels anything.
/* global SkinTandemCore, importScripts */
'use strict';
importScripts('core.js');
const core = globalThis.SkinTandemCore, ALARM = 'watch';
const get = defaults => chrome.storage.local.get(defaults), set = values => chrome.storage.local.set(values);
let running = null;

function schedule(minutes) { const m = Math.min(60, Math.max(1, Number(minutes) || 15)); return chrome.alarms.create(ALARM, { delayInMinutes: m, periodInMinutes: m }); }

async function api(link, path, body) {
  const base = core.apiFor(link.origin);
  if (!base) throw new Error('ORIGIN');
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store', headers: { authorization: 'Bearer ' + link.token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  // The site signed out everywhere or the token expired: forget it. The site connects again on the next visit.
  if (r.status === 401) { const s = await get({ link: null }); if (s.link && s.link.token === link.token) await set({ link: null }); throw new Error('DISCONNECTED'); }
  if (!r.ok) throw new Error('API_' + r.status);
  return r.json();
}
/** One of your own trade offers pages, as HTML text. Nothing in it is run. */
async function steamPage(path) {
  const r = await fetch('https://steamcommunity.com/my/tradeoffers/' + path, { credentials: 'include', cache: 'no-store' });
  const url = new URL(r.url);
  if (url.origin !== 'https://steamcommunity.com' || url.pathname.startsWith('/login')) throw new Error('STEAM_SIGNED_OUT');
  if (!r.ok) throw new Error(r.status === 429 ? 'STEAM_BUSY' : 'STEAM_UNAVAILABLE');
  return r.text();
}
/** The offers of the watched trades. Accepted ones are in the history page, so it goes first. */
async function look(items, known) {
  const codes = new Set(items.map(i => i.code)), found = new Map();
  for (const side of ['sent', 'received']) {
    const wanted = items.filter(i => i.side === side).map(i => i.code);
    for (const page of ['?history=1', '']) {
      if (!wanted.some(c => !found.has(c))) break;
      for (const o of core.parseOffers(await steamPage((side === 'sent' ? 'sent/' : '') + page), known)) if (codes.has(o.code)) {
        const before = found.get(o.code);
        // A trade can have an old declined offer and a new one: accepted wins, then the newest offer.
        if (!before || o.state === 'ACCEPTED' || (before.state !== 'ACCEPTED' && BigInt(o.offerId) > BigInt(before.offerId))) found.set(o.code, o);
      }
    }
  }
  return [...found.values()];
}
async function report(link, sightings) {
  const { reported } = await get({ reported: {} });
  const news = sightings.filter(o => reported[o.offerId] !== o.state).slice(0, 50);
  if (!news.length) return;
  await api(link, '/extension/observations', { items: news });
  const next = { ...reported }; for (const o of news) next[o.offerId] = o.state;
  await set({ reported: Object.fromEntries(Object.entries(next).slice(-200)) });
}
/** What the trade offers pages already noted (offers.js) goes straight to the site, without waiting for a visit. */
async function flushPending(link) {
  const { pending } = await get({ pending: [] });
  if (!pending.length) return;
  await api(link, '/extension/observations', { items: pending });
  const now = await get({ pending: [] });
  await set({ pending: now.pending.filter(p => !pending.some(d => core.sameItem(d, p))) });
}
async function announce(link, completed) {
  const { notified } = await get({ notified: [] }), news = completed.filter(c => !notified.includes(c.id) && Date.parse(c.at) > link.since);
  if (!news.length) return;
  await set({ notified: [...notified, ...news.map(c => c.id)].slice(-200) });
  const es = /^(es|ca|gl|eu)/.test(chrome.i18n.getUILanguage());
  for (const c of news) chrome.notifications.create('trade:' + c.id, { type: 'basic', iconUrl: 'icons/icon-128.png', title: es ? 'Intercambio completado' : 'Trade completed', message: es ? `Tu intercambio ${c.code} ha terminado.` : `Your trade ${c.code} is done.` });
}
async function tick() {
  const { link, auto, offers } = await get({ link: null, auto: true, offers: {} });
  if (!link || !auto) { await chrome.alarms.clear(ALARM); return; }
  let next = 15, result = 'OK';
  try {
    await flushPending(link);
    const w = await api(link, '/extension/watch');
    next = w.nextMinutes;
    await announce(link, w.completed);
    if (w.items.length) { await report(link, await look(w.items, offers)); }
  } catch (e) { result = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'OFFLINE'; next = 15; }
  await set({ lastCheck: { at: Date.now(), result } });
  await schedule(next);
}
const run = () => running ??= tick().finally(() => { running = null; });

chrome.alarms.onAlarm.addListener(a => { if (a.name === ALARM) return run(); });
chrome.runtime.onStartup.addListener(() => run());
chrome.runtime.onInstalled.addListener(() => run());
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.pending && (c.pending.newValue || []).length) void run(); });
chrome.notifications.onClicked.addListener(async id => {
  const { link } = await get({ link: null }), trade = id.startsWith('trade:') ? id.slice(6) : '';
  chrome.notifications.clear(id);
  if (link && core.apiFor(link.origin)) chrome.tabs.create({ url: link.origin + '/trades/' + encodeURIComponent(trade) });
});

/** Only SkinTandem's own pages (through web.js) can connect, disconnect or switch the background check. */
async function handle(m, origin) {
  const s = await get({ link: null, auto: true, lastCheck: null });
  if (m.type === 'LINK_CONNECT' && /^[A-Za-z0-9_-]{43}$/.test(String(m.token)) && typeof m.account === 'string' && m.account.length <= 100) {
    await set({ link: { origin, account: m.account, token: m.token, since: Date.now() }, reported: {} });
    void run();
  } else if (m.type === 'LINK_OFF' || m.type === 'LINK_SIGN_OUT') {
    if (s.link && s.link.origin === origin) { api(s.link, '/extension/disconnect', {}).catch(() => {}); await set({ link: null }); }
    if (m.type === 'LINK_OFF') await set({ auto: false });
    await chrome.alarms.clear(ALARM);
  } else if (m.type === 'LINK_ON') await set({ auto: true });
  else if (m.type === 'LINK_STATUS' && s.link && s.link.origin === origin && s.auto && Date.now() - (s.lastCheck ? s.lastCheck.at : 0) > 60_000) void run();
  const now = await get({ link: null, auto: true, lastCheck: null });
  return { on: now.auto, account: now.link && now.link.origin === origin ? now.link.account : null, lastCheck: now.lastCheck };
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const origin = sender.origin || (sender.url && new URL(sender.url).origin);
  if (sender.id !== chrome.runtime.id || !m || !core.apiFor(origin)) return false;
  handle(m, origin).then(reply, () => reply(null));
  return true;
});
