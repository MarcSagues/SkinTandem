# ADR-014 — Optional browser extension for the Steam handoff (proposal)

**Status:** proposed, for Marc's review (2026-12-21). No code yet. SkinTandem must keep working fully without it.
ADR-013 is reserved for the pre-offer holding check (S14-C).

## Context
- The handoff to Steam is manual today (S17-A): each trader opens the other's Trade URL, adds the agreed skins by hand and sends.
- Mistakes are possible (a wrong skin, one missing), and SkinTandem cannot see what happened on Steam.
- S16-A (detecting an offer declined on Steam) is **BLOCKED**: there is no authorised source for that observation. The only server-side source is IEconService with each user's own Steam Web API key, which our rules forbid holding ("never hold … personal API keys").
- A browser extension runs **on the user's own machine, inside their own Steam session**. It can help without SkinTandem ever receiving Steam credentials. CSFloat and other marketplaces ship optional extensions for the same reasons.

## Proposal: three phases, each shippable on its own

**Phase 1 — Fill the offer (no data leaves the browser)**
- "Send on Steam" opens `steamcommunity.com/tradeoffer/new/?partner=…&token=…#st=<handoff-code>`.
- With the extension, the trade window opens with **exactly** the agreed skins selected on both sides (by asset id from the frozen revision) and a message carrying the SkinTandem trade code.
- If an asset is missing, the extension says so and selects nothing.
- **The user reviews and presses Send.** Steam's own mobile confirmation remains theirs. The extension never sends, accepts or confirms anything by itself.

**Phase 2 — Report the Steam offer id**
- After the user sends, the extension reads the new offer id from the Steam page and reports `{tradeId, steamOfferId}` to SkinTandem through the user's existing SkinTandem session.
- This replaces typing the id by hand (today's REPORTED flow) and keeps the same provenance: **reported by a participant**, not verified by Steam.

**Phase 3 — Observe the outcome**
- When the user opens their Steam trade offers page (sent or received), the extension reports the status of offers whose message carries a SkinTandem code: accepted, declined, cancelled, in escrow or countered, plus the item list.
- Each report is stored as a participant observation. A matching report from both sides plus an inventory sync showing the swap counts as strong evidence. A single report never proves a decline or blames anyone (ADR-010 stays the fallback).
- This is the source S16-A needs. It moves from BLOCKED to "observation reported by the extension".

## Never
- Send Steam cookies, session data, login, API keys or Steam Guard codes to SkinTandem or anywhere else.
- Act without a click by the user. No background trading, no auto-accept, no auto-confirm.
- Read anything except `steamcommunity.com/tradeoffer/*`, the user's trade offers pages and SkinTandem's own origin. Minimal host permissions, Manifest V3, no remote code, no analytics.
- Become required. Every flow keeps today's manual path, and the site says when the extension is not installed.

## Risks and open points
- **Spoofed reports.** Anyone can fake an extension report, so reports are evidence, never proof.
  - Mitigations: handoff codes bound to the frozen revision and to the participant, both sides' reports, inventory syncs, rate limits and audit.
  - Nothing here can be made tamper-proof.
- **Steam's terms and markup changes.** Steam's pages can change without notice. The extension must fail closed: select nothing and say so.
  - Using Steam with an extension that only prepares an offer the user sends personally is common practice. Still, Marc should check this against the Steam Subscriber Agreement before publishing.
- **Store review.** Chrome Web Store needs a developer account, a privacy policy listing exactly what data is sent (phases 2–3: trade id, offer id, status, item ids) and a single-purpose description. Firefox/Edge would be extra work later.
- **Maintenance.** The selectors for Steam's trade page need a test page and a version check that turns the feature off cleanly when Steam changes.

## Decisions for Marc
1. Approve phase 1 only, phases 1–2, or all three.
2. Who publishes it (developer account) and under which name.
3. How much a single participant report should weigh in reputation (proposal: nothing until confirmed by the other side or by inventory).
4. Chrome only at first?

## If approved
- New board rows: S15-B (extension skeleton and phase 1, in `apps/extension/`, MV3, TypeScript, no network permissions), S15-C (phase 2 API endpoint and UI), S16-B (phase 3 observations; unblocks S16-A).
- Each row ships with tests against saved, synthetic Steam pages. No live Steam actions by agents.
