# Chrome Web Store listing (draft)

Build: `node scripts/build-extension.mjs https://<production domain>` → `build/extension/skintandem-helper-<version>.zip`. It contains only the production origin. After publishing, set `NEXT_PUBLIC_EXTENSION_URL` for the web build and the site links to the store.

- **Name:** SkinTandem Helper
- **Single purpose:** help a SkinTandem user complete, on Steam, a trade already agreed on SkinTandem.
- **Short description:** Adds the items you agreed on SkinTandem to Steam's trade window. You always check and send the offer yourself.
- **`storage` permission:** keeps, only in this browser, the state Steam shows for SkinTandem offers (at most 50) until the user opens SkinTandem, the numbers of offers sent with the helper (at most 200) and digests of trade links pressed in the last 30 minutes (at most 10).
- **Site access:** Steam's new trade offer page (select items, read the offer number after the user sends), the user's own trade offers pages (read the state of SkinTandem offers), and SkinTandem.
- **Remote code:** none.
- **Data use disclosure:** the extension contacts no server. The SkinTandem page records trade code, offer number, state and time with the user's own session. No Steam login, cookies, API keys, Steam Guard codes or browsing history. Nothing is sold or used for advertising.
- **Privacy policy URL:** `https://<production domain>/privacy`

Needed from Marc: developer account, screenshots from a real trade (without names or SteamIDs) and a check on the real Steam page before publishing.
