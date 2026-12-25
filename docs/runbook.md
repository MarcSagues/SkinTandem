# SkinTandem runbook (MVP 0.9)

Local demo and private-beta operations. No live Steam integration exists; nothing here involves Steam accounts, items or money.

## Configuration

| Variable | Purpose |
|---|---|
| `DEMO_MODE=1` | Required. The API refuses to start otherwise (ADR-001 gate). |
| `DATABASE_URL` | Standalone PostgreSQL. Without it, embedded PGlite in `.local-db` (single process, not for beta). |
| `LOG_FORMAT` | `json` (default): one JSON line per request on stdout. `off`: access logs disabled. |
| `TRADE_LINK_KEY` | 32 bytes in base64 (`openssl rand -base64 32`). Encrypts Trade URL tokens. Required outside the demo; losing it invalidates the saved Trade URLs (users must paste them again). |
| `METRICS_TOKEN` | 24+ random characters. Enables `GET /metrics` with `Authorization: Bearer <token>`. Missing or shorter: `/metrics` answers 404. |

Generate a token with `openssl rand -hex 32`. Keep it only in the scraper's secret store.

## Health

- `GET /api/v1/health/live`: the process answers. Use for restarts.
- `GET /api/v1/health/ready`: the database answers **and** every migration this build expects is applied (`schema` = latest). Otherwise `503 NOT_READY`. Use for load-balancer routing and deploy gates.

## Logs

One JSON object per line: `ts`, `level`, `msg` (`request`, `unhandled_exception`, `db_idle_client_error`), `requestId`, `method`, `route` (template such as `/api/v1/trades/:id`; unknown paths are `unmatched`), `status`, `ms`.

The logs never contain cookies, CSRF tokens, request bodies, query strings, IP addresses, user IDs, trade IDs or error messages/stacks (only the error class name). Tests enforce this (`apps/api/test/observability.test.ts`). Each response carries `X-Request-Id`: ask users for it and search the logs by `requestId`. A well-formed incoming `X-Request-Id` from a trusted proxy is kept.

## Metrics

Process counters (reset on restart; use `rate()`/`increase()`):

- `skintandem_http_requests_total{method,route,status}`, `skintandem_http_request_duration_seconds{method,route}`
- `skintandem_rate_limited_total{bucket}`, `skintandem_unhandled_errors_total`, `skintandem_db_idle_client_errors_total`

Aggregated gauges, computed from the database on each scrape (counts only, no identities):

- `skintandem_trades{status,steam_verification}`: `REPORTED` means a user typed an offer ID, never evidence.
- `skintandem_active_listings`, `skintandem_active_sessions`
- `skintandem_moderation_open{kind}`, `skintandem_moderation_oldest_open_seconds{kind}` (reports, disputes, appeals, agreements: broken agreements waiting for a decision)
- `skintandem_active_sanctions{kind}`

Scrape every 30–60 s. With several API instances, counters are per instance (sum them) and the database gauges repeat (use `max`). Alert rules: `infra/monitoring/alerts.yml`.

## Alerts and first response

### API down or not ready
Check `/health/live`, then `/health/ready`. `NOT_READY` after a deploy means migrations did not apply: check startup output, never edit `schema_migrations` by hand. Database unreachable: see below.

### Errors 5xx
Find `unhandled_exception` entries and their `requestId`. Reproduce locally with the same route. Error messages are not logged on purpose: debug with the database or a local repro, not by adding message logging.

### Latency
Group the p95 by `route`. Market and matching queries grow with listings. `/metrics` scrapes also query the database: lengthen the interval if they show up.

### Database connections
`skintandem_db_idle_client_errors_total` rising: PostgreSQL is closing pooled connections (restart, failover, `idle_session_timeout`, a proxy). The API reconnects by itself (0.4.2). If it is sustained, check the server logs and proxy timeouts.

### Rate-limit spikes
Look at which `bucket`. `ip`/`login`: scraping or credential stuffing; block upstream. `message`/`report`/`sync`: possible spam account; review in Moderation. Limits are per process (ADR in `docs/api.md`).

### Moderation backlog
Open the Moderation tab. Appeals need a moderator other than the one who issued the sanction (ADR-006); check that a second moderator is on call.

### Mismatched trades
`MISMATCH` requires verified Steam evidence, so it cannot happen while Steam is disabled. If it appears, treat it as a data-integrity incident.

## Alerts that reach someone (S26-B)

`monitor.ts` and `.github/workflows/uptime.yml`: see [launch/INCIDENT_RESPONSE.md](launch/INCIDENT_RESPONSE.md). Launch figures: Moderation › Launch, `GET /admin/launch`. Still missing: distributed tracing and log shipping.

## Local Steam test

Real Steam sign-in works with your own Docker Desktop on `https://skintandem.lvh.me` (`lvh.me` is public DNS that always answers 127.0.0.1): Steam only redirects your browser back, and the API calls Steam outbound to verify. No public domain needed. **Do not use `localhost`**: Steam's firewall (Akamai) answers "Access Denied" to OpenID requests whose `return_to`/`realm` contain `localhost` or `localtest.me` (checked 2026-12-19). `CADDY_LOCAL_CERTS=local_certs` makes Caddy sign the certificate with its local CA. In PowerShell, from the project folder:

```powershell
.\scripts\setup-production.ps1                     # DOMAIN=skintandem.lvh.me + local CA + random secrets (once)
docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production up -d --build
# Trust Caddy's local certificate for your Windows user (no admin; confirm the dialog), then restart the browser:
docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production cp caddy:/data/caddy/pki/authorities/local/root.crt .\caddy-local-root.crt
Import-Certificate -FilePath .\caddy-local-root.crt -CertStoreLocation Cert:\CurrentUser\Root
```

Open `https://skintandem.lvh.me` → "Sign in with Steam" → approve on Steam with your test account → back on `https://skintandem.lvh.me` signed in as `Steam user NNNN`. If the name does not resolve, your router blocks DNS answers with private IPs (DNS rebinding protection): add `127.0.0.1 skintandem.lvh.me` to `C:\Windows\System32\drivers\etc\hosts`. Ports 80 and 443 must be free (IIS, Skype or another proxy can hold them). Without trusting the certificate it also works after accepting the browser warning. Remove it later with `Get-ChildItem Cert:\CurrentUser\Root | Where-Object Subject -like '*Caddy Local Authority*' | Remove-Item`. Stop everything with `... down` (add `-v` to wipe the local database).

## Steam mode deployment

**Fast path (Docker, one server):**
1. DNS: an `A` (and `AAAA` if you have IPv6) record for your domain pointing to the server. Ports 80 and 443 open.
2. `sh scripts/setup-production.sh your.domain.com` → creates `infra/deploy/.env.production` (permissions 600) with `DOMAIN` and random secrets. Run it once and back the file up: `TRADE_LINK_KEY` decrypts the saved Trade URLs.
3. `docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production up -d --build`
4. Caddy obtains the certificate by itself. `https://your.domain.com/api/v1/health/ready` → `ready`.

The compose derives every URL from `DOMAIN` (web, realm, callback and the API URL baked into the web), sets `AUTH_MODE=steam`, `TRUST_PROXY=1` and the internal database. Only Caddy is published; `/metrics` and `/docs` are not reachable from the domain (scrape `http://api:4000/metrics` from inside with `METRICS_TOKEN`). Rehearsed natively in 0.9.1: Caddy with HTTPS → web build → API in steam mode from env → redirect to Steam with the right realm/return_to and binding cookie.

**Manual reference (without the compose):**

Real Steam sign-in (ADR-001 approved). The API refuses to start if any of these is missing or not HTTPS.

| Variable | Example |
|---|---|
| `AUTH_MODE` | `steam` |
| `DATABASE_URL` | Standalone PostgreSQL 16 (no fictional data; the API refuses a database that contains the demo accounts). |
| `TRADE_LINK_KEY` | `openssl rand -base64 32` |
| `WEB_ORIGIN` | `https://skintandem.example` (exact origin, no path) |
| `STEAM_REALM` | `https://skintandem.example` |
| `STEAM_CALLBACK_URL` | `https://skintandem.example/api/v1/auth/steam/callback` |
| `TRUST_PROXY` | `loopback` or `1`, so rate limits see the real client. Only the real proxy, never `true`. |
| `NEXT_PUBLIC_API_BASE_URL` (web build) | `https://skintandem.example/api/v1` |

**Recommended topology:** one domain behind a reverse proxy with TLS: `/` → Next, `/api/` → API. Web and API share an origin, so the `SameSite=Strict` session cookie and CORS need nothing extra. If you split them, they must be the same site (for example `app.` and `api.` of the same domain) and `WEB_ORIGIN` must be the web's exact origin.

**Moderators** are granted by hand, once the person has signed in at least once:
```sql
INSERT INTO staff_roles(user_id, role) SELECT id, 'moderator' FROM users WHERE steam_id = '7656119XXXXXXXXXX';
-- Reserve: reviews only the cases that involve every moderator (S26-K).
UPDATE staff_roles SET role = 'reserve' WHERE user_id = (SELECT id FROM users WHERE steam_id = '7656119XXXXXXXXXX');
-- To take it back:
DELETE FROM staff_roles WHERE user_id = (SELECT id FROM users WHERE steam_id = '7656119XXXXXXXXXX');
```
One moderator is enough since S26-K.

**First live sign-in (checklist):**
1. Deploy with the variables above; `GET /api/v1/health/ready` → `ready`.
2. `GET /api/v1/auth/capabilities` → `steamSignIn.available: true`.
3. Open the web, "Sign in with Steam", approve on steamcommunity.com with **your own test account**.
4. You should land back on the web signed in as `Steam user NNNN`. Check in the database that `users.steam_id` matches your SteamID64 and `identity_verified = true`.
5. Paste your Trade URL in the profile: it should say "Linked to your verified Steam account".
6. Failures come back as `?login=failed&reason=…`; the logs show only the route and status. `STEAM_VERIFICATION_UNAVAILABLE` means the API cannot reach steamcommunity.com (outbound firewall, DNS or TLS).

Outbound network: the API only needs HTTPS to `steamcommunity.com` (port 443) for verification.


## Pricing worker (0.12)

Read [ADR-008](adr/008-skinport-pricing.md) and complete live source terms/response approval first. Default deployment runs with pricing disabled. Do not fetch in local demo, API requests, Steam syncs or browsers.

The worker uses the same standalone PostgreSQL database as the API. Add `PRICE_SOURCE=skinport` to the private deployment environment only after review. Start the optional profile:

```bash
docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production --profile pricing up -d --build
```

Or use a separately configured shell with the same DB URL and `PRICE_SOURCE=skinport pnpm pricing:worker`; for one claim use `pnpm pricing:worker --once`. No secrets in command history. Worker configuration is not read from the sample env file automatically. If disabled/missing DB URL, startup fails before fetching. Never supply Steam or Skinport account API keys.

Check the worker's structured logs for `OK`, `COOLDOWN`, `RATE_LIMITED`, `UNAVAILABLE` or `SUPERSEDED`. In a DB console, inspect the non-personal shared state with:

```sql
SELECT provider,last_attempt_at,last_success_at,last_result,quote_count,next_attempt_at
FROM pricing_refresh;
```

Wait for a complete successful refresh, then manually resync a controlled Steam account (legacy assets lack the exact hash). Verify source label and date, quote availability, wear/StatTrak separation, and unpriced Dopplers. Do not test by initiating a real trade unless separately approved. After a successful refresh a current price can still be unavailable if it has no quote or ambiguous variant. The refresh interval is ten minutes, not an SLA.

To stop external requests, stop the optional pricing service, remove its opt-in variable/profile for future deployments; the API keeps operating. Previously cached price observations independently expire after 24 hours. No trade reservation, inventory ownership, or old revisions are touched by pricing refreshes.


## Individual item details (0.13)

Standard Steam inventory sync automatically uses valid per-asset properties in that same response when available. Verify against the inspect screen on your own test items (at least two of the same skin, different floats/patterns); missing or changed shape is safe but needs troubleshooting. Do not query undocumented additional endpoints.

Optional phase lookup is **disabled by default**. Before enabling, review [ADR-009](adr/009-item-details.md), provider commercial terms, cost, privacy/data-sharing and real response in an authorized test. If approved, set `INSPECTION_SOURCE=cs2-space` and `CS2_SPACE_API_KEY` privately in the deployment environment, recreate the API service. Never put the provider key in the browser or ask a player for a Steam API key. Keep outbound HTTPS restricted to the configured documented provider host. Inventory exposes a second explicit sync button only when configured and informs the player that their public SteamID will be sent; no silent or scheduled provider lookup. Leave default off if no approved provider credentials.

The DB gate is global (one claim/minute, 30-second lease, rate-limit backoff). The one bounded page of at most 1,000 items is enrichment only; compare actual metadata with the existing Steam response and the real inspect display. Provider timestamps, phase labels and known paint indexes must agree with exact asset identity. Unknown or partially covered metadata stays unknown. Disable by removing both environment variables and recreating the API; no new requests occur. Prior sourced immutable metadata on the same asset may persist, as do trade snapshots.

## Unverified closure (0.14)

On a stuck agreement/offer, participants must check Steam themselves and ensure no offer remains open. Request closure from the room and have the other trader confirm. If unanswered, the requester can confirm again after 48 hours. This is local only, does not cancel external offers, and is not proof of any outcome. Do not manually edit trade rows to simulate Steam verification. After closure, participants with real inventories manually sync; affected listings close and are not auto-relisted. Any interrupted in-flight sync returns `SYNC_SUPERSEDED` and must be retried subject to cooldown. See ADR-010.
