# ADR-021 — SkinHub's 3D viewer in the inspect dialog (S26-AL)

**Status:** built 2026-12-26 at Marc's request. SkinHub told him that the embed is free, also on commercial sites, and keeps its logo in the frame (https://skinhub.gg/docs/embed).

- **A plain iframe, no new dependency.** Their React package wraps the same frame; we need one address and three messages.
- **Which item:** with an inspect link, its certificate (`i`). Visitors never get the link (docs/api.md), so theirs is built from the public name, finish, float and pattern, and the dialog says that stickers and charm are missing.
- **Never another skin:** when SkinHub cannot read an item it draws an AK-47 and names the problem in `hello`. Any problem, an error, 15 s without `hello` or 60 s without `ready` goes back to the photo. A Doppler without its finish number, and a vanilla knife without its link, stay as a photo.
- **Limits:** the CSP frames `https://skinhub.gg` only. The sandbox does not let it navigate our tab. Messages count only from that origin and that window.
- **Privacy:** it loads only when someone presses Inspect. SkinHub gets their IP address, browser and our origin, and the item. The certificate includes the item's number on Steam, not the account. /privacy says so. We have no contract with SkinHub.
- **Not theirs:** if SkinHub closes or changes, inspecting works as before, with the photo.
