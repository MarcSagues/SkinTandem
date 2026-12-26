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
- **Data:** a map's background is a video of 30 to 60 MB. Phones and people who save data start without one and choose.
- **Left out on purpose:** changing the float, pattern, StatTrak, name or stickers. The dialog shows the skin that is being traded, not another.
- **Agents and gloves** come from `public/assets/viewer-catalog.json`, made by `scripts/update-catalog.mjs`, with Steam's pictures. The choices stay in this browser (`skintandem.viewer3d`).
