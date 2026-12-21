# ADR-012 — Skinport as the fallback when CSFloat has no current estimate

**Status:** accepted by Marc on 2026-12-21 ("Skinport as a fallback always"). Amends ADR-008 and the S08-C rule that the two sources never mix. Implemented in S08-F.

## Context
On Marc's staging (read-only diagnosis, 2026-12-21), CSFloat returned 0 buy-now listings for every Sticker Slab, all 24 sealed graffiti and several map stickers (for example `Sticker | Dust II (Gold)`). The market names are correct (`Sticker Slab | <sticker> | <event>`). The items are simply not listed on CSFloat, or have fewer than the 3 listings our median needs. Out of 143 items, 25 stayed unpriced. The Skinport catalog (about 25,000 items, one request every 10 minutes, no key) covers most of them.

## Decision
- **CSFloat stays first.** A current CSFloat estimate (26 h validity) always wins.
- **Skinport fills in** whenever CSFloat has no current estimate: thin (<3 listings), failed, pending or expired. This applies to the item and to every applied sticker or charm (`accessory_prices`).
- **The label says so:** `Skinport (listing median) · fallback: CSFloat had no current estimate`. The observation time is Skinport's.
- **Identity rules are unchanged.** Matching is by exact `market_hash_name` and variant. A Doppler without a phase is never priced, and no phase borrows another phase's price. The 24 h Skinport expiry holds: a stale catalog is never used.
- **Main feed.** CSFloat is the main source whenever its worker ran in the last 26 h (`main_price_feed()`, migration 021). Before, the main source was "whichever provider ran last", which would flip-flop when both run. With CSFloat off for more than 26 h, Skinport becomes the main source, without the fallback label.
- **Worker.** With `PRICE_SOURCE=csfloat`, the same worker also refreshes the Skinport catalog. That refresh keeps its own lease and its 10-minute cooldown, and it costs no CSFloat quota. Use `PRICE_SOURCE=skinport` to run Skinport alone.
- **Status.** `pricing.fallback` = `{provider, lastSuccessAt, quoteCount, fresh}`. Players read "Skinport listing median when CSFloat has too few listings" only while the fallback is fresh. The operator line shows the catalog size and its update time.

## Consequences
- Players see more priced items. The two sources measure different things (median of the 3 lowest CSFloat buy-now prices vs Skinport listing median), and the label makes that visible per item.
- An item with neither source stays unpriced and is never counted as zero value.
- The data-use caveats of ADR-008 still apply to Skinport. Turning prices off (`-WithoutPrices`) stops both refreshes.
