# ADR-013 — Check that the owner still holds a skin before an offer

**Status:** accepted (Marc, 2026-12-21: "check it when making an offer or pressing the Offer button; the seller may have sold it elsewhere 5 seconds earlier"). Implemented in S14-C.

## Decision
- **When:** the Offer button runs `POST /trades/precheck` before opening the offer. `POST /trades` checks again, on the server, before creating it. Both sides are covered: the requested skins (other trader) and the offered ones (you).
- **How:**
  - `InventorySyncService.verifyHolding(owner, assetIds)` re-reads the owner's public Steam inventory, the same public endpoint as a manual sync (ADR-001 and ADR-007).
  - A read from the last 60 s counts as current (`FRESH_SECONDS`), so repeated clicks cost nothing.
  - After a failed attempt it waits 20 s, and while Steam rate-limits it waits the usual 5 minutes. Requests are serialised with every other inventory read.
- **Skin still there:** the offer goes ahead.
- **Skin gone:**
  - The successful read is applied as an ordinary sync: the skin is withdrawn and its listing closed.
  - The offer is refused with `409 ASSET_GONE`: "no longer in the other trader's Steam inventory. It may have been sold or traded elsewhere; nothing was sent".
- **Steam failing (5xx, 429, timeout):**
  - Nothing changes for the owner: their last result, eligibility and listings stay as they were. A buyer's click must never hide a seller's listings because Steam hiccuped.
  - The offer goes ahead, and the response carries `inventoryVerified:false`.
- **Not checked:** demo items, accounts not verified with Steam (no SteamID to read) and offers with no skins on one side.

## Not covered
- A sale between this check and Steam's own trade offer is still possible. The Steam offer itself is the final check (S17-A and ADR-010 already handle a failed handoff).
- No private data, no Steam sessions and no API keys are involved.
