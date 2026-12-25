# AGENTS.md — SkinTandem

## Shared work with Claude

Read [docs/product/COORDINATION.md](docs/product/COORDINATION.md) at the current remote main and inspect open branches and PRs. Run `node scripts/work.mjs Codex` to see Codex tasks or use `Claude` for Claude Code. The original backlog sets scope. The shared board and the latest task branch handoff determine current status. Respect a single writer per task, use separate worktrees and leave reproducible evidence for the other agent. No implicit access to the other agent's conversation.

## Mission / product rules
Build a CS2 skin-for-skin P2P negotiation marketplace. Never hold money, skins, Steam credentials, session cookies or personal API keys. No real-money settlement, premium subscription, external payment integration or automatic Steam trading in MVP. Negotiate in our website; the participants manually create/accept the trade in Steam. No exact UI copy of other services. Treat prices as estimates. See docs/product/PLANNING.md and docs/product/backlog.json.

## Scope and trust boundary
- Steam OpenID proves identity, not trade authorization. Live integration is feature-flagged and only after Marc approves ADR-001 and documented permissible capabilities. No reverse engineering/private endpoints, unauthorized scraping, evasion, automatic offer creation or acceptance, and no requests for user Steam secrets.
- Model proposal acceptance independently of external trade state. A Steam rejection notification is only emitted after an authorized observation matches offer ID, participants and exact agreed objects. User reports, inventory changes, timeouts and permission errors are not Steam verification. Mark unavailable or closed unverified. Distinguish reject, cancel, expiry, mismatch, acceptance, and completed-trade reversal.
- Trade protection is 7 days for CS2. Confirmed reversal is not necessarily initiated by either particular user; don't assign blame from cooldown, reports or missing inventory. Public warning only from confirmed initiator and relevant platform history. Show coverage, allow dispute.
- Steam IDs and asset/offer/trade IDs are strings. Dates UTC. Prices integer minor units and currency. Use immutable agreement revisions; new revisions invalidate old acceptances. Use transaction, idempotency, server-side authorization, unique reservations and audit trail.
- Promotions (after MVP) must be labeled, relevant and never alter prices, reputation or compatibility; no custody.

## Agent execution
1. Read the specific ticket in docs/product/backlog.json, planning, ADRs and repo state. Verify dependencies; if blocked report why and do not invent.
2. Work only in named scope; independent branch/worktree. Do not edit shared contracts, migrations or other agent-owned files without coordinating with Lead. No destructive git commands, force push, remote deployment, payments, production secrets or live Steam actions.
3. Implement small, complete, typed vertical changes. Use mock providers/fixtures for deterministic development. Add tests for normal, failure and authorization cases. Validate input, server-side auth, sanitize logs, apply least privilege.
4. Run relevant lint/typecheck/unit/integration/e2e/build commands; report exact commands, outputs and anything not run. Update docs where needed. Never claim a test or capability succeeded without evidence.
5. Provide PR summary, files, tests, acceptance checklist, known limitations and remaining decisions; don't merge own PR unless Marc authorizes.
6. For security issues, stop and alert Lead. No new dependency or service without explaining why; pin versions via lockfile.
7. Default stack: pnpm workspaces, TypeScript strict, Next.js/React, NestJS REST/OpenAPI, Prisma/PostgreSQL, Redis/BullMQ, Playwright/Jest/Vitest, Docker Compose, GitHub Actions. Keep modular monolith; respect established repo conventions if Lead changes stack.

## Current implementation decisions
ADR-002 supersedes the default stack where applicable; see docs/architecture.md. Multiple open offers may share an asset. First successful acceptance reserves it, atomically supersedes competing open revisions, and notifies participants without reputation penalties. Do not automatically reactivate superseded offers.

MVP 0.3: app identity is now a local HttpOnly session cookie, with server-side hash, expiry/revocation, origin/CSRF binding and no actor-header override. See ADR-003. The fixture chooser must never become public authentication. Actual Steam login still requires ADR-001 approval, verified provider and production security gate.

S26-K (ADR-019): no sanction is issued by the system. A broken agreement opens a case and a moderator outside the trade decides. The extension goes to Steam only when the person presses its button. Writes in Steam mode need the current `TERMS_VERSION` accepted (18 or over); `LEGAL_VERSION` in `apps/web/app/site.ts` and both languages of the texts change with it. Any change to what is stored, shown or sent to others changes the privacy page in the same PR.

MVP 0.14: ADR-010 allows explicit unverified agreement closure by both players or requester after 48h, with no-open-offer attestation. No timer-only closure or external result/reputation claims. Close fences in-flight Steam inventory syncs and requires later successful sync; no automatic relisting. Verified evidence wins while closure is pending.

MVP 0.13: ADR-009 reads individual metadata from the already approved inventory response only; optional provider disabled until separate operator approval and explicit user request. Never infer phase from seed/float or trade outcome from item metadata.

MVP 0.12: ADR-008 adds optional documented Skinport public listing-median pricing, exact market hash name + version, shared global worker lease/cooldown and quote freshness view; activation remains off until the operator approves terms and controlled live validation. Never mix price provenance with Steam inventory evidence or derive a trade result from a price.

MVP 0.11: inventory consistency per ADR-007: complete snapshots only, per-user leased writes with fencing, 24-hour last successful public snapshot requirement and fail-closed eligibility after any failed refresh. Do not derive trade outcomes from inventory disappearance. Prices remain unknown until an approved provider is connected; never present the internal zero sentinel as a quote.

MVP 0.10: Marc approved the public Steam Community CS2 inventory endpoint (ADR-001 option A), manual sync only after verified login and bound Trade URL. No approval for float, prices, trade-status reads, reversal attribution or automation.

MVP 0.9: ADR-001 approved by Marc (2026-12-19) for Steam sign-in. `AUTH_MODE=steam` uses OpenID 2.0 direct verification (`SteamDirectVerifier`), fails closed if config is missing, and never seeds demo data. At 0.9 inventory sync and offer-status reads were not yet approved; 0.10 subsequently approved manual public inventory sync only. Steam display names are `Steam user NNNN` until a profile sync exists.

MVP 0.8: Marc's rule: the Steam Trade URL is mandatory to list or trade (ADR-001, decisions of 2026-12-19). The token is stored encrypted (`TRADE_LINK_KEY`), never logged, and given only to the sender of an agreed trade with a link bound to a verified SteamID. Public inventory is a separate requirement, marked only by an authorized sync.

MVP 0.7: observability without new dependencies (`observability.ts`): request ID, redacted JSON logs (no cookies, tokens, bodies, query strings, IPs or user/trade IDs; route templates only), `/metrics` behind a Bearer token, aggregated metrics without identities, readiness checks migrations. Do not add logging of error messages or identifiers without a privacy review. See `docs/runbook.md`.

MVP 0.6: sanctions per ADR-006. The moderator chooses (warning, listing removal, restriction of 1–90 days); no automatic penalties or permanent bans. Restrictions are enforced in the service via `restrictions.ts` and hide the user's listings; appeals are decided by a different moderator, or by the same one if there is no other (ADR-019). A `reserve` in `staff_roles` only reaches cases every moderator is part of: go through `staff.ts` for any new moderation endpoint. Sanctions are private and never feed reputation.

MVP 0.5: reports, trade disputes and moderation per ADR-005. Reports/disputes are claims for review and never change trade state, Steam verification or metrics. Moderator permission comes only from `staff_roles`; no self-review. Every decision is an append-only `moderation_actions` row.

MVP 0.4: ADR-004 introduces server-only OpenID preflight, browser-bound expiring challenges, nonce replay protection and separately scoped Steam-mode sessions. Never confuse preflight or a fixture assertion with verified Steam identity. No live verifier or public callback is enabled.


MVP 0.15: local Steam staging is defined separately in `infra/deploy/compose.staging.yaml`.
Use `start-staging.cmd` on Windows with local Docker Desktop. Keep the staging secret file
and volumes together. No public exposure, automatic Steam actions or actual provider calls
from smoke tests. The QA profile is disposable and isolated from staging data. See
`docs/staging.md` before using real accounts.
