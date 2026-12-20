# ADR-004 — Steam identity onboarding foundation (2026-12-19)

**Status:** Live sign-in implemented behind `AUTH_MODE=steam` after ADR-001 approval (2026-12-19). Awaiting the first controlled sign-in on a real HTTPS domain.

## Design

Valve documents Steam web login with OpenID 2.0. It proves an account identity, not inventory or trade-history access. Configured realm and callback are canonical HTTPS, independent of Host/forwarded headers. The adapter restricts the expected provider endpoint to `https://steamcommunity.com/openid/login` and checks callback/return_to, exactly one instance of each parameter, claimed/identity agreement, canonical individual SteamID64 (string), expected signed fields, nonce timestamps and signature encoding. These are **preflight only**; they do not prove signature authenticity or discovery.

The internal onboarding service generates independent 256-bit state and browser binding; only SHA-256 digests are retained. The challenge is registered to the realm/callback and mode, expires after ten minutes, and must match both tokens. A transaction consumes it, inserts a unique hashed nonce and resolves a verified identity only with an authorized verifier. Demo and test modes cannot provision verified accounts; existing conflicting/unverified identities require manual review; fixture databases cannot operate in approved mode. App session modes are isolated. Public endpoints expose capability status but return an error for Steam start/callback. No credentials, real accounts, live requests or secret material collected.

## Provider choice

Evaluated npm `openid@2.0.19` locally and removed it: its generic discovery/redirect/network behavior does not expose a sufficiently constrained per-request egress and timeout policy for this integration. Do not silently relax host constraints and do not implement bespoke signature crypto. A server-injected verifier contract defaults to unavailable; no real verifier emits VERIFIED today. Preflight test fixtures and dependency-delegation tests are not proof of actual Valve compatibility.

## Release gate

- Marc's approval of ADR-001, documented use and controlled accounts. Check actual provider endpoint/callback fields against approved Steam flow; never learn trust from a callback itself.
- Select/review maintained protocol verifier with authorized discovery, actual signature validation, restricted DNS/IP/host/HTTPS redirect policy, bounded responses, timeouts and rate limits. Reject untrusted alternate endpoints and fail closed.
- Explicit HTTPS callback deployment configuration, separate short-lived HttpOnly Secure SameSite=Lax browser-binding cookie, exact callback reconstruction, safe error/redirect handling, strict origin on start, session rotation and CSRF. Do not log state, raw assertions, nonce, binding or tokens, including in gateway logs. Test cancellation, concurrent tabs, retries and recovery.
- Add retention/cleanup for expired challenges and accepted nonce hashes (respect replay window and referential integrity), quotas and abuse monitoring. Test separate PostgreSQL concurrency and deployment.
- No inventory read, trade offer access, automatic action or reputation inference follows from OpenID.

Sources: [Steamworks authentication documentation](https://partner.steamgames.com/doc/features/auth), [OpenID Authentication 2.0 specification](https://openid.net/specs/openid-authentication-2_0.html).

## Update 0.9 (2026-12-19)

- **Verifier:** `SteamDirectVerifier` uses OpenID 2.0 direct verification (spec §11.4.2): the exact received `openid.*` fields are POSTed back to the fixed endpoint `https://steamcommunity.com/openid/login` with `openid.mode=check_authentication`. Steam checks its own signature, so SkinTandem implements no signature crypto. No discovery from the claimed ID, no redirects followed, own 5-second timeout, 4 KB response cap, strict key-value parsing; only `ns` = OpenID 2.0 and `is_valid:true` verifies. Any other outcome is `UNAVAILABLE` or `REJECTED`.
- **Bug fixed:** the preflight rejected `signed` inside `openid.signed`, but real Steam responses sign exactly `signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle`. Every real sign-in would have failed. Regression test added with the real format.
- **Routes:** `GET /api/v1/auth/steam/start` (303 to Steam + binding cookie `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth/steam; 10 min`) and `GET /api/v1/auth/steam/callback` (URL rebuilt from the registered callback plus the raw query, never from `Host`; on success a `Secure; SameSite=Strict` session and 303 to `WEB_ORIGIN`; on failure 303 with `?login=failed&reason=<allowlisted code>`). Both are limited by the `login` bucket.
- **Retention:** nonce hashes and spent/expired challenges are deleted after one day (the replay window is 5 minutes).
- **New accounts:** display name `Steam user NNNN` (last four digits of the SteamID) until a profile sync exists.
