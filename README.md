# SkinTandem — MVP 0.20

[Claude and Codex work board](docs/product/COORDINATION.md) · [Local staging](docs/staging.md) · [API](docs/api.md)

P2P CS2 skin-for-skin marketplace. Negotiate on SkinTandem, then complete the trade manually on Steam. No custody, legal tender, wallet, deposits, or automatic Steam actions. This repository is a local development checkpoint, not a production-ready public platform.

## Run locally

Requires Node.js 24 and pnpm 11.25.0. From this repository's root:

```bash
pnpm install --frozen-lockfile
pnpm dev:api
```

Open a second terminal:

```bash
pnpm dev:web
```

- API-connected web app: http://127.0.0.1:3000
- Swagger: http://127.0.0.1:4000/docs
- API: http://127.0.0.1:4000/api/v1

The API uses a persistent embedded PostgreSQL database in `.local-db` and seeds fictional Alice, Bob and Charlie accounts. To use an ephemeral database, export `PGLITE_PATH=memory://` before startup. Optional separate PostgreSQL: `docker compose -f infra/compose.yaml up -d`; export the matching `DATABASE_URL` from `.env.example`. Do not expose demo authentication outside loopback. Use the same hostname for web/API (the recommended 127.0.0.1 URLs); a cookie session uses an eight-hour absolute lifetime. The demo chooser rotates the session; Sign out revokes it. There is no x-demo-user authentication in this version. No Steam credentials are involved. In local demo mode the Steam button is unavailable and live sign-in routes are disabled. The inherited 0.9 Steam OpenID integration and 0.10 public inventory import are enabled only in properly configured HTTPS Steam mode; see [the deployment runbook](docs/runbook.md). This checkpoint has not performed a live Steam sign-in or inventory read. The server-only onboarding foundation and Steam-mode session isolation are tested with synthetic data. See [ADR-004](docs/adr/004-steam-openid-preflight.md). Environment variables are supplied by the shell, not loaded automatically from the example file.

## Try it

1. Sign in as fictional Alice, select a listing from Bob and add your Karambit Tiger Tooth as an offer.
2. Send another proposal using the same Karambit to Charlie.
3. Switch to Bob; accept the pending revision. Charlie's competing offer is automatically closed with an explanatory notification. The first successful acceptance exclusively reserves the item on SkinTandem.
4. Switch to Alice and create a Looking for request with Any / Any knife / Any glove. Matches include a two-way match flag and outside-tolerance possibilities.

This reservation is **not** a Steam lock. Nobody can move your skin without your Steam action. No genuine Steam identifiers, credentials or outcomes are fabricated. Only an authorized, exactly correlated observation can change a pending offer to a verified Steam outcome. The offer observation adapter is unavailable by design; simulated integration tests run locally only. Public inventory import and Steam identity are separate capabilities.

## Steam inventory (0.11)

- Manual sync requires a verified Steam identity and a Trade URL bound to it. Migration 009 prevents concurrent refreshes for one user and fences late responses.
- Only a successful validated public inventory observation within the last 24 hours can participate in new listing, matching, or acceptance operations. Unavailable/private/incomplete responses retain the prior data but stop new trading with it until another successful sync. This is a marketplace availability policy, not a guarantee of current Steam ownership or trade completion.
- Float and pattern are imported when per-asset Steam properties are present; unknown phase stays unknown unless optional validated enrichment is available. Optional pricing uses exact Steam market hash names with CSFloat or the legacy Skinport feed. Negotiation still works without prices; numeric estimates and value matching are unavailable when values are missing.
- Do not use the example environment file as production secrets. Generate new secrets privately and follow the runbook. No production deployment is part of this checkpoint.

## Reference prices (0.12, optional)

For CSFloat setup and estimation rules, see the [staging guide](docs/staging.md#csfloat-and-item-previews-019). The older Skinport mode reads the documented listing median in EUR. It is not enabled by default and has not been live-tested in this checkpoint. Complete the source-use approval and controlled response check in [ADR-008](docs/adr/008-skinport-pricing.md) before enabling it. An existing Steam user needs to sync once after migration 010 so the exact market hash name is stored.

Deployment and rollback: see [Pricing worker](docs/runbook.md#pricing-worker-012). No Steam or marketplace credentials, no purchase, no trade automation.

## Individual item details (0.13)

Steam sync reads optional float, paint seed and inspect certificate already present in the approved public inventory response. Details are tied to the exact asset, not the shared description. Missing or inconsistent properties stay unavailable; the direct response format still requires controlled live validation. A separately configurable, user-triggered CS2.SPACE lookup can enrich the exact paint index and phase after operator approval. No provider is contacted by default. See [ADR-009](docs/adr/009-item-details.md). Historical offers retain their original item metadata and reference estimate. No float, seed, sticker or pattern-premium pricing.

## Close an unverified agreement (0.14)

When an exchange has been handled manually in Steam (or never sent), either player can request local closure after checking no offer remains open. The other player can confirm immediately; after 48 hours the requester may confirm again if unanswered. No automatic closure, no claim of a Steam outcome. Real inventories must be successfully resynced before trading again; previous listings stay closed. See [ADR-010](docs/adr/010-unverified-closure.md).

## Local Steam staging (0.15)

On Windows with Docker Desktop, extract into a separate directory and run `start-staging.cmd`.
This uses a dedicated PostgreSQL database and HTTPS loopback gateway; the automated smoke checks
only the local app and an unfollowed official OpenID redirect, not a live Steam sign-in.
Run `start-staging.cmd -RunPgTests` for the isolated real PostgreSQL integration suite.
From a clean Git clone, use `update-staging.cmd` for fast-forward updates and local restarts.
See [staging instructions and certificate trust](docs/staging.md). No credentials or existing
production data are copied.

## Steam inventory visibility fix (0.16)

A controlled local Steam-mode rehearsal returned HTTP 200 with 174 reported items,
171 assets and 168 descriptions. The public page parser accepted the response but
the client previously rejected the terminal inventory count discrepancy. A single
valid, nonempty terminal page with a reported total within one page may now expose
a smaller number of assets; only returned, tradable items can be listed. The gap is
shown as not visible, not evidence of an item transfer or reversal. Incomplete
pagination, malformed and empty-positive responses are still refused.

## Negotiation chat (0.17)

New messages create an in-app notification for the other trader. Repeated unread
messages in the same room are combined into a single alert; opening it takes
you directly to Chat on desktop or mobile. The room loads the newest 100 messages,
with Older / Newer navigation for long conversations. Alerts contain no chat
text, do not change the agreement revision, and use existing authenticated polling.
No push notification service or external Steam activity is introduced.

## Item previews and optional staging estimates (0.19)

Run `git pull --ff-only origin main` and then `.\start-staging.cmd -WithCSFloat` from an existing Windows staging checkout. This replaces the previous pricing selection. After syncing, inspect cards in Inventory and Market. Sticker and charm icons depend on Steam artwork. External item renders require the optional configuration in [staging](docs/staging.md#csfloat-and-item-previews-019).

After updating, sync the inventory again to import applied sticker names supplied
by Steam. Search Inventory or Market by sticker name, expand the sticker count on
a card, and review the names in the offer. A changed sticker list requires a new
revision before acceptance. The [staging guide](docs/staging.md) explains how to
enable the optional Skinport EUR catalog with `-WithPrices`. Partial values exclude
unpriced assets. Sticker premiums are not included in the base estimates.

## Validate

```bash
pnpm typecheck
pnpm test:all
# Optional: API suite + concurrency against a disposable PostgreSQL (role with CREATEDB)
# docker compose -f infra/compose.yaml up -d postgres
# TEST_DATABASE_URL=postgresql://skintandem:localdev@127.0.0.1:5432/postgres pnpm test:pg
pnpm build
```

See [architecture](docs/architecture.md), [HTTP contract](docs/api.md), [product plan](docs/product/PLANNING.md), [Steam integration gate](docs/adr/001-steam-gate.md), and [threat model](docs/security/threat-model.md). The approved prototype's visual language and local assets have been migrated into React; data and actions now come from the API. The published visual prototype is separate and unchanged. Steam fields that are unavailable are deliberately shown as unavailable. The demo catalog is limited to seed data. No production deployment.

Optional browser smoke: run the API with `PGLITE_PATH=memory:// pnpm dev:api` and the web dev server in separate terminals; install Python Playwright and its Chromium (or set `CHROMIUM_PATH` to an existing executable), then `python apps/web/test/browser-smoke.py`. This test is scripted but was not executable in the checkpoint environment because its browser binary was missing.
