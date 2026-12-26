# Chrome Web Store listing (draft)

Build: `node scripts/build-extension.mjs https://<production domain>` → `build/extension/skintandem-helper-<version>.zip`. It contains only the production origin. After publishing, set `NEXT_PUBLIC_EXTENSION_URL` for the web build and the site links to the store.

- **Name:** SkinTandem Helper
- **Single purpose:** help a SkinTandem user complete, on Steam, a trade already agreed on SkinTandem.
- **Short description:** Adds the items you agreed on SkinTandem to Steam's trade window. You always check and send the offer yourself.
- **`storage` permission:** keeps, only in this browser, the state Steam shows for SkinTandem offers (at most 50) until SkinTandem records it, the numbers of offers sent with the helper (at most 200), digests of trade links pressed in the last 30 minutes (at most 10) and the limited key that connects it to the user's SkinTandem account.
- **`alarms` permission:** every 15 minutes, only while connected, asks SkinTandem whether one of the user's agreed trades was completed. If the user turned on “Watch my offer on Steam” (off by default) and an agreed trade is pending, it also reads the user's own trade offers page: every 5 minutes for two hours, then every 30 minutes, and every 3 hours after a day.
- **`notifications` permission:** tells the user that a trade is done or, with that option on, that the offer was declined, canceled, expired or countered.
- **Host permissions:** steamcommunity.com, to add the agreed items in the trade window when the user presses the button there, and to look once at the user's own trade offers when they press “Check on Steam” on SkinTandem. It also reads that page when the user opens it themselves. It opens Steam on its own only if the user turned that on, and only while an agreed trade is pending; skintandem.com, to know which trades to watch and report their state.
- **Remote code:** none.
- **Said in the description and before installing:** SkinTandem Helper is optional, is not affiliated with Valve, and Valve has not authorised or reviewed it. Steam can restrict accounts that use third-party tools.
- **Data use disclosure:** declare **website content** (state of the user's SkinTandem offers) and **authentication information** (the extension's own SkinTandem key). It sends SkinTandem the trade code, offer number, state and time of the offers in the user's agreed trades. No Steam login, cookies, API keys, Steam Guard codes, other offers or browsing history. Nothing is sold or used for advertising.
- **Privacy policy URL:** `https://<production domain>/privacy`

Needed from Marc: developer account, screenshots from a real trade (without names or SteamIDs) and a check on the real Steam page before publishing.
