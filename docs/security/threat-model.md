# SkinTandem MVP threat model — initial engineering checklist

**Date:** 2026-12-19. **Scope:** negotiation API, PostgreSQL, manual Steam handoff and local fixtures. Proposed controls are mandatory for beta; this document is not a claim that they are all implemented or tested. Track each item with implementation/review evidence before deployment.

## Trust boundaries

```text
[Browser / iOS client: untrusted]
    HTTPS, validated DTO, auth, CSRF/origin protection and rate limit
[SkinTandem API: sole writer of the trade state machine]
    transactional access, least-privilege credentials
[PostgreSQL: users, owned assets, immutable revisions, reservations, audit, notifications]

[Authorized Steam observation service: disabled in MVP]
    future internal provider only, authenticated capability and exact correlation
[SkinTandem API]

[Users] -- manual official link + checklist --> [Steam official website/app]
[SkinTandem API never creates or accepts Steam offers; no item/money custody]
```

All client fields (including owner, proposer, counterparty, role, state, Steam evidence, price, item identity and timestamps) require server derivation or validation. The local demo account chooser issues an opaque application session, but is **not verified Steam authentication** and must fail closed in production. Raw actor headers cannot impersonate another user. No mock routes or fixture identity may be enabled in publicly reachable production.

## Priority risks and controls

| Threat | Required controls | Acceptance evidence for beta |
|---|---|---|
| **P0: IDOR / impersonation** | Authorize every negotiation, revision, message, offer report, notification, inventory, listing, profile-private field and mutation by authenticated user + owner/participant. Do not trust a submitted user ID as actor. SteamID verified from callback; internal ID only for storage/API. Do not leak trade URL token or exact private item IDs to non-participants. Return a consistent 404/403 and no details to unauthorized callers. | Alice/Bob/outsider negative tests for read, write, revision, accept, decline, history and notifications. Attempt direct object IDs, guessed IDs and list endpoint bypass. |
| **P0: concurrent agreements / stale revision** | Enforce row-level lock or optimistic compare-and-update, expected version and exact revision; unique active reservation per asset across all trades; acceptance and reservation in one transaction. Revalidate owner/tradability/freshness before accepting. A revision resets other party's acceptance. Only recipient of a revision can accept. No direct mutation after agreement; reopen explicitly with new revision. Store item snapshots, not mutable current prices. | Race two accepts/counters and same-asset agreements, assert one winner, atomic rollback, no partial reservation or duplicate state/event. Verify old versions are rejected and locks released on valid terminal statuses. |
| **P0: fabricated Steam rejection/reversal** | Observe through a separately approved server-only source. Require provider authorization/provenance, correlated offer/trade ID, participants, direction, exact agreed item identities and amounts. Preserve Steam IDs as strings. Separate user reports, unavailable, simulated and authorized evidence; no client-supplied state/source override. Unknown/timeouts/mismatch do not become decline/completion. Verified facts and attribution are distinct; reversal alone never blames. | Negative tests for forged evidence field, wrong offer ID, recipient, assets, amount, unauthorized source, timeout, report-only and synthetic adapter. Test duplicated and out-of-order observations. |
| **P0: phishing / unsafe links / SSRF** | Handoff is a validated, locally constructed HTTPS link to the exact Steam host/path and expected account. Reject alternate hosts, userinfo, encoded paths, query extensions, port spoof, fragments and hidden whitespace. Do not fetch it server-side. Link only after agreement for designated recipient, display canonical verified SteamID/checklist; external navigation with no referrer and opener isolation (e.g. `rel="noopener noreferrer"`). No clickable arbitrary chat links or active HTML. Never ask for API keys/passwords or Steam Guard codes. | Test malicious links and mismatched partner. Manual two-account validation after gate approval. Verify sensitive URL never occurs in public profile, logs or outgoing referrer. |
| **P0: account takeover / CSRF / session fixation** | Future Steam OpenID flow must verify signature with configured OP, exact callback/realm, replay-resistant response nonce and one-time login state bound to initiating browser/session; never trust raw claimed ID. Use HTTPS-only Secure, HttpOnly, SameSite cookies, short-lived/rotated sessions, anti-CSRF and strict Origin checking for mutations. Re-authenticate sensitive changes; explicit logout/revoke and safe account linking/recovery. Avoid wildcard CORS and user-controlled redirects. | Signed callback validation, wrong endpoint/return URL, nonce replay, cross-site POST, session fixation, expired/logout/revoke, and inaccessible production demo auth tests. |
| **P0: secrets / logs / private information** | Minimal storage. Steam trade-links are secret-bearing preferences; encrypt token at rest with managed service key, reveal only to agreed sender under authorization; exclude from audit, metrics, errors and logs. No item or money custody, personal Steam API keys, cookies or passwords. Restrict service credentials to server, rotate and redact them, audit access. Keep sandbox/live data separate. | Scan source/build/logs for keys or tokens; least-privilege DB/service tests; exercise rotation and backup policy; test that public APIs don't reveal tokens and user private data. |
| **P1: XSS / SQL injection / malicious chat** | Parameterized SQL, closed DTO schemas, size limits and format validation for IDs, quantity, decimal money and enum fields. Escape output, text-only chat and reject HTML; strict CSP; no trusted external scripts in negotiation. Keep user-supplied price estimates separate from server quotes with source/date/currency. | HTML/script injection, malicious SQL fragments, huge/negative/overflow numbers, unexpected JSON fields, overlong chat and search tests. |
| **P1: notification duplication / audit tampering** | Transactional state + append-only events + idempotent notification key per recipient and event, background outbox if external delivery. Keep immutable historical revision snapshot and actor/source/observedAt; avoid personal tokens or raw payloads in event logs. Restrict audit access and define retention/redaction/erasure procedure. Reconciliation must add traceable events; no silent updates. | Repeat command/observation and out-of-order statuses; assert single notification and traceable transition. Verify admins cannot silently change evidence and logs redact secrets. |
| **P1: private inventory / stale asset** | Source and timestamp on snapshots, privacy state, completeness, availability and locks. No inference from partial/failed fetch. Block agreement if ownership/tradability is stale or no longer verified. Reconcile off-platform changes. | Simulated locked, hidden, private, missing and stale inventory; no transfer claim from owner change. Agreement block with clear explanation. |
| **P1: scraping / spam / denial of service** | Rate limits per authenticated user, session and IP; pagination/cursor and query bounds, command idempotency, chat and request volume limits; no unbounded combination enumeration for matching. Use job leases/backoff/timeouts and alert on integration degradation. | Rate limit and oversized requests, **0.7:** metrics per bucket (`skintandem_rate_limited_total`) and alerts in `infra/monitoring/alerts.yml`; resource exhaustion/small load tests; retry/backoff under provider unavailable. **0.4.2:** per-address (pre-auth), login, per-actor read/write, offer-creation and chat windows with 429 + Retry-After; 32 KB JSON cap (413); tests in `apps/api/test/rate-limit.test.ts`. Pending: shared store for multiple instances, pagination bounds, provider backoff. |
| **P1: reputation abuse / impersonation** | Identity verified separately from trust. Public metrics only from confirmed and attributable platform observations over explicit time windows; distinguish initiator from beneficiary and affected trades. No user-report driven warning or misleading "0" when not verifiable. Pro verification and promotions are future scopes. Moderation disputes and rectification before beta. **0.5 (ADR-005):** reports, disputes, moderator queue with conflict-of-interest rules and append-only audit; nothing there changes trade state or metrics. **0.6 (ADR-006):** moderator-chosen sanctions (warning, listing removal, 1–90-day restriction), appeals decided by a second moderator, private records. Pending: penalty policy, read-access audit, retention, sanctions across linked accounts. | Reversal with unknown initiator, multi-trade event and account-compromise report; assert no false attribution. Verify professional account spoof does not earn badge. |

## Data privacy and release gates

- Keep user identity (SteamID + profile needed for service) separate from optional private trade preference. Do not expose source grants, secret token or raw Steam payloads to clients. Design data export, correction, erasure and a retention schedule with legal review before public launch. Minimize PII in application and audit logs, use least-privilege support access and record redacted actions.
- Test production configuration explicitly: require real authentication and HTTPS, reject demo mode, disable unauthorized Steam integrations, no real payments, no unrestricted CORS or public debug endpoints. Use secrets manager and migration/backup restore rehearsal. Lock versions and scan dependencies.
- Conduct a security review with two real consenting test users in a controlled environment only after ADR-001 approval. Don't issue actual Steam offers from automated tests.
- A source being public, a trade URL being syntactically valid or a user being verified does not provide blanket permission to automate the Steam service. Steam integration approval is independent of ordinary application correctness.

## Identity foundation checkpoint (0.4)

- Implemented: canonical registered HTTPS realm/callback, exact endpoint preflight, bounded callback input, no duplicate parameters, SteamID64 and signed-field checks, freshness checks, separate cryptographic random state/browser binding stored only as digests, atomic one-use consumption and nonce uniqueness. No simulated enrollment can issue a real session.
- Still gated: provider cryptographic signature/discovery verification, restricted outbound transport, registered HTTPS route, Secure browser-binding cookie, rate limiting for the future Steam routes (local login already limited per address in 0.4.2), nonce/challenge retention, controlled-account integration tests and independent review. Authentication capability endpoint and disabled Steam routes are explicit fail-closed paths. See ADR-004.

## Observability and privacy (0.7)

- Access logs carry only the route template, method, status, duration and request ID. Tests check that cookies, CSRF tokens, bodies, query strings, IPs and user/trade IDs never appear. Unexpected errors log only the error class name.
- `/metrics` is off by default and needs a Bearer token of 24+ characters (constant-time comparison). It exposes only aggregated counts, never identities, items or amounts. Unknown paths share the `unmatched` label (no cardinality blow-up from scanners).
- Pending: log retention and shipping, protecting `/metrics` at the network level as well, and an error-tracking service with redaction.

## Trade URL (0.8)

- Encrypted at rest with AES-256-GCM (`TRADE_LINK_KEY`, user ID as associated data: a ciphertext cannot be moved to another user). The demo key is fixed and public; demo tokens are fictional.
- Strict validation (exact host, path and parameters; no encodings, fragments or credentials); errors do not echo the URL. Never in logs (tests), profiles, chat or metrics.
- Revealed only to the sender of an agreed trade, and only if bound to the recipient's verified SteamID; re-validated before every reveal. Steam does not pre-fill items: the UI tells the sender to add exactly the agreed items.
- Pending: key rotation (`key_version` is already stored), unique per Steam account once real login exists (unique index on `bound_steam_id` is already in place).

## Steam sign-in (0.9)

- Direct verification with Steam (no signature crypto of our own), fixed endpoint, no redirects, timeout and size cap; any doubt → not verified.
- Login CSRF and stolen callbacks: the challenge is tied to a browser cookie (`SameSite=Lax`, Steam route only) and to the `state` signed by Steam in `return_to`; without the cookie the API does not even ask Steam. One-use nonce, 5-minute window.
- The callback URL is rebuilt from the registered one, never from `Host`/`X-Forwarded-*`. Errors travel back as allowlisted codes only.
- Steam mode refuses databases with demo accounts, plain HTTP, missing keys, and demo login.
- `TRUST_PROXY` set only for the real proxy (test: spoofed `X-Forwarded-For` does not reset limits without trust).
- Pending: first controlled live sign-in, account recovery/unlinking, and session invalidation if Steam reports a compromised account.

## Steam inventory sync (0.10)

- **Abuse of Steam's rate limit through SkinTandem:** sync only on request, verified Steam account with a bound Trade URL, atomic per-user cooldown in the database (concurrent requests: one reaches Steam, tested), longer back-off after 429, one Steam request at a time per process, plus the general `tradeCreate` rate bucket.
- **Egress / SSRF:** one fixed host; SteamID64 and cursor validated by regex before building the URL; no redirects; 10 s timeout; 8 MB and 5-page caps.
- **Untrusted Steam data:** every page validated as a whole; an asset without its description, another app/context, a non-canonical asset ID or a missing name rejects the sync. Icon paths restricted to `[A-Za-z0-9_-]` (also a DB CHECK) and rendered only as a Steam CDN image URL with `referrerPolicy=no-referrer`.
- **Integrity of trades:** gone items are never deleted (trade history and reservations reference them); they get `removed_at`, stop being tradable and lose their listing. A failed sync never changes the inventory.
- **Privacy:** only the user's own SteamID is queried, only for their own account; the inventory is only read when the user made it Public on Steam.

## Individual metadata (0.13)

Treat item metadata as untrusted optional observations, not proof of identity, trade status or ownership. Exact item IDs and source provenance, numeric bounds, exterior and known phase cross-checks, duplicate rejection and immutable revisions. Inspect links limited to the exact Steam CS2 preview scheme plus hex token; no automatic invocation. Separate optional provider flag, explicit user request, fixed HTTPS no redirects, operator-only key, bounded response and shared quota gate. Review commercial and privacy terms before activation. Never use provider metadata to determine trade completion/reversal.
