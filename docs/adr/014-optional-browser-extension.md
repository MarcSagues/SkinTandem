# ADR-014 — Optional browser extension for the Steam handoff (proposal)

**Status:** phases 1–2 accepted and built (S15-B, 2026-12-21: Marc asked to "carry on with the Chrome extension, its part on the web and the notice to install it"). Phase 3 still proposed. SkinTandem must keep working fully without it.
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

## Implementation (S15-B)
- **Code:** `apps/extension/` (MV3, plain JavaScript, no build step).
- **Permissions:** none. There are no `permissions` or `host_permissions` and no background worker. Content scripts run only on:
  - `steamcommunity.com/tradeoffer/new/*`
  - the SkinTandem origins listed in `core.js`/`manifest.json` (localhost:3000 and the staging host; production is added once it has a domain).
- **Phase 1:**
  - The API's handoff for the sender adds `prefill`: the trade code plus the Steam asset ids of the accepted revision. It is `null` unless every item is still a Steam item of the same owner.
  - With the extension installed, the site appends `#skintandem=<base64url JSON>` to the Trade URL. The fragment never reaches a server.
  - On Steam, the panel's **Select agreed items** moves exactly those items, fails closed if any is missing, and writes the code into the offer note.
- **Phase 2, with no new endpoint:**
  - After the user's own Send, the extension reads only `tradeofferid` from Steam's response.
  - Its **Report offer … to SkinTandem** button opens `/trades/<id>#steamOffer=<n>`, which pre-fills the existing "Report offer ID" form. The user confirms it, so the provenance is unchanged: reported by a participant.
- **Install:**
  - The site shows the extension's status in Settings, in the trade room's Steam step and on `/extension` (also in the user menu).
  - Until it is published, `/extension` explains **Load unpacked**. `NEXT_PUBLIC_EXTENSION_URL` switches it to a store link.
- **Evidence:**
  - `pnpm test:extension`: parsing, allowlist, manifest and a static ban on network, cookies and Steam's send/confirm.
  - `apps/extension/test/e2e-fixture.py`: the real extension in Chromium against a **synthetic** Steam page.
  - **Not tested on the real Steam page.** Steam's internal functions (`TradePageSelectInventory`, `MoveItemToTrade`, `item730_2_<assetid>`) are assumptions to check with Marc's account.
