# ADR-020 — Notifications in the iPhone app (S26-AJ)

**Status:** built 2026-12-26 at Marc's request ("turn on notifications in iOS too").

- A web view cannot receive Web Push, so the app registers with Apple (APNs). The page asks through `webkit.messageHandlers.notices`; the app answers only to SkinTandem's own page. No script is injected anywhere.
- Unlike the browsers (ADR-018), the app shows the notice without asking us first, so Apple has to know which sentence to show. It gets the **kind** (`loc-key`) and the trade's internal id to open it. Never names, skins, prices or messages. /privacy says so.
- The phone's address is kept in `push_subscriptions` as `https://api.push.apple.com/3/device/<token>`: same limits, same deletion on sign-out and with the account, no new table. Only that exact shape is accepted.
- The key is Marc's APNs key, in `.env.production` through `scripts/iphone-push.sh`. Without it, everything else works and the app says that notifications are not available yet.
- One signed token every 40 minutes, HTTP/2, one connection per round. A phone where the app was deleted is forgotten. Other failures are logged by Apple's reason, never with the address.
- "Send me a test" goes all the way through Apple: only to a phone of the same person, every 20 seconds at most.
