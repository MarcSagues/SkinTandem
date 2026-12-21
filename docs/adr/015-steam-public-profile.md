# ADR-015: Public Steam name and avatar

Status: accepted (Marc asked for Steam avatars on 2026-12-21).

## Context
Steam sign-in proves only a SteamID, so real accounts were shown as "Steam user 1234". Traders could not recognise each other.

## Decision
Read the public profile page in XML, `https://steamcommunity.com/profiles/{steamId64}/?xml=1`, like the inventory (ADR-001, option A): undocumented endpoint, no key, may change.

- Only for the signed-in, verified user, when they open SkinTandem. At most once a day; an hour after a failure.
- Fixed host, HTTPS, 3 s, 512 KB. One redirect is followed, only to `steamcommunity.com/id/{name}/?xml=1`. The answer must contain the SteamID asked for.
- We store the name and the avatar's 40-character hash, never an address. The web builds the image URL on Steam's CDN.
- Names lose hidden and direction-changing characters, are cut to 32 characters and cannot pose as SkinTandem, a moderator or Steam. A refused name falls back to "Steam user 1234".
- Deleting the account removes both.

## Consequences
Names are not unique and are not proof of identity. The recipient check on Steam and the profile link remain the way to confirm who the other trader is.

Alternative: `ISteamUser/GetPlayerSummaries`, documented but it needs an operator Web API key. Switch to it if the XML page stops working.
