# ADR-014 — Optional browser extension for the Steam handoff (proposal)

> **Changed by ADR-019 (S26-K, not deployed yet):** the extension goes to Steam only when its button is pressed, and notes offers when the person opens their own offers page. It no longer reads the offers page in the background or fills the window without a press there.

**Status:** phases 1–2 built (S15-B) and phase 3 built as display-only observations (S16-B), 2026-12-21, at Marc's request ("the web must say where each trade stands: sent or not, accepted…"). SkinTandem must keep working fully without it.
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
- Act on Steam without a click by the user (since S16-D it reads the user's trade offers page in the background, ADR-016). No background trading, no auto-accept, no auto-confirm. Since S15-E (Marc, 2026-12-23) that click is **Open trade offer on Steam** on SkinTandem, checked by its digest: the agreed items are then added without a second click. Sending is always the user's.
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

## Implementation of phase 3 (S16-B)
- **Reading Steam's page.**
  - `offers.js` runs on the user's own `steamcommunity.com/{id,profiles}/*/tradeoffers*` pages.
  - For each offer card whose message carries `SkinTandem trade ST-XXXXXXXX`, or whose id the helper remembered after the user's Send, it reads the state Steam shows.
  - The state comes from Steam's `accepted` class or the banner text, in English or Spanish. Unknown text is not reported.
  - It keeps the sightings in `chrome.storage.local`. This is the only permission, `storage`, with at most 50 entries.
- **Relay with no network.**
  - When the signed-in site is open, it asks `web.js` for the pending sightings and records them with the user's own session via `POST /me/steam-observations`, then acknowledges them.
  - The extension still never calls any server.
- **Storage.**
  - Each sighting is matched by trade code among the actor's own agreed trades. It is ignored if the reported Steam offer id differs.
  - Table `steam_offer_observations` (migration 023) keeps one row per trade and observer; the newest sighting wins.
  - Each change is written to the trade history and notified.
- **Decision 3 (weight), default applied:**
  - A sighting is shown as "seen by X's browser · not verified".
  - It never changes the trade status, never counts as Steam evidence and never affects reputation.
  - S16-A (an authorized source) stays BLOCKED.
  - Marc may later decide that matching sightings from both sides close the trade.
- **Web.**
  - A progress bar in the trade room: Offer → Agreed → Sent on Steam → Steam result → Completed, with whose turn it is.
  - A next-step line in the Trades list.
- **Evidence.**
  - Synthetic pages only.
  - The Steam markup (`.tradeoffer`, `tradeofferid_<n>`, `.tradeoffer_items_ctn.active`, `.tradeoffer_items_banner`, `.tradeoffer_message`) and the Spanish banner texts are assumptions to check with a real account.

## Decision 3, taken by Marc (S16-C, 2026-12-21)
"Both must accept, and notify."
- **Rule.** When both participants' browsers have seen the **same** Steam offer as accepted, the trade is closed in SkinTandem as completed.
  - It uses the same path as a closure confirmed by both traders: `CLOSED_UNVERIFIED`.
  - Reservations are released and the items are resynced.
  - Event `STEAM_ACCEPTED_BY_BOTH`, notified to both traders.
- **One browser alone.** A single sighting only informs. Its notification tells the other trader how to confirm.
- **Unchanged.** It is still not Steam evidence (`steamVerification` stays unverified) and it does not affect reputation.

**Superseded by ADR-016 (S16-D):** one trader's word plus both public inventories is enough, and the extension reports in the background.

## Security review (S15-C, 2026-12-21)
- **Problem.** The panel trusted the `#skintandem=` fragment. Anyone could write a Steam link carrying it, so a scammer could send a link that showed the SkinTandem panel and selected the victim's skins for the scammer's account.
- **Fix.** `web.js` records a SHA-256 digest of the exact link (recipient, token, fragment) when the user really presses it on SkinTandem. `steam.js` starts only for a recorded link less than 30 minutes old; otherwise it warns and selects nothing. The private trade token is never stored.
- **Store build.** `scripts/build-extension.mjs` keeps only the production origin; localhost and staging stay in the development copy.
- **Still not proven.** Everything is tested against synthetic Steam pages only.
