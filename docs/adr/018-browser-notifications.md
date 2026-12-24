# ADR-018 — Browser notifications (S25-C)

**Status:** built 2026-12-24 at Marc's request ("add Chrome notifications if people accept them").

- Standard Web Push, off until the person presses the button and the browser asks. Works with the site closed while the browser runs; on iPhone only from the home screen.
- The push is **empty**. Google, Mozilla, Apple or Microsoft learn that a browser was woken by SkinTandem, never who, what or which skin. `public/sw.js` then reads `/notifications` with the person's session and shows a short text without names; signed out, a neutral one.
- The address comes from the browser, so only the four known push services over https are accepted (no server-side requests to anywhere else). At most 10 browsers per person; deleted on sign-out, on account deletion and when the service answers 404/410.
- The VAPID key is derived from `TRADE_LINK_KEY` with its own label (`derived-keys.ts`), so deployments need no new secret. Changing that key makes browsers subscribe again on the next visit.
- A dispatcher looks every 10 s for notifications of the last 10 minutes; each wakes a browser at most once.
