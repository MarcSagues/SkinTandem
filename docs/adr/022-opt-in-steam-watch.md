# ADR-022 · Opt-in Steam watch in the extension

- **Status:** prepared, not released. Marc agreed on 2026-12-26 to publish it only after the launch.
- **Changes:** ADR-019, which removed every Steam read nobody pressed for.

## Context
The server marks a trade as done from both public inventories. It cannot see a declined or canceled offer, nor anything when an inventory is private.

## Decision
Extension 0.7.0 adds "Watch my offer on Steam", **off by default**. The person turns it on from the extension page, next to what it reads and the risk with Steam.

- It runs only while an agreed trade is pending and Chrome is open. It reads the trade offers pages (sent, received and their recent history tab), never the trade history page.
- Every 5 minutes for two hours, every 30 minutes until a day, then every 3 hours. If Steam answers 429, at least 30 minutes.
- Only offers of the person's agreed trades leave the browser. The rest is dropped there.
- It notifies when an offer is declined, canceled, expired or countered. It never sends, accepts or cancels.
- Another account, signing out or turning the extension off forgets the choice.
- The API does not change. Versions 0.5 and older ask without `look=1` and still get nothing to look for.

## Risks
Valve has not authorised it and its agreement forbids automation: the account at risk is the user's. No lawyer has reviewed this.

## Before release
Test with real accounts, decide whether `LEGAL_VERSION` and `TERMS_VERSION` must change (the site will be open by then), and send 0.7.0 with the new STORE.md to the Chrome Web Store.
