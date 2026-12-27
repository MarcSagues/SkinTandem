# HTTP API v1 — local demo and configured Steam mode

Base `http://127.0.0.1:4000/api/v1`. For authenticated calls use the HttpOnly application session cookie and `X-CSRF-Token` returned by login or session restore. `X-Demo-User` is never an identity source. Swagger UI at `/docs`. Responses include database field names for some resources (transitional); trade commands return typed domain aggregates. Errors: `{error, message}`.

| Method and path | Purpose |
|---|---|
| GET /health/live, /health/ready | Liveness returns the configured authentication mode (`local-demo` or `steam`). Readiness checks database migrations. Neither verifies Steam offers. |
| GET /auth/capabilities | Reports authentication mode and Steam sign-in capability |
| POST /auth/steam/start | Demo: 503. Configured Steam mode: browser-bound OpenID challenge and official Steam login redirect |
| GET /auth/steam/callback | Demo: 503. Steam mode: verify signed assertion and challenge, then issue session; cannot accept client-supplied identity |
| POST /auth/demo | Local demo login with JSON `{"actor":"alice"}`; rotates prior cookie, returns actor, CSRF, expiration |
| GET /auth/session | Restore identity and CSRF from active cookie |
| POST /auth/logout | Revoke session and clear cookie |
| GET /me, /me/inventory | Demo account and its items; listing_id and wants if actively listed |
| GET /traders/:id | Public demo profile; listed count/estimate, verified completed trades, unknown Steam identity history null |
| GET /traders/:id/inventory?tradeId=... | Demo offer picker: publicly listed and unlisted tradable assets; excludes reserved except same authorized room |
| GET /catalog?q=dopler | Searches every tradable CS2 item, also those no trader has (`apps/api/data`), up to 80: title, category, catalog_key, icons, phases and wears. Without `q`, items traders have had |
| GET /listings?category=knife&q=Doppler&acceptsOwn=true | Market filters |
| GET /traders?q=&offset= | Signed-in: every trader by the estimated value of their last synced public inventory, 30 a page; `q` is a name or a SteamID64. Recounted every 30 s |
| GET, PATCH /me/directory | `{visible}`: whether you appear in `/traders` |
| GET /listings/:id | One active listing, by its link. `404` once it is gone or the trader is blocked |
| POST /listings, DELETE /listings/:id | List item / hide listing |
| GET, POST /requests | Get and create own requests |
| GET /requests/community | Requests others can fulfill |
| PATCH /requests/:id, /requests/:id/active | Edit and pause/reactivate |
| GET /public/listings | No sign-in: the 12 most valuable listed skins, at most 4 per category, without traders. Cached for 60 s |
| GET /public/market | No sign-in: same filters, order and pages as `/market`, without traders (allowlisted fields; no asset id, SteamID or inspect link; `view_code` is the certificate rebuilt without the item's number, for the 3D view). `owner` and `acceptsOwn` answer 401; `q` does not search trader names. 120/min per address, cached 30 s |
| GET /public/listings/:id | No sign-in: one listing with the same fields, or 404 |
| GET /me/blocks; PUT, DELETE /me/blocks/:id | Blocked traders. A block hides both from each other, stops offers and messages and closes open offers; agreements stay |
| POST /auth/logout-all | Close every session of the account |
| DELETE /requests/:id | Delete an own request (offers already sent stay) |
| GET /requests/:id/matches | Matches, near matches, two-way matches |
| GET, POST /trades | List or send a trade; draft is client-only |
| GET /trades/:id | Participant-only status, revisions, events |
| POST /trades/:id/revisions | Send a new revision |
| POST /trades/:id/accept | Accept other's current revision |
| POST /trades/:id/decline | Decline received revision |
| POST /trades/:id/withdraw | Withdraw one's sent revision |
| POST /trades/:id/steam-offer | Report ID; does not verify Steam |
| GET /trades/:id/messages?before=..., POST /trades/:id/messages | Participant-only chat; optional older-message cursor |
| GET /notifications, PATCH /notifications/:id/read, PATCH /notifications/read | Own notifications; the last one marks all as read |

Example request:
```json
{"target":{"kind":"category","category":"knife"},"offeredAssetIds":["a-knife"],"tolerance":10}
```
Other targets: `{"kind":"any"}`, `{"kind":"category","category":"glove"}`, `{"kind":"skin","title":"AK-47 | Vulcan"}`.

Send:
```json
{"recipientId":"bob","offeredAssetIds":["a-knife"],"requestedAssetIds":["b-gloves"]}
```
Accept/decline/withdraw: `{"expectedVersion":1}`. All revisions' sides use the ORIGINAL initiator's perspective. A stale version, duplicate reservation or invalid transition returns 409. Multiple open offers for the same asset are allowed; losers close as SUPERSEDED when the first is accepted. No user can send a Steam observation by HTTP. Steam offer IDs remain strings.

The demo offer picker requires an authenticated local-demo application session and never exposes locked inventory or assets reserved by unrelated trades. If a valid participant-only tradeId is supplied, its own reservations remain visible for editing a reopened agreement. Unlisted demo fixture assets are intentionally offer-discoverable; production must implement explicit consent for inventory visibility. Catalog data is seed-only (not a complete CS2 catalog); search tolerates simple spelling mistakes. A supplied wear without maxFloat defaults to that wear’s upper bound; explicit contradictory values are rejected. A request involving an unavailable reserved item reports offerUnavailable instead of silently matching a reduced offer. Unknown reversals, Steam account age and member date are null rather than fabricated.

Chat reads return an array of at most 100 messages in chronological order, newest
page by default. To load the previous page, supply the oldest displayed message ID
as `before`; the cursor is exclusive and must belong to the same trade. Ordering
uses `(created_at, id)` to break timestamp ties. Invalid input is 422; missing or
foreign cursors and non-participants return 404. Hidden messages retain their IDs
and positions but have a null body. Posting a message atomically creates or refreshes
one unread `MESSAGE_RECEIVED` inbox alert for the counterparty (no message content
in the alert). A further message after the alert is read creates a new alert.
This does not change trade version, status, reservations, or verification.

Trade summaries include counterparty_name, offered_count, requested_count, offered_minor, requested_minor (original initiator perspective). The web client presents balances from the current viewer's perspective.

Authentication: set `Origin: http://127.0.0.1:3000` (or http://localhost:3000) for login and mutating requests. Login requires JSON. All protected calls require the session cookie and matching CSRF token, including reads so stale tabs cannot present another user's data. Errors 401 indicate absent/expired/revoked session; 403 invalid origin/CSRF. Swagger is a contract reference; use the web app or a cookie-aware HTTP client for authenticated local tests. Do not copy tokens to logs or source.

## Limits and request errors (0.4.2)

Fixed windows per API process (`apps/api/src/rate-limit.ts`, overridable through `Config.rateLimits`):

| Bucket | Key | Default | Applies to |
|---|---|---|---|
| `ip` | client address | 600 / min | every request, before session lookup |
| `login` | client address | 20 / min | `POST /auth/demo` |
| `read` | session actor | 300 / min | authenticated GET |
| `write` | session actor | 300 / min | authenticated POST/PATCH/DELETE |
| `sync` | session actor | 20 / 10 min | manual inventory sync. Offers, cancel and confirm have no limit of their own (S25-C) |
| `message` | session actor | 20 / min | `POST /trades/:id/messages` |
| `report` | session actor | 10 / hour | `POST /reports`, `POST /trades/:id/disputes` |

`/health/live` and `/health/ready` are exempt. Over the limit: `429 {"error":"RATE_LIMITED"}` with `Retry-After` in seconds (exposed via CORS); the command is not executed. JSON bodies over 32 KB: `413 {"error":"PAYLOAD_TOO_LARGE"}`; malformed JSON: 400. Neither returns a stack trace. Limits are per process: several API instances need a shared store first, and `trust proxy` must be set for the real reverse proxy only.

## Reports, disputes and moderation (0.5, ADR-005)

Reports and disputes are claims for human review. They never change a trade's status, Steam verification, reservations or any public metric.

- `POST /reports` `{targetKind:"USER"|"MESSAGE"|"LISTING", targetId, reason, note?}`. `reason`: `SCAM_ATTEMPT`, `PHISHING_LINK`, `IMPERSONATION`, `HARASSMENT`, `SPAM`, `MISLEADING_LISTING`, `OTHER` (note required). Message reports require participation in the trade (404 otherwise). Errors: `CANNOT_REPORT_SELF` 422, `REPORT_ALREADY_OPEN` 409.
- `GET /me/reports`: your reports with status only (no moderator note, no subject).
- `POST /trades/:id/disputes` `{reason, note}` (participants, only from `AGREED` onwards; `DISPUTE_NOT_AVAILABLE` 422, `DISPUTE_ALREADY_OPEN` 409). `GET /trades/:id/disputes` (participants).
- Moderators only (`403 MODERATOR_REQUIRED`): `GET /admin/queue`, `GET /admin/disputes/:id` (agreement, chat including hidden messages, actions), `POST /admin/reports/:id/resolve` `{decision:"ACTIONED"|"DISMISSED", note, hideMessage?}`, `POST /admin/disputes/:id/resolve` `{decision:"RESOLVED"|"DISMISSED", note}`. `CONFLICT_OF_INTEREST` 403 if the case involves the moderator; `ALREADY_RESOLVED` 409.
- `GET /me` includes `is_moderator`. Hidden chat messages are returned as `{body:null, hidden:true}`.

## Sanctions and appeals (0.6, ADR-006)

- Moderators: `POST /admin/sanctions` `{userId, kind:"WARNING"|"LISTING_REMOVED"|"RESTRICTED", note, days?(1–90, RESTRICTED only), listingId?(LISTING_REMOVED only), reportId?, disputeId?}`. Errors: `CONFLICT_OF_INTEREST` 403, `CASE_MISMATCH` 422, `ALREADY_RESTRICTED` 409. Issuing it from an open report closes that report (and its duplicates) as `ACTIONED`; the response includes `closedReports`.
- `GET /admin/sanctions` (open appeals + active sanctions), `POST /admin/sanctions/:id/revoke` `{note}` (`APPEAL_PENDING` 409 if an appeal is open), `POST /admin/appeals/:id/resolve` `{decision:"UPHELD"|"REVOKED", note}` (`SECOND_MODERATOR_REQUIRED` 403 for the issuer).
- Sanctioned user: `GET /me/sanctions`, `POST /me/sanctions/:id/appeal` `{note}` (one per sanction, `APPEAL_EXISTS` 409; `report` limit). `GET /me` includes `restriction: {id, ends_at, note} | null`.
- While restricted, trading writes return `403 ACCOUNT_RESTRICTED`; whoever tries to trade with that user gets `409 COUNTERPARTY_RESTRICTED` without the reason.

## Operations (0.7)

- Every response carries `X-Request-Id` (exposed via CORS); a well-formed incoming one (8–64 `[A-Za-z0-9._-]`) is kept.
- `GET /api/v1/health/ready` checks the database and that all expected migrations are applied: `{status:"ready", schema:"006_sanctions", steamVerification:false}` or `503 NOT_READY`.
- `GET /metrics` (outside `/api/v1`): Prometheus text, `Authorization: Bearer <METRICS_TOKEN>`. 404 without a 24+ character token, 401 with a wrong one. Details and alerts in `docs/runbook.md`.

## Steam trading setup (0.8, ADR-001 decisions of 2026-12-19)

- `GET /me/trading-setup`: `{tradeUrl:{configured, partnerAccountId, maskedUrl (token ••••xx), boundToVerifiedSteam, updatedAt}, inventory:{visibility:"UNKNOWN"|"PUBLIC"|"NOT_PUBLIC", checkedAt}, verifiedSteamIdentity}`. The token is never returned.
- `PUT /me/trading-setup/trade-url` `{url}`: exact `https://steamcommunity.com/tradeoffer/new/?partner=…&token=…`. Errors: `INVALID_TRADE_URL` 422, `TRADE_URL_ACCOUNT_MISMATCH` 422 (verified accounts: the partner must match the SteamID), `TRADE_URL_IN_USE` 409. Errors never echo the URL.
- `DELETE /me/trading-setup/trade-url`.
- `GET /trades/:id/handoff`: `{role:"SENDER"|"RECIPIENT"|null, available, url?, recipientSteamId64?, reason?}`. `url` only for the sender of an agreed trade whose recipient has a link bound to a verified SteamID. Reasons: `NOT_AGREED`, `OTHER_SENDS`, `RECIPIENT_NOT_VERIFIED`, `RECIPIENT_NOT_CONFIGURED`, `RECIPIENT_LINK_INVALID`.
- Without a Trade URL: listings, requests, offers, counters and acceptances return `403 TRADE_URL_REQUIRED`; with a counterparty that has none, `409 COUNTERPARTY_NOT_READY`. `GET /me` includes `trade_setup:{configured, bound_to_verified_steam}`.

## Steam sign-in (0.9, `AUTH_MODE=steam`)

- `GET /api/v1/auth/capabilities` → `{mode:"steam", demoSignIn:false, steamSignIn:{available:true, startPath:"/api/v1/auth/steam/start"}}`.
- `GET /api/v1/auth/steam/start`: top-level navigation. 303 to Steam + binding cookie.
- `GET /api/v1/auth/steam/callback`: only Steam sends the browser here. 303 to `WEB_ORIGIN/` with the session cookie, or to `WEB_ORIGIN/?login=failed&reason=CODE` (`STEAM_CHALLENGE_INVALID`, `STEAM_ASSERTION_INVALID`, `STEAM_ASSERTION_REPLAY`, `STEAM_VERIFICATION_UNAVAILABLE`, `STEAM_ACCOUNT_CONFLICT`, `RATE_LIMITED`, `STEAM_LOGIN_FAILED`).
- Then `GET /api/v1/auth/session` returns `{actor, csrfToken, expiresAt, mode:"steam"}` as in the demo. `POST /auth/demo` → `403 DEMO_DISABLED`. In demo mode the Steam routes still answer 503.

## Steam inventory sync (0.16, ADR-001 option A / ADR-007)

| Method | Path | Notes |
|---|---|---|
| GET | `/me/inventory/sync` | `{available, reason, message, inventoryVisibility, lastAttemptAt, lastResult, lastSuccessAt, itemCount, nextSyncAt, fresh, inProgress}` |
| POST | `/me/inventory/sync` | 200 `{result: OK\|PRIVATE\|RATE_LIMITED\|UNAVAILABLE, itemCount, removedCount, notTradableCount, notVisibleCount?}`. On OK, notVisibleCount is the reported total minus returned visible assets (zero for a full count). 409 `STEAM_ACCOUNT_REQUIRED` / `TRADE_URL_REQUIRED` / `SYNC_SUPERSEDED` (expired or replaced attempt); 429 `SYNC_COOLDOWN` (60 s, 300 s after a Steam 429). |

Synced items in `GET /me/inventory`: `source: "steam"`, `steam_asset_id`, `icon_path` (Steam CDN path), `float: number|null`, `price_known` / `price_minor` from the exact-identity pricing view (unknown = false/0, display as "no price"). Items no longer observed as publicly visible and tradable are hidden (`removed_at`), keep their trade history, and lose any active listing.

A validated public-visibility observation (including the narrowly scoped single terminal page count discrepancy described in ADR-007) must be successful and no older than 24 hours, with a matching verified Steam identity and bound Trade URL. Otherwise cached owner items have `sync_required: true`, effective `tradable: false`, and are excluded from new listings, matching, and agreements. The active attempt lease is 120 seconds. Failed syncs preserve cached inventory but disable eligibility until a successful sync. This is not Steam offer verification. Matches can return `valuationUnavailable` for unpriced offered bundles; trade summary totals (`offered_minor`, `requested_minor`) are nullable if that side includes an unpriced snapshot.

## Reference prices (0.12)

Market, owner inventory, trader inventory and request-matching objects include `price_source` and `price_observed_at` (nullable). `sampled_at` still means inventory observation, not price observation. Price estimates are EUR cents; no client-supplied valuation. The backend computes `price_known` using exact market hash name and variant against fresh quotes. Internally 0 is an unknown sentinel; clients must not display it as a quote. Profile listed estimate and trade totals are null if any required price is unavailable. Revision detail includes `snapshot_price_source` and `snapshot_price_observed_at`; old revisions have nullable provenance and retain their original price. No public refresh command exists; the operator starts the dedicated worker.

## Individual item metadata (0.13)

Inventory, market, trader inventory and matches may include nullable `float`, `paint_seed`, `paint_index`, `phase`, `inspect_link`, individual `float_source` / `seed_source` / `finish_source` and corresponding `*_observed_at`. Only exact-asset observations are attached. A missing value is not a zero or guessed phase. `GET /me/inventory/sync` adds `detailsProviderAvailable`. Ordinary POST sync never contacts a third-party inspection source.

`POST /me/inventory/sync-details` is an explicit authenticated action, protected by the same CSRF, account/setup, inventory and rate-limit checks. Returns the normal inventory outcome plus `inspectionResult: OK | COOLDOWN | RATE_LIMITED | UNAVAILABLE`. 409 `INSPECTION_UNAVAILABLE` when disabled. Lookup coverage may be partial; the Steam inventory remains the source of ownership and availability. No new Steam credentials, no offer submission or verification.

Trade history supplies immutable `snapshot_wear`, `snapshot_float`, `snapshot_phase`, `snapshot_paint_seed`, `snapshot_paint_index` and snapshot field sources. Old revisions are nullable instead of reconstructed from live metadata.

## Local closure without Steam evidence (0.14)

All paths are participant-only POSTs, under existing session/CSRF controls, optimistic version and transactional write gate:
- `/trades/:id/closure/request`: `{expectedVersion, confirmedNoOpenOffer:true}`
- `/trades/:id/closure/withdraw`: `{expectedVersion}`, requester only
- `/trades/:id/closure/confirm`: `{expectedVersion, confirmedNoOpenOffer:true}`, other participant immediately or requester after persisted 48-hour deadline

Eligible states are AGREED or PENDING_ON_STEAM without verified evidence. Request keeps existing trade status and reservations; detail adds nullable `closureRequest:{requestedBy,requestedAt,canFinishAt}` and `closureCanFinishNow` (server-derived for actor). List shows requester/time and Action needed / Waiting tabs. Version advances on every mutation. Handoff unavailable during a request or after an offer reference is reported. Confirmation closes as CLOSED_UNVERIFIED, retaining reported offer ID/provenance and history, but no verified outcome. Events and notifications distinguish requests, withdrawal, bilateral or after-wait closure. 409 for stale version, invalid state, early requester confirmation, or pending closure blocks; 404 for outsiders; 422 for missing/false attestation. Not a Steam cancel endpoint.

Real inventories are marked stale after a close and older in-flight syncs fenced (`REFRESH_REQUIRED` in sync status; existing 429 result retains its cooldown). Real agreed items and listings are unavailable until a new full inventory read; no auto-relisting. Demo assets are fictional and can be reused. No reputation effect.

## Accessories and price diagnostics (0.20)

Inventory, trader inventory and listings include `stickers: string[] | null`.
The original repeat count and order of labels are preserved. Null means no
usable data. Slot, wear, price and the absence of a craft cannot be inferred.
After a successful sync, current sticker data replaces previous labels.
Revisions retain their own `snapshot_stickers`. Accept returns 409
`STICKERS_CHANGED` if refreshed data differs, before reserving any items.

`GET /me/inventory/sync` also returns `pricing`, null before the first worker
claim, otherwise `{provider,result,lastSuccessAt,refreshing,fresh,quoteCount,failureStage,httpStatus,keyMissing,retryAt}`.
The CSFloat worker reports the failed dependency (`ecb` or `csfloat`) and HTTP status when available. `keyMissing` distinguishes anonymous and authenticated denials only. No raw error, credential, or provider body is returned. The shared feed also supports legacy Skinport mode. Individual estimates require exact identity, stock
and a fresh source timestamp. The status route never initiates a catalog fetch.

When present, the optional attachments object contains arrays of stickers and charms, each with a display name and a nullable Steam CDN icon. A verified keychain image without a usable label has the display name “Applied charm”. Treat that label as unknown identity. Changing such an image invalidates acceptance. Never infer the exact position on the weapon from the order of thumbnails.

## Broken agreements, terms and sign-in (S26-K, ADR-019)

- `GET /admin/agreement-cases`, `GET /admin/agreement-cases/:id` and `POST /admin/agreement-cases/:id/resolve` `{decision:"CONFIRMED"|"DISMISSED", note}`: moderators outside the trade. Confirming before the trader explains or 24 hours pass is refused. `GET /admin/queue` adds `agreementCases` (how many are open) and `reserve` (true for a reserve moderator, who gets only the cases every moderator is part of; the rest of the moderation endpoints answer them `403 MODERATOR_REQUIRED`).
- `GET /me/agreement-cases`, `POST /me/agreement-cases/:id/statement` `{note}`: the trader's side.
- `GET /me` adds `terms:{version, accepted}`. `POST /me/terms` `{version, adult:true, terms:true}` accepts them. Until then, in Steam mode, writes answer `403 TERMS_REQUIRED` except the ones needed to refuse, appeal or leave.
- `GET /auth/steam/start?remember=1`: a 30-day session. Without it, a browser session of 7 days at most.
- `GET /extension/watch?look=1`: the trades to look at on Steam. Only after the person presses the button; without `look`, no items.

## Account (S23-E)

- `GET /me/export`: the user's own data as JSON (never the Trade URL token). `report` rate bucket.
- `DELETE /me` with `{"confirm":"DELETE"}`: Steam mode only. 409 `OPEN_AGREEMENTS`, `ACCOUNT_RESTRICTED` or `STAFF_ACCOUNT` when it cannot be deleted yet. Open offers expire and the other trader is notified; trade history stays, pointing to an anonymous row.
- `/docs` (Swagger) exists only in the local demo.

- `GET /me/push` (public key), `POST /me/push` and `DELETE /me/push` `{endpoint}`: browser notifications (ADR-018).
- `PATCH /me/directory` accepts `visible` and/or `steamProfile`: hides the Steam profile link and the search by SteamID (S25-C).
- `GET /public/skins` and `/public/skins/:slug`: every skin on offer and the page of one, without traders (S26-S). An unknown skin is 404; one that nobody offers is not.
- `GET` and `PUT /me/auto-list` `{on, minMinor}`: list new skins by themselves (S25-C).
- `GET /me/favourites`; `PUT`, `DELETE /me/favourites/:listingId`: saved listings, up to 200, private (S26-Q).
- `GET` and `PUT /me/skin-alerts` `{on}`: notices about new matches and saved skins (S26-Q). They run every two minutes, not in the demo.
- `POST /public/visit` `{source}`, `POST /public/client-error`, `GET /public/status`: no sign-in, no figures. `GET /admin/launch`: moderators (S26-B).
