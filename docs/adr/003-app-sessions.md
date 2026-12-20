# ADR-003 — Application session boundary, local demo only

Status: accepted for MVP local development; actual Steam login remains blocked by ADR-001.

## Decision
Remove x-demo-user as an authentication source. Use random 256-bit opaque application session tokens issued server-side for allowlisted, unverified fixture users only. The session value is delivered as an HttpOnly, SameSite=Strict, host-only cookie scoped to /api/v1. A fixed eight-hour absolute lifetime is enforced by database lookup. Store only SHA-256 token and CSRF hashes. Logout revokes, switching accounts transactionally revokes the existing token and issues a new one. CSRF is domain-separated HMAC of the opaque secret and checked against the session; all protected requests require the matching CSRF header, so another tab cannot silently show a different account's data when the cookie changes. Mutations and login require an exact trusted local Origin; protected reads reject foreign supplied Origins. Cache private responses no-store. Never log cookie or CSRF values. The demo server binds 127.0.0.1, and startup outside DEMO_MODE=1 is refused.

## Remaining production gate
The demo chooser establishes only fictional identity. No credentials, real accounts, or actual Steam provider calls. Steam OpenID 2.0 is a documented identity integration; integrate a reviewed maintained verification implementation only after ADR-001 approval, bind callback/nonce/return URL and claimed identifier to verified provider response, and provision a user by unique SteamID64. Identity is not permission to read trade offers (IEconService documents separate user key requirements); never collect personal Steam API keys. Use HTTPS/Secure cookies in production, same-origin API deployment, rate limiting, session cleanup, revocation/pruning, audit, privacy review, and Live integration capability tests before enabling. Current local HTTP cookie deliberately lacks Secure because it is loopback-only.

Official references reviewed 2026-12-19:
- https://partner.steamgames.com/doc/features/auth#website
- https://partner.steamgames.com/doc/webapi/IEconService
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html (implementation review reference)
