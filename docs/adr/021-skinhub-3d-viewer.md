# ADR-021 — SkinHub's 3D viewer in the inspect dialog (S26-AL)

**Status:** built 2026-12-26 at Marc's request. SkinHub told him that the embed is free, also on commercial sites, and keeps its logo in the frame (https://skinhub.gg/docs/embed).

- **A plain iframe, no new dependency.** Their React package wraps the same frame; we need one address and three messages.
- **Which item:** with an inspect link, its certificate (`i`). Visitors never get the link (docs/api.md), so theirs is built from the public name, finish, float and pattern, and the dialog says that stickers and charm are missing.
- **Never another skin:** when SkinHub cannot read an item it draws an AK-47 and names the problem in `hello`. Any problem, an error, 15 s without `hello` or 60 s without `ready` goes back to the photo. A Doppler without its finish number, and a vanilla knife without its link, stay as a photo.
- **Limits:** the CSP frames `https://skinhub.gg` only. The sandbox does not let it navigate our tab. Messages count only from that origin and that window.
- **Privacy:** it loads only when someone presses Inspect. SkinHub gets their IP address, browser and our origin, and the item. The certificate includes the item's number on Steam, not the account. /privacy says so. We have no contract with SkinHub.
- **Not theirs:** if SkinHub closes or changes, inspecting works as before, with the photo.

## Controls inside the viewer (S26-AM, 2026-12-26)

- **Ours, over the frame:** weapon, in hands or with an agent; 17 maps; agents, gloves, angles, light, camera, viewmodel and sound. They are sent with `postMessage` (protocol 2) after `hello`, never in the address, so a setting SkinHub refuses (`bad-message`) leaves the skin on screen.
- **If the protocol changes,** a first message would blank the viewer. `hello` says the version: with another one we send nothing and show the skin without controls. Then update `viewer-options.ts`.
- **Data:** see S26-AN below.
- **Left out on purpose:** changing the float, pattern, StatTrak, name or stickers. The dialog shows the skin that is being traded, not another.
- **Agents and gloves** come from `public/assets/viewer-catalog.json`, made by `scripts/update-catalog.mjs`, with Steam's pictures. The choices stay in this browser (`skintandem.viewer3d`).

## The photo first, and better graphics (S26-AN, 2026-12-26)

- **What opens:** the photo; afterwards, what this browser had open last (`skintandem.viewer3d.mode`). Nothing is asked of SkinHub until somebody chooses a 3D view.
- **The frame stays** behind the photo, not displayed, so coming back does not load it again. A hidden frame does not draw, its video is switched off and the 60 s clock stops.
- **Sharpness:** SkinHub draws at 1.5 whatever the screen, half of what a phone shows. We send `renderScale` from the size of the box, the density of the screen and a budget of pixels. On an RTX 3060, 7 million pixels took 1.8 to 2.7 ms.
- **Undocumented fields:** `environment.motion`, `quality.compositeQuality` and `autoRotation`. The live viewer names them itself when it gets a wrong key. With `motion: false` a map is a picture of about 80 KB, so phones have maps from the start. If SkinHub removes one it answers `bad-message` and draws the rest.
- **The quality is automatic.** `gpu-speed.ts` times a few squares of our own on the graphics card, once per visit (about 40 ms on the RTX 3060; nothing is kept or sent), and `autoQuality` picks the best level that leaves time to spare at that size. If our page then goes under 25 frames a second it steps down, twice at most. Settings can still fix a level. Only the 3060 and a computer without a card were measured; the rest is estimated from them.

## The weapon first, and your own gloves (S26-AP, 2026-12-26)

- **Replaces «The photo first»:** inspecting opens the weapon in 3D, or the view that was open last. The photo is only for items without 3D and for when the viewer fails, so the frame no longer hides behind it. SkinHub gets the visitor's request when they press Inspect; /privacy says so.
- **Gloves and agents:** all of them, or the ones in your inventory. Your gloves go with their own float and pattern. The list comes from the inventory the page already has (`own-items.ts`), is matched by name in this browser and is not sent anywhere; only the chosen pair goes to SkinHub. Choosing closes the panel.

## Faster, and gloves that stay on (S26-AS, 2026-12-26)

- **Replaces «never in the address» (S26-AM):** the first address names the map, the agent and the gloves. Without them SkinHub first downloads its own (Dust II, agent 5036) and then ours. If `hello` reports a problem, the frame loads once more with the skin alone. The background never goes in the address: there it is always the video.
- **Lost gloves:** see S26-AT below.
- **Video off by default,** also on computers, and off once for whoever had it from the old default. It is 2560×1440 and 30 to 60 MB per map. Each map still needs 2 MB of lighting, which we cannot avoid.
- **Lighter automatic quality:** at most «High», now 1.5 on an ordinary screen (it was 2, or 3 in «Ultra»). «Ultra» stays by hand. On a computer it steps down under 40 frames a second, is measured again after a change of map or view, and drops the video first.
- **No `backdrop-filter` over the viewer:** the browser had to blur again on every frame.

## A new agent that waited for a shot (S26-AT, 2026-12-26)

- **What happened:** in first person, SkinHub loads the new agent or gloves, waits for their textures and does not always draw them until something else changes, like a shot. Marc saw it on his phone. Lost gloves (S26-AS) were the same fault.
- **What we do:** after a change of agent or gloves in first person we move the hands a thousandth of a unit and back, several times in 30 s. SkinHub draws what was ready, without loading the view again. It replaces the way out and back of S26-AS.
- **Maps** do not have this fault: they were drawn without a nudge.

## Visitors see the stickers too (S26-AV, 2026-12-27)

- **Replaces «theirs is built from the public name…»:** Marc wants everybody to see the weapon as it is. The inspect link still never leaves for visitors, because it carries the item's number on Steam.
- Instead the API sends `view_code`: the same certificate rebuilt from an allowlist (weapon, finish, rarity, quality, float, pattern, StatTrak, stickers and charm). It leaves out the account, the item's number, the StatTrak count, the name tag, the origin and any field Valve adds later. Everything it says was already public in the listing, except the exact place of each sticker and charm.
- Without a readable certificate, the 3D view is built from the name as before and says what is missing.
- Checked in the real viewer with an invented AK-47 | Neon Rider, four stickers and a charm.
