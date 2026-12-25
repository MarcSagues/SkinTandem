# ADR-016 — How SkinTandem learns that an exchange is done (S16-D)

> **Changed by ADR-019 (S26-K, not deployed yet):** no background reading of Steam. The offers page is read once when the person presses “Check on Steam”, or when they open it themselves.

**Status:** built 2026-12-23 at Marc's request ("it should notice by itself, even with the page closed, as CSFloat does"). Replaces decision 3 of ADR-014 (both browsers needed) and its "the extension calls no server".

## Context
In the first real trade the offer was accepted on Steam and SkinTandem kept waiting: the other trader has no extension, and nobody had opened the Steam offers page. Requiring both browsers made the usual case impossible to finish.

## Decision
A trade completes when there is **one trader's word plus one independent confirmation**:

| Word | Confirmation |
| --- | --- |
| Their extension saw the offer accepted, or they pressed "I have my skins" | The other trader's word (when both are sightings, of the same offer), **or** all agreed items have left both public inventories after the agreement |

- Items leaving an inventory without anyone's word never complete a trade (ADR-007 stands).
- The result is still `CLOSED_UNVERIFIED`: no Steam evidence, no reputation. Reservations are released, items resynced, both notified (`EXCHANGE_COMPLETED` or `STEAM_ACCEPTED_BY_BOTH`).
- Inventories are read again at once and then about every eight minutes, for 48 hours, five trades per pass.

## Background check
- `background.js` wakes with `chrome.alarms`. With an agreed trade pending it reads the user's own trade offers page (GET) every 2 to 30 minutes depending on its age; with none, only SkinTandem is asked, every 15.
- It reports trade code, offer number, state and time of the watched offers. Nothing about other offers leaves the browser.
- It has its own token: 256 random bits, stored as a hash, 180 days, at most five per account, valid only for `extension/watch`, `extension/observations` and `extension/disconnect`. Signing out disconnects this browser's; "sign out everywhere" and deleting the account remove all.
- The signed-in site connects it; the user can turn it off on the extension page.
- Permissions: `storage`, `alarms`, `notifications`, and access to steamcommunity.com and SkinTandem. No `cookies`, `scripting`, `tabs` or `webRequest`. It never sends, accepts, confirms or cancels.

## Residual risk
- Someone could lie and also move the agreed skins elsewhere: the trade would show as completed. It moves no items and gives no reputation, so there is little to gain; reports and disputes remain.
- Steam can reverse a protected trade for seven days. SkinTandem does not see that.
- Chrome must be open and signed in to Steam. A private inventory leaves only the two words.

## Inventories after an exchange (S16-E, 2026-12-23)
Completing the first real trade hid every listing of both traders (394): the closure marked both inventories as needing a sync, and nobody presses Sync. Now:
- When the two public inventories proved the exchange, that reading counts and nothing is hidden.
- After any other ending, SkinTandem reads both inventories again by itself, and retries a failed reading.
- The same sweep renews an inventory with active listings 18 hours after its last reading, before the 24-hour limit hides it, while the owner has a session from the last weeks. At most five inventories every three minutes.

## Nobody comes back (S26-Z, 2026-12-25)
Since S26-K the extension opens Steam only when asked, so two people who accept on Steam and close the tab leave the agreement open. The sweep now also reads the public inventories of agreements nobody has said anything about: one inventory first and, only if all its agreed skins have left, the other. When both are gone it asks both traders, once per agreement (`SKINS_MOVED`). One "I have my skins" then completes it with the usual rule. The inventories alone still complete nothing: a skin can leave by a sale or another trade. At most four agreements every three minutes, each every 15 minutes the first day and every 3 hours until day 15.
