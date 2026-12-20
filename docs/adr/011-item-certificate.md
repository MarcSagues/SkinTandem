# ADR-011 — Decode the CS2 item certificate Steam already returns (S07-C)

**Status:** accepted by Marc on 2026-12-20 ("Sí, decodifícalo"). Supersedes the "no inspect certificate decoding" line of [ADR-009](009-item-details.md); everything else in ADR-009 still applies.

## Context

Steam's public CS2 inventory (the endpoint approved in ADR-007/009) returns, per exact asset, property 6 "Item Certificate": the hexadecimal that also forms the masked inspect link. Since 2026 that hex carries the item data itself; no Game Coordinator or inspect server is needed. Without it, Doppler and Gamma Doppler phases stayed unknown (0 of 143 items in Marc's staging had `paint_index`), and the optional CS2.SPACE provider would have meant a paid third party.

## Decision

- `packages/steam-adapter/src/certificate.ts` decodes the certificate locally and purely: byte 0 is an XOR key, after XOR the first byte is `0x00`, the last 4 bytes are a trailer, and the rest is a `CEconItemPreviewDataBlock` protobuf. Format as documented by MIT-licensed community libraries (cs2inspect, cs2-masked-inspect); our reader is our own and bounded (hex ≤ 4096, varint ≤ 10 bytes, wire types 0/1/2/5 only, one value per scalar field, ≤ 8 stickers and ≤ 8 charms, seed ≤ 1000, float in 0..1). Malformed input is unknown, never partially trusted. It never throws, fetches or navigates.
- **The trailer is not verified.** It matches the public checksum on library-generated links but not on Steam's certificates (0 of 129 for Marc), so it is treated as opaque. Instead, a decoded value is used only when the certificate **agrees with Steam's separate seed and float for the same asset** (at least one present, all present equal; the float compared as float32). Checked on Marc's inventory: 129 of 129 agree.
- **Phase:** the paint index comes from the certificate and the phase from the finish catalog (`phaseForFinish`). A paint index is kept only if the catalog maps it to a phase for that exact weapon; never from seed or float. It enters through the existing `paintIndex` path with `finish_source='steam'`, so the conflict rules, revisions and exact-phase pricing of ADR-009 are unchanged.
- **Stickers and charms:** the decoder also returns sticker slots, wear, rotation and offsets and the charm offsets. They are not stored yet; S10-F decides whether the positions are reliable enough for the large horizontal view.
- **Privacy:** certificates contain the item id (no account id). Real certificates stay out of Git, tests and logs; tests use synthetic certificates with fictional ids.

## Consequences

- Phase appears after the next **Sync with Steam**, with no new endpoint, key or cost.
- If Valve changes the format, decoding fails closed and the phase goes back to unknown.
- CS2.SPACE stays off; no need to enable it for phases.
