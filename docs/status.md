# MVP 0.20 · Shared work and inventory follow-up

The [shared board](product/COORDINATION.md) tracks live issues and the next owner. Steam sign-in and inventory sync are in place. The 0.19 rollout added CSFloat EUR estimates, optional external previews and accessory images. Marc reported access denied during pricing and an absent applied charm. Neither live issue is closed. Version 0.20 separates ECB and listings errors, supports operator configuration on Windows and recognizes image-only keychain blocks. Recheck both in staging.

# Checkpoint 2026-12-20 — MVP 0.18 (inventory pricing and applied stickers)

Marc confirmed a successful live Steam inventory import after the 0.16 visibility fix.
Staging had no catalog worker and the importer ignored sticker descriptions.

- Optional Skinport EUR worker in the local staging launcher, with persisted local
  opt-in and stop control. No external request from the inventory API or Steam sync.
  Inventory shows catalog status, partial quote coverage, and a priced subtotal.
- Migration 013 adds current and revision sticker labels while keeping pricing rules
  and existing inventory intact. The English Steam description parser preserves
  repeated names and drops markup. Cards expand to show names. Inventory and
  Market support name searches. Changed sticker information blocks acceptance
  until a new revision. Unknown sticker data cannot certify a bare skin.
- Validation includes synthetic API and Steam fixtures, a populated database upgrade,
  React markup rendering, a 30,000-row simulated catalog, typecheck and production
  build. No live Skinport requests, desktop Docker/PowerShell execution, or browser
  validation of Marc's inventory from this development environment. The local operator
  still needs to opt in and resync to verify real coverage. No sticker premium,
  physical slot, scrape wear, unconfirmed Doppler phase, or automatic Steam action.

# Checkpoint 2026-12-20 — MVP 0.17 (negotiation chat)

- **Private notifications:** a sent message atomically creates or refreshes one unread
  alert for the counterparty, not the sender. The trade lock serializes concurrent sends;
  after reading, the next message creates a new alert. Notifications contain no message text.
- **Chat history:** the participant-only endpoint returns the latest 100 chronologically;
  an exclusive same-trade message ID cursor loads earlier pages, with timestamp/ID ordering.
  Hidden messages stay redacted. Older/Newer navigation, retry and latest-message scrolling
  preserve the negotiation revision independently. Opening a message alert selects Chat on
  mobile and desktop. Existing in-app polling is retained; no push delivery or outbox worker.
- **Validation:** `pnpm test:all` passed (155 passed, 8 skipped, 0 failures: 78 API/domain,
  34 Steam adapter, 14 pricing, 12 DB, 11 web and 6 staging). `pnpm typecheck` and final
  `pnpm build` passed. The added HTTP and pagination regressions cover concurrent sends,
  alert ownership/read behavior, 205 equal-time messages, hidden content and foreign cursors.
  The mobile alert-open scenario was added to the optional browser smoke script and syntax
  checked, but no working Chromium was available. Standalone PostgreSQL tests are delegated
  to CI. No migrations, dependencies, new provider calls or automated Steam actions.
- **Next:** Marc has migrated to the GitHub clone but has not yet retested live inventory sync.
  Rehearse inventory and negotiation with two consenting Steam accounts before beta. Keep
  unverified Steam outcomes clearly separate from confirmed evidence.

# Checkpoint 2026-12-20 — MVP 0.16 (live inventory public-visibility fix)

Marc signed in on local staging and submitted a redacted diagnostic: HTTP 200, success 1,
174 reported inventory items, 171 visible assets, 168 descriptions, page parser valid.
Terminal-count equality previously made such a response unavailable. The exact upstream
reason for the three absent assets is not established.

- Accept the narrow case of a valid nonempty single terminal page with reported total within
  the page size and fewer observed assets. Reject positive totals with zero assets,
  incomplete/short multi-page responses, inconsistent identity or malformed metadata.
- Successful sync returns notVisibleCount separately from notTradableCount, and the UI
  explains the public visibility gap. Absent items are unavailable; retain history, close
  active listings, never infer a verified Steam outcome. No migration or secret changes.
- Validation: 11 inventory-adapter tests passed including redacted-shape regression and
  negative pagination cases. Targeted inventory service/API tests: 12 passed, 2 skipped
  (standalone PostgreSQL required), no failures. Typecheck and production build passed.
- Real resync needs Marc to apply the patch locally; no automated external request performed
  by this development environment.

# Checkpoint 2026-12-20 — MVP 0.15 (local Steam staging)

- **Isolated Docker Desktop staging:** distinct Compose project, named database/CA volumes, HTTPS on IPv4 loopback only, no direct API/database ports, no pricing or inspection provider, no automatic Steam actions. The existing OpenID configuration rejects alternative ports, so port 443 is required. No previous installation is stopped or migrated.
- **Windows launcher:** local Docker context and loopback DNS checks, private one-time keys, health-aware startup, exports only the public CA, local smoke check. Optional separate real PostgreSQL regression suite uses a disposable database instance on an internal network.
- **Smoke:** validates gateway TLS, expected migration, Steam mode, demo disabled, anonymous access denied, private routes blocked, exact OpenID destination/realm/return URL and binding cookie. Never follows the redirect. Six new tests pass, including actual loopback HTTPS with a fixture and negative cases. Compose YAML inspected statically. Typecheck and production web/API build pass with staging URL.
- **Limits:** this Linux environment does not have Docker Desktop, PostgreSQL server or PowerShell. The Compose stack and launcher were not executed here, the eight PostgreSQL-only tests still require a real run, and no Steam login, inventory request or trade was performed. Caddy/Windows browser trust and Steam acceptance of the staging hostname need a controlled local rehearsal.
- **Next:** run `start-staging.cmd -RunPgTests` on Marc's PC, follow [the acceptance checklist](staging.md) with two consenting accounts, and record redacted results. No public deployment or production secret changes.

# Checkpoint 2026-12-20 — MVP 0.14 (unverified closure and safe reservation release)

Continues 0.13. Steam verification still gated; official documentation reconfirmed offer reads require a user authentication key, not OpenID identity alone. No new external service or credentials.

- **Migration 012:** closure requester/time constraints, unverified terminal check and REFRESH_REQUIRED inventory outcome.
- **Trade flow:** explicit closure request while agreed or reported pending, frozen revision/reservations, notification and audit of participant attestation. Other participant may confirm immediately; requester may explicitly confirm after 48 hours or withdraw sooner. 48 hours is an initial product decision. No timer-only cancellation, no automatic Steam result/reputation.
- **Handoff:** pause link during closure; no new-offer link once a reference is reported. A verified matching observation clears a pending request and continues verified state machine.
- **Inventory:** atomic reservation release and invalidation/fencing of in-flight reads. Closed real-item listings stay closed. A new complete user-triggered Steam sync is required; fictional demo items may be reused. Preserved rate-limit cooldown; same fence on verified completion/terminal observations.
- **UI:** closure controls and explicit check, Action needed/Waiting/Completed tabs, truthful unverified result, dispute access. External offers remain under user control; local closure does not cancel them.
- **Validation:** `pnpm test:all` 144 passed, 8 skipped, 0 failed (75 API/domain, 32 Steam, 14 pricing, 12 DB, 11 web); updated HTTP audit/attestation regression separately passed, targeted inventory fencing and deadline/verified-precedence passed. `pnpm typecheck` and final production `pnpm build` passed. Eight standalone PostgreSQL tests require TEST_DATABASE_URL; browser smoke unavailable without working Chromium. No live Steam/provider requests or deployment.
- **Next:** controlled live Steam login/inventory/handoff, real PostgreSQL and browser tests, authorized source for actual offer/reversal status. Review 48h fallback, provider terms and privacy before public beta.

# Checkpoint 2026-12-20 — MVP 0.13 (individual skin details)

Continues 0.12. Core login, manual Steam inventory sync, negotiations/reservations, pricing worker and no-custody model preserved.

- **Direct inventory metadata:** parse optional per-asset float/paint seed/inspect certificate from the existing approved Steam response. Exact asset ID, app/context, duplicate/bounds/exterior checks; no added Steam requests, no certificate decoding. Unknown metadata stays unavailable; verify actual provider response shapes in a controlled deployment.
- **Migration 011:** double-precision float, paint seed/index, field provenance and observation timestamps, bounded inspect links, shared inspection provider gate, pricing view fixes and immutable item details on revisions. Verified immutable observations may survive omission on later refresh of the same asset; conflicting direct observations fail closed.
- **Phase lookup:** optional CS2.SPACE adapter, off by default, operator approval/config plus explicit user action. No subscription or live request made. Fixed endpoint/timeout/size, quota lease and backoff, exact owner/asset/hash/quantity and fresh source timestamp; known paint kit and phase must agree. First page only (coverage partial), unknown or unsupported phase stays unknown. Provider failure does not invalidate a successful Steam snapshot.
- **UI:** float/pattern/phase on item cards, item detail, request matching and negotiation; validated inspect link when available; existing price provenance and no-price behavior. Historical item snapshots don't inherit new metadata or price. Exact phase reference only, no guessed rarity, float, seed, or sticker premiums.
- **Validation:** `pnpm test:all` 137 passed, 8 skipped, 0 failed (70 API/domain, 32 Steam, 14 pricing, 11 DB, 10 web). Final strengthened phase/price regression passed; final `pnpm typecheck`, `pnpm test:web` (10/10) and `pnpm build` passed. Eight standalone PostgreSQL tests skipped without TEST_DATABASE_URL. Browser smoke not run (no functional Chromium executable); live Steam/provider requests and deployment not performed.
- **Next:** controlled real login and inventory/inspect check with Marc's own account, commercial/privacy review before enabling optional providers, standalone PostgreSQL/browser verification. Authorized Steam offer-state and reversal attribution remains the main integration blocker; no automatic trade, cash payment, custody or fabricated reputation.

# Checkpoint 2026-12-20 — MVP 0.12 (optional reference pricing)

Continues 0.11. Implemented the documented Skinport public CS2 EUR listing median adapter and an operator-opt-in background worker. Live activation is disabled by default; no external provider request or Steam trade action was made. Commercial data-use/redistribution terms, real response, pricing accuracy and deployment remain to be verified; see [ADR-008](adr/008-skinport-pricing.md).

- **Migration 010:** persist the exact Steam market hash name on subsequent inventory syncs; share catalog quotes across users and replicas; retain quote identity for unknown/out-of-stock entries. View resolves prices at read time with 24-hour source freshness and exact variant. Existing Steam assets need resync. Unverified Doppler/Gamma phase, missing quotes, stale quotes and generic variant fallbacks remain unpriced.
- **Worker:** no upstream price requests during API/user flows. Explicit environment opt-in, fixed public endpoint (no API key), 10-minute DB cooldown, 90-second fenced lease, bounded timeout and decoded payload, rate-limit backoff. Atomic replacement, failed refreshes preserve only still-fresh last-good estimates.
- **Application:** Market, inventory, profile, community requests, matches and trade room use the same pricing view. Price-source/date shown; unknown last in price sorting; coverage shown in owner inventory. Historical revisions preserve original estimate/provenance even after a refresh, expiry or error. No pricing operation changes ownership, reservation, Steam status or reputation.
- **Validation:** `pnpm typecheck` passed, `pnpm test:all` 128 passed, 8 skipped, 0 failed (68 API/domain, 27 Steam, 14 pricing, 11 DB, 8 web), production `pnpm build` passed. Final targeted API/inventory suite 13/13 and exact catalog matching regression passed after incremental changes. Worker refuses startup without opt-in. The 8 skipped tests require a disposable standalone PostgreSQL; browser smoke, live provider/Steam tests and Compose deployment not run here. 
- **Next:** review provider data terms and test live prices in an authorized controlled deployment; determine a permitted exact float/phase inspection provider; independently test real PostgreSQL and manual Steam login/inventory. Rejected/reversed Steam offer monitoring remains blocked on authorized evidence. No custody, payments, loans or paid promotion added.

# Checkpoint 2026-12-20 — MVP 0.11 (inventory consistency and truthful estimates)

Continues the supplied Claude MVP 0.10 project, preserving Steam OpenID login, Trade URL setup, negotiation, moderation, sanctions, observability and deployment scaffolding.

- **Inventory:** reject malformed, oversized, duplicate, inconsistent-total or incomplete paginated reads; never treat an incomplete response as an empty inventory. Strict ID and app/context checks. Manual refresh only.
- **Migration 009:** database-backed per-user refresh lease (120 s) with attempt fencing. Revalidate verified identity and bound Trade URL at commit. A late response cannot overwrite a newer sync. Existing reservations and historical trade data remain untouched.
- **Market eligibility:** 24-hour complete, successful public inventory freshness policy; a failed refresh immediately excludes cached assets from new listing, matching, or agreement operations. Owner sees cached items with sync-required availability. Freshness duration is an initial implementation decision. No Steam outcome is inferred from disappearance.
- **Estimates:** unknown price no longer becomes a zero-value trade or matching recommendation. Trade and profile summary estimates are nullable when required quotes are missing. Strict max float requires known float. The standalone pricing contract and tests are included, but provider and real price ingestion are not wired.
- **Security:** original archive retained; `.env.production`, local certificate, log and nested old patch excluded from this checkpoint without using production secrets. Regenerate any real credentials shared in the original archive. No live Steam requests or deployment performed in this checkpoint.
- **Validation:** `pnpm test:all` passed (119 passed, 8 skipped; no failures), `pnpm typecheck` and `pnpm build` passed. Added a further API regression for unknown price summaries; final targeted API tests (10/10) and web tests (7/7) passed, as did typechecking. This is 120 distinct passing tests across the suite and targeted rerun, not a second full-suite run. Independent PostgreSQL-only tests require `TEST_DATABASE_URL`; live Steam login, inventory, and browser smoke remain unverified in this environment.
- **Next:** controlled HTTPS Steam login/inventory integration validation, then select an authorized price/float provider; shared upstream quota protection and standalone PostgreSQL testing before public beta. Offer status/reversal observation still requires separate approved evidence source. See [ADR-007](adr/007-inventory-consistency.md).

# Checkpoint 2026-12-19 — MVP 0.10 (Steam inventory sync)

- **Decision (Marc, 2026-12-19):** inventory source = Steam Community's public CS2 inventory endpoint (ADR-001, option A). No key; the inventory must be Public; strict unpublished rate limit; no float and no price.
- **Adapter** `packages/steam-adapter/src/inventory.ts`: fixed URL `steamcommunity.com/inventory/{steamId64}/730/2?l=english&count=2000`, pagination by `last_assetid` (max 5 pages), no redirects, 10 s timeout, 8 MB cap. 403/`null` = PRIVATE, 429 = RATE_LIMITED, anything malformed = UNAVAILABLE (never a partial inventory). Category from the `Type` tag, wear from `Exterior`, title without the exterior suffix, trade lock from `tradable`.
- **DB** `008_steam_inventory.sql`: `inventory_items.float` nullable (only for `source='steam'`), `price_known` (synced items: false, price 0), `steam_asset_id`, `icon_path`, `removed_at` (items that leave Steam are kept for history, never deleted); `steam_inventory_sync` (atomic per-user cooldown, last result, item count).
- **API:** `GET /me/inventory/sync` (eligibility, last sync, visibility, next allowed sync) and `POST /me/inventory/sync`. Requires a verified Steam account **and** a Trade URL bound to it (Marc's rule) — otherwise 409 `STEAM_ACCOUNT_REQUIRED` / `TRADE_URL_REQUIRED`. Cooldown 60 s (300 s after Steam answers 429) → 429 `SYNC_COOLDOWN`; one Steam request at a time per API process. Gone items get `removed_at`, trade-locked or gone items lose their active listing. PRIVATE sets `inventory_visibility=NOT_PUBLIC`; OK sets `PUBLIC`.
- **Web:** "Sync with Steam" panel in Inventory (steam mode), Steam item images from Steam's CDN, "No price yet" instead of €0.00.
- **Local test domain:** `https://skintandem.lvh.me` instead of `localhost`: Steam's firewall (Akamai) answers "Access Denied" to OpenID requests whose `return_to`/`realm` contain `localhost` or `localtest.me` (checked with Marc's browser). `CADDY_LOCAL_CERTS=local_certs` keeps Caddy's local CA for that domain; empty in production.
- **Open:** price source, float (needs inspect data), offer-status observation.

---

# Checkpoint 2026-12-19 — MVP 0.9.2 (local Steam test with Docker Desktop)

- `scripts/setup-production.ps1` (PowerShell 5.1/7): default `localhost`, cryptographically secure secrets, UTF-8 without BOM and LF line endings (Compose would not read the first key after a BOM). Tested with PowerShell 7.4 (invalid inputs rejected, refusal to overwrite, 32-byte key) and `docker compose config` with its output.
- `.gitattributes` keeps LF on `.sh`, YAML, Dockerfiles and Caddyfile on Windows.
- Rehearsal with `DOMAIN=localhost`: Caddy issues a local certificate, the API in steam mode reports `ready`, `start` returns 303 with a Secure cookie, and the web serves on `https://localhost`. The Caddy root (`/data/caddy/pki/authorities/local/root.crt` in the container) validates the served certificate. Steps in `docs/runbook.md#local-steam-test`.

---

# Checkpoint 2026-12-19 — MVP 0.9.1 (production deployment)

- `scripts/setup-production.sh <domain>`: generates `infra/deploy/.env.production` (600) with `DOMAIN`, `POSTGRES_PASSWORD`, `TRADE_LINK_KEY`, `METRICS_TOKEN`. Rejects URLs/paths/ports and never overwrites.
- `infra/deploy/compose.prod.yaml` (PostgreSQL + API + web + Caddy with automatic HTTPS), `Caddyfile`, `api.Dockerfile`, `web.Dockerfile`, `.dockerignore`. Every URL is derived from `DOMAIN`. Only 80/443 are published.
- The API accepts `HOST` (`0.0.0.0` inside the container; local by default).
- Validated: the generator (4 invalid inputs rejected, refusal to overwrite, permissions 600), `docker compose config`, `caddy validate`, and a native rehearsal of the whole chain (Caddy 2.9.1 with HTTPS → Next standalone build → API in steam mode from env → `start` → Steam with correct realm/return_to and a `Secure; HttpOnly; SameSite=Lax` binding cookie; HTTP→HTTPS 308; `/metrics` and `/docs` 404; demo login refused; logs without secrets). **Not run:** `docker build` (no Docker daemon here) or the real hop to steamcommunity.com.

---

# Development checkpoint 2026-12-19 — MVP 0.9 (real Steam sign-in)

**ADR-001 approved by Marc** on 2026-12-19 with his conditions (Trade URL mandatory; public inventory as a separate requirement). Scope: identity only.

- **Verifier:** `SteamDirectVerifier` (OpenID 2.0 direct verification against Steam's fixed endpoint; no crypto of our own, no redirects, 5 s timeout, 4 KB cap, strict parsing). 5 tests with a fake provider (valid, invalid, wrong namespace, duplicates, redirects, 500, oversized response, network failure, timeout, foreign endpoint).
- **Critical bug fixed:** the ADR-004 preflight rejected Steam's real `openid.signed` (which includes `signed`). Every real sign-in would have failed. Checked against public examples of real Steam responses; regression test added.
- **Steam mode** (`AUTH_MODE=steam`): fails closed without PostgreSQL, `TRADE_LINK_KEY`, HTTPS `WEB_ORIGIN`/`STEAM_REALM`/`STEAM_CALLBACK_URL` on the same origin, or if asked to seed demo data (8 startup tests). `GET /auth/steam/start` and `/callback` routes, browser binding cookie, Secure session, failure redirect with an allowlisted code, demo login refused, CORS/origins limited to `WEB_ORIGIN`. `TRUST_PROXY` for rate limits behind a proxy (test with spoofed X-Forwarded-For).
- **End to end** (`apps/api/test/steam-login.test.ts`, PostgreSQL): start → Steam → callback with the real format → direct verification → verified account → session → Trade URL bound to the SteamID; replay, invalid signature and missing cookie refused; same SteamID = same account.
- **Web:** "Sign in with Steam" button when the API offers it, readable error messages (shown once, clean URL), no demo selector in steam mode, display names from the API (real IDs are never shown as names), inventory notice (no sync yet), mode-specific copy in the Steam handoff.
- **ADR-004:** retention of challenges/nonces (1 day), new accounts named `Steam user NNNN`.

Validation 0.9: `pnpm typecheck` OK; `pnpm test:all` = 60 (+6 skipped without PostgreSQL) + 18 + 11 + 6 = **95 passing, 0 cancelled**; `pnpm test:pg` on PostgreSQL 16 = **66 passing** (includes the end-to-end Steam sign-in); demo browser smoke OK; steam sign-in screen checked with an intercepted capability (axe 0, desktop and mobile); `pnpm build` OK. **Not run:** a real sign-in against steamcommunity.com (no HTTPS domain or outbound access from this environment). Checklist in `docs/runbook.md#steam-mode-deployment`.

---

# Development checkpoint 2026-12-19 — MVP 0.8 (Steam trading setup)

Marc's rule: to see the inventory and to send offers without being Steam friends, the user must configure their Trade URL. Recorded in ADR-001 (decisions of 2026-12-19). Nuance verified against Steam's documentation: the Trade URL enables offers from non-friends; inventory visibility is a separate privacy setting (Public), so both are requested.

- **DB:** `007_trading_setup.sql`: `steam_trading_setup` (account ID, token encrypted AES-256-GCM, link bound to a verified SteamID, inventory visibility only via authorized sync).
- **API:** `trading-setup.ts`. Strict validation with the existing parser; verified accounts must use the Trade URL of their own SteamID. The token is never returned (only `••••xx`) or logged. Mandatory rule on both sides for listings, requests, offers, counters and acceptances (`TRADE_URL_REQUIRED` / `COUNTERPARTY_NOT_READY`). `GET /trades/:id/handoff`: only the sender of an agreed trade receives the recipient's link, and only if it is bound to a verified SteamID; in the demo it is never revealed.
- **Web:** "Steam trading setup" panel on your own profile and a dialog from the "Add your Steam Trade URL…" banner (step 1 Trade URL with link to Steam's privacy page; step 2 public inventory). The Steam handoff shows per role who sends and why the button is disabled. Fixed in passing: the banner did not appear until the next poll after removing the URL from the profile.

Validation 0.8: `pnpm typecheck` OK; `pnpm test:all` = 59 (+5 skipped without PostgreSQL) + 13 + 11 + 5 = **88 passing**; `pnpm test:pg` on PostgreSQL 16 = **64 passing**; browser smoke with removing/re-adding the Trade URL and handoff roles; axe 0 violations and no overflow (1440 and 360 px) on the new screens; `pnpm build` OK.

Still gated (ADR-001): the real Steam OpenID verifier/callback (needs an HTTPS domain and Marc's test account), inventory sync and its source, and offer-status observation.

---

# Development checkpoint 2026-12-19 — MVP 0.7 (observability)

Without new dependencies. Details in `docs/runbook.md`.

- **Logs:** one JSON line per request (`requestId`, method, route template, status, ms) and `unhandled_exception` with the error class only. Never cookies, CSRF tokens, bodies, query strings, IPs or user/trade IDs. Verified with tests and with the logs of a real smoke run (853 lines, 0 identities or secrets). `LOG_FORMAT=off` to silence them.
- **Request ID:** `X-Request-Id` on every response; a well-formed incoming one is kept, anything else is replaced.
- **Metrics:** `GET /metrics` in Prometheus format, off unless `METRICS_TOKEN` (24+ characters, Bearer, constant-time comparison) is set. Counters: requests by route template and status, latency histogram, rate limits by bucket, 500 errors, connections dropped by PostgreSQL. Aggregated gauges from the database: trades by status and verification source, active listings and sessions, open moderation cases and age of the oldest, active sanctions. No identities. Unknown routes collapse into `unmatched`.
- **Readiness:** `/health/ready` returns 503 if any migration this build expects is missing.
- **Alerts:** `infra/monitoring/alerts.yml` (7 rules: down, 5xx > 2%, p95 > 1 s, connections dropped, rate-limit spikes, moderation backlog > 24 h, trades in MISMATCH). Validated with `promtool check rules`; the real `/metrics` output after the smoke run passes `promtool check metrics`.

Validation 0.7: `pnpm typecheck` OK; `pnpm test:all` = 55 (+5 skipped without PostgreSQL) + 13 + 10 + 5 = **83 passing**; `pnpm test:pg` on PostgreSQL 16 = **60 passing** (includes readiness 503 and the dropped-connection metric); browser smoke OK; `pnpm build` OK. Not run: remote CI, real Prometheus/Alertmanager, dashboards.

---

# Development checkpoint 2026-12-19 — MVP 0.6 (sanctions and appeals)

Marc asked to continue with sanctions. There is no penalty policy yet, so the mechanism leaves the choice to the moderator, with conservative limits. Details in `docs/adr/006-sanctions.md`.

- **DB:** `006_sanctions.sql`: `sanctions` (restriction only 1–90 days, no self-sanction, consistent revocation), `appeals` (one per sanction; database trigger requiring a moderator other than the issuer), `moderation_actions` extended with sanction/appeal links and new constraints (validated on PGlite and PostgreSQL 16 with a non-superuser), `notifications.sanction_id`. Second demo moderator `mod2` ("Riley (moderator)").
- **API:** `restrictions.ts` holds one definition of "restricted right now" (database clock). Applied to offers, counters, acceptances, listings, requests and chat for the user (`403 ACCOUNT_RESTRICTED`) and for whoever tries to trade with them (`409 COUNTERPARTY_RESTRICTED`, no reason given). Their listings and requests disappear from the market. Endpoints to issue, revoke and list sanctions, appeal, and resolve appeals. A sanction issued from a report closes that report. `/me` includes the active restriction.
- **Race fixed:** two moderators could create two simultaneous restrictions. The user row is now locked; PostgreSQL test with 4 concurrent requests → 1 restriction (fails 3/3 without the lock).
- **Web:** "Sanction …" in report cards and dispute cases (dialog with type, days and reason); "Sanctions" tab with open appeals and active sanctions; restriction banner with "Details and appeal"; "Account notices" dialog, also opened from the notification. Avatar initials taken from the display name.

Validation 0.6: `pnpm typecheck` OK; `pnpm test:all` = 50 (+3 skipped without PostgreSQL) + 13 + 10 + 5 = **78 passing**; `pnpm test:pg` on PostgreSQL 16 = **54 passing**; browser smoke with report → restriction → blocked user → appeal → the issuer cannot decide it → a second moderator lifts it; axe 0 violations and no overflow (1440 and 360 px) on the new screens; `pnpm build` OK. Not run: remote CI.

---

# Development checkpoint 2026-12-19 — MVP 0.5 (reports, disputes, moderation)

Migration 005 approved by Marc. Details and rules in `docs/adr/005-moderation.md`.

- **DB:** `005_moderation.sql` with `staff_roles`, `reports`, `disputes`, `moderation_actions` (append-only via trigger), `messages.moderation_status`, `notifications.dispute_id`. `CHECK` constraints prevent self-reports, self-review, inconsistent resolutions and message reports outside their trade; partial index for one open case per person and target. Demo moderator `mod` ("Morgan (moderator)") via `seeds/002_moderation_demo.sql`, also applied to pre-existing demo databases.
- **API:** `apps/api/src/moderation.ts` + `moderation-controller.ts`. Reports (trader, message, listing), disputes from `AGREED` onwards, moderator queue, dispute case file with chat, resolution with a required note, message hiding, notifications. Authorization: participant-only (404 without leaking existence), moderator-only (403), conflict of interest (403). New `report` limit of 10/hour.
- **Web:** "Report" button on the other trader's chat messages and "Report trader" on profiles; "Problem with this exchange?" panel with "Open dispute" and status in the Steam handoff; "Moderation" tab visible only to moderators (Reports/Disputes queue, case view). Hidden messages show "Message removed by moderation".
- **Fixed in passing:** profile heading levels (axe heading-order).

Validation 0.5: `pnpm typecheck` OK; `pnpm test:all` = 46 (+3 skipped without PostgreSQL) + 13 + 9 + 5 = **73 passing**; `pnpm test:pg` on PostgreSQL 16 = **49 passing** (includes 4 concurrent resolutions → 1 decision, 1 audit row, 1 notification); browser smoke with the full flow (report → dispute → moderator hides message and resolves → participant sees the result); axe 0 violations on the new screens; mobile 360 px without overflow; `pnpm build` OK. Not run: remote CI.

Pending in moderation: sanctions (suspensions, listing removal), appeals, moderator read-access audit, retention/redaction, several moderators in the demo.

---

# Development checkpoint 2026-12-19 — MVP 0.4.2 (PostgreSQL + abuse limits)

## Standalone PostgreSQL validation

- `apps/api/test/db-target.ts`: with `TEST_DATABASE_URL`, each test gets its own database on a real PostgreSQL server, dropped at the end of the file; without it, PGlite as before. Run: `TEST_DATABASE_URL=postgresql://skintandem:localdev@127.0.0.1:5432/postgres pnpm test:pg`. New `postgres` CI job using a `postgres:16-alpine` service.
- Validated on PostgreSQL 16.15 with a **non-superuser** role (CREATEDB only): migrations 001–004, seed and the whole API suite. 8/8 consecutive runs without failures and without leftover databases.
- `apps/api/test/postgres.test.ts` (real PostgreSQL only): six competing offers on the same asset accepted simultaneously over the pool → exactly one 201, five 409, one AGREED + five SUPERSEDED, one reservation. Stable over 5 repetitions.
- **Bug fixed (production):** the `pg` Pool had no `'error'` listener. If PostgreSQL terminated an idle connection (restart, failover, admin), the Node process crashed with an uncaught exception. Now it logs only the SQLSTATE and the pool reconnects. Regression test terminates the backends and checks `/health/ready` and `/listings`; confirmed failing without the fix.

## Abuse limits

- `apps/api/src/rate-limit.ts`: in-memory fixed windows, bounded in size. Guards in order: per address (before any session lookup) → session → per actor. Buckets and defaults in `docs/api.md`. 429 `RATE_LIMITED` + `Retry-After`; a limited command is not executed (verified: message not stored, no session issued).
- 32 KB JSON cap (413 `PAYLOAD_TOO_LARGE`). Previously, body-parser errors came out as 500; now they are a stable 4xx without internals.
- Limitation: per process. Several instances need Redis (or equivalent) before scaling; `trust proxy` only for the real proxy.

Validation 0.4.2: `pnpm typecheck` OK; `pnpm test:all` = 42 (+2 skipped without PostgreSQL) + 13 + 8 + 5 = **68 passing**; `pnpm test:pg` against PostgreSQL 16 = **44 passing**; browser smoke OK; `pnpm build` OK. Not run: the remote CI job (defined, not executed), load beyond 6 concurrent agreements, multi-instance deployment.

---

# Development checkpoint 2026-12-19 — MVP 0.4.1 (UI validation)

## Browser validation (completed: step 1 of the previous "Next phase")

- `apps/web/test/browser-smoke.py` executed for the first time against Chrome 1440×920 + 390×844 mobile (fresh `PGLITE_PATH=memory://` API + Next dev). Passes completely.
- Visual review of Market, Looking for, Inventory, Trades and negotiation room, desktop and mobile. Accessibility check with axe-core 4 (WCAG rules, run from outside the repo) on the same 8 views: 0 violations after fixes. No horizontal overflow at 360/390 px.
- Fixes:
  - Agreed room: secondary banner said "Only the other participant can accept the current revision." after both had accepted. New `statusNotice()` in `trade-view.ts` with copy per state (AGREED, PENDING_ON_STEAM reported vs. verified, protection, mismatch, reversal without attribution, closed). Unit-tested.
  - Disabled primary buttons ("Open trade offer on Steam", "Trade locked") kept the amber style and looked actionable. They now use a neutral style.
  - Inventory: a reserved item showed "Reserved" + "Listed" at the same time. Now shows "Reserved in agreement".
  - Mobile: the sort select was clipped ("Value: low…"). Labels are now "Lowest value / Highest value" and the market's mobile width is adjusted.
  - Accessibility: accessible names now contain the visible text (profile button, owner button, item image) via `sr-only` text instead of `aria-label`; consistent heading level in Trades.
  - `devIndicators:false` in `next.config.ts`: the Next indicator covered the Market button of the mobile nav in dev.
- The smoke test now also verifies the agreement copy, the Looking for/Inventory/Trades tabs on mobile without overflow, and the reserved state in inventory.

Validation 0.4.1: `pnpm typecheck` OK; `pnpm test:all` = 36 + 13 + 8 + 5 = **62 passing**; `pnpm build` OK; browser smoke OK (`CHROMIUM_PATH=/usr/bin/google-chrome python3 apps/web/test/browser-smoke.py`). Not run: remote CI, standalone PostgreSQL, real devices or Safari/Firefox.

---

# Development checkpoint 2026-12-19 — MVP 0.4

## Implemented and validated

- Typed NestJS API, durable SQL schema/migrations/fictional seeds, embedded local PostgreSQL, optional separate pg adapter.
- Approved design migrated to React/Next.js, using original charcoal/amber visual tokens, Barlow Condensed and Plex font files and existing prototype thumbnails. Responsive four-tab navigation.
- API-driven market cards, grouped inventories, item details, market/wants filters, typo-tolerant search, price source/estimate, real inventory Listed/Hidden controls.
- Looking for request editor (Any / Any knife / Any glove / specific skin), catalog autocomplete, phase/condition/float constraints, live estimated tolerance, matching and near matches, community requests with prefilled offer.
- API-driven negotiation room: client-only drafts, item selectors for both parties, current revision, immutable history diff, viewer-oriented balance, actual persisted chat, accept/counter/edit/decline/withdraw, deliberate reopen (new acceptance required).
- Trades inbox grouped by action/waiting/Steam/completed. Profiles with truthful available metrics; notifications read from actual persisted events.
- Multiple open offers on the same asset; first successful acceptance exclusively reserves it and atomically supersedes competing offers. Simultaneous HTTP accept test passed with exactly one winner.
- Local application sessions: HttpOnly SameSite cookie, hashed random tokens, eight-hour expiry, CSRF, origin checks, rotation, logout and no actor header. API and web now use cookie-based authentication. No real Steam login.
- Steam identity onboarding foundation: registered HTTPS callback/realm preflight, exact provider and SteamID validation, signed-field/nonce checks, ten-minute browser-bound one-time challenges stored as hashes and atomically consumed with persistent nonce replay protection. Simulated evidence cannot provision a verified account or issue a login session. Demo and Steam session modes are isolated; all public Steam login routes remain disabled.
- Read-only Steam integration contracts and verification gates; internal reconciliation tested against synthetic authorized evidence. Steam handoff shows actual agreed checklist but disables unsupported external actions. No live Steam connection or verification.
- Demo inventory picker includes unlisted available fixture items, but never unrelated reserved assets. Production requires explicit consent on nonlisted inventory discoverability.

Validation: typecheck passed; 36 domain/API/session/onboarding tests + 13 adapter tests + 8 database tests + 4 web logic tests = 61 passing; Next.js and TypeScript build passed. Concurrent HTTP requests tested on embedded PostgreSQL only. The first parallel full run reported a test process failure after individual assertions passed; the session suite passed in isolation and the full suite passed with file-level concurrency set to one to reduce embedded database contention/resource use. Browser smoke scenario authored but not executed because Chromium executable was missing in the environment. No remote CI, standalone PostgreSQL load or visual browser validation in this checkpoint.

## Next phase

1. ~~Browser smoke + visual/accessibility review~~ (done in 0.4.1). Pending: Safari/Firefox and real mobile devices.
2. **Blocked by Marc's decision:** Complete the approved Steam OpenID verifier (signature, discovery, restricted network transport), actual HTTPS callback/cookie wiring and controlled-account verification; then inventory/profile and price adapters. Review ADR-001 and ADR-004 before enabling any live provider.
3. Reconcile linked offers when authorized evidence is actually available; real handoff and recipient verification, scheduler/idempotent ingestion, closure policy and inventory refresh; no unverified reputation claims.
4. ~~Standalone Postgres integration + concurrency~~ and ~~base rate limiting~~ (0.4.2). Pending: sustained load, shared limiter store, monitoring/metrics, privacy/retention, secure production configuration, moderation/reports/disputes (needs a new migration) and beta validation. No public deployment of demo mode.
5. Post-MVP: labeled paid placement, pro identity verification (no lending in MVP), iOS client; marketing after validation.

Scope: price estimates/case images are illustrative demo data. Pattern IDs, lock remaining days, Steam account age and verified reputation are not available. The range-based wants filter currently checks up to 3-item combinations across a bounded candidate list and the total inventory, not every possible subset. Search is fuzzy in the client and catalog, while market query API still uses substring. No real payment/price feed. Published visual prototype remains separate.
