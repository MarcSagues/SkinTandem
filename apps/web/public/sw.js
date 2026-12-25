// SkinTandem · browser notifications (S25-C, ADR-018). The wake-up arrives empty: this file reads the news from SkinTandem
// with your own session and shows them. It stores nothing, caches nothing and touches no other request.
'use strict';
const params = new URL(self.location.href).searchParams, es = params.get('lang') !== 'en';
const API = (() => { try { const u = new URL(params.get('api') || '/api/v1', self.location.origin); return u.origin === self.location.origin || (self.location.hostname === 'localhost' && u.hostname === 'localhost') ? u.href : '/api/v1'; } catch { return '/api/v1'; } })();
const T = {
  OFFER: ['Tienes una oferta nueva', 'You have a new offer'],
  REVISION_SENT: ['Han cambiado la oferta. Revísala.', 'The offer changed. Review it.'],
  AGREEMENT_REACHED: ['¡Trato aceptado! Mira el siguiente paso.', 'Trade accepted! See the next step.'],
  SENDER_CHANGED: ['Te mandan la oferta en Steam: solo tienes que aceptarla', 'They are sending you the offer on Steam: just accept it'],
  SEND_REMINDER_12: ['Te quedan menos de 12 horas para enviar la oferta en Steam', 'Less than 12 hours left to send the offer on Steam'],
  SEND_REMINDER_3: ['Te quedan menos de 3 horas para enviar la oferta en Steam', 'Less than 3 hours left to send the offer on Steam'],
  SEND_OVERDUE: ['Ha pasado el plazo para enviar la oferta en Steam', 'The time to send the offer on Steam has passed'],
  EXCHANGE_CONFIRMED: ['¿Ya tienes tus skins? Confírmalo.', 'Do you have your skins? Confirm it.'],
  SKINS_MOVED: ['Parece que el intercambio está hecho. ¿Tienes tus skins?', 'It looks like the exchange is done. Do you have your skins?'],
  EXCHANGE_COMPLETED: ['Intercambio completado', 'Trade completed'],
  STEAM_ACCEPTED_BY_BOTH: ['Intercambio completado', 'Trade completed'],
  AGREEMENT_CANCELED: ['Han cancelado el intercambio', 'The trade was canceled'],
  AGREEMENT_NOT_SENT: ['Han cancelado el intercambio', 'The trade was canceled'],
  MESSAGE_RECEIVED: ['Tienes un mensaje nuevo', 'You have a new message'],
  REQUEST_MATCH: ['Han publicado una skin que buscas', 'Someone listed a skin you are looking for'],
  SAVED_CHEAPER: ['Ha bajado una skin que guardaste', 'A skin you saved is cheaper now'],
  SAVED_GONE: ['Ya no está una skin que guardaste', 'A skin you saved is no longer available'],
  AUTO_LISTED: ['Hemos publicado tus skins nuevas', 'Your new skins are on the Market'],
  MODERATION_CASE: ['Hay un caso que solo puedes revisar tú', 'There is a case only you can review'],
  SANCTION_ISSUED: ['Aviso sobre tu cuenta', 'Notice about your account'],
};
const NEWS = ['Tienes novedades', 'You have news'];
const text = kind => (T[kind] || (/^(OFFER|TRADE)_SENT$|^OFFER_CREATED$/.test(kind) ? T.OFFER : NEWS))[es ? 0 : 1];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => e.waitUntil((async () => {
  let news = [];
  try {
    const get = (path, headers) => fetch(API + path, { credentials: 'include', cache: 'no-store', headers });
    // Every API call carries the session's own token, read the same way as the page does.
    const session = await get('/auth/session').then(r => r.ok ? r.json() : null);
    const r = session && await get('/notifications', { 'x-csrf-token': session.csrfToken });
    if (r && r.ok) news = (await r.json()).filter(n => !n.read_at && Date.now() - Date.parse(n.created_at) < 15 * 60_000);
  } catch { /* offline or signed out: a neutral notice below */ }
  const n = news[0], trade = n && n.trade_id && /^[A-Za-z0-9_-]{1,100}$/.test(n.trade_id) ? n.trade_id : null;
  // S26-H: only skipped when that very trade is on screen; in any other page of the site it is still news.
  const open = await self.clients.matchAll({ type: 'window' });
  if (trade && open.some(c => c.visibilityState === 'visible' && c.focused && new URL(c.url).pathname === '/trades/' + trade)) return;
  // One notice per trade: a newer one takes its place.
  await self.registration.showNotification('SkinTandem', { body: n ? text(n.kind) : NEWS[es ? 0 : 1], icon: '/apple-icon.png', badge: '/apple-icon.png', tag: trade || 'news', renotify: true, data: { path: trade ? '/trades/' + trade : n && n.kind === 'REQUEST_MATCH' ? '/looking-for' : '/' } });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.path || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    if (open.length) { const c = await open[0].navigate(url).catch(() => null); if (c) return c.focus(); }
    return self.clients.openWindow(url);
  })());
});
