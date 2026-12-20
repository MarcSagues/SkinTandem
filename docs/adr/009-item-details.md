# ADR-009 — Exact per-asset float, pattern and phase (0.13)

**Status:** implementation and synthetic validation; real responses not validated. The "no inspect certificate decoding" line is superseded by [ADR-011](011-item-certificate.md). New network provider stays disabled pending separate operator approval.

## Direct source

The previously approved Steam public CS2 inventory endpoint may return optional `asset_properties` scoped to exact asset IDs, including property 1 (paint seed), 2 (float), and 6 (inspect certificate). This is a community-documented response shape, not a guaranteed Valve API contract. No additional Steam endpoint, authentication, inspect certificate decoding, or Game Coordinator request is introduced. If absent or invalid, these values are unknown. Scope by app 730, context 2, exact canonical asset ID; reject duplicates, invalid bounds and exterior-inconsistent floats. Only use the exact Steam CS2 preview link template and bounded hexadecimal certificate; no automatic navigation.

## Optional phase source

The [CS2.SPACE developer inventory API](https://cs2.space/docs/cs2-inventory) describes inventory metadata keyed by SteamID and asset ID, including paint index, phase, float and seed. It may require a paid operator plan. We have neither subscribed nor contacted it. The adapter is off by default, enabled only in Steam mode by operator config after terms, cost, data-use/privacy and actual response review, and called only through the user's explicit phase lookup button. Only the player's public SteamID and the operator's provider key are sent; no player credentials, trade URL, session, or Steam API key.

Fixed HTTPS host, GET, no redirects, 15-second abort and 16 MiB streaming cap. One page of up to 1,000 entries, partial enrichment never proves inventory completeness. Require exact identity, market hash (including wear and variants), quantity 1 and non-stale response with valid timestamp within 30 minutes. Missing/null timestamp is rejected; actual provider cache behavior still needs validation. Reject conflicting direct float/seed and duplicate rows. Known Doppler/Gamma phase must agree with its paint index and weapon family; ID mapping cross-checks community catalogs ([CS2.sh](https://cs2.sh/guides/doppler-phase-paint-index), [CS2Police](https://cs2police.com/cs2-doppler-phase-checker)). Missing/unsupported future kits stay unknown. Pattern seed is not paint index or phase. No provider prices consumed.

DB-wide quota gate (60 seconds / 30-second fenced lease / 429 backoff) protects shared credits. No retry on user's request. If optional enrichment fails, the valid primary inventory still commits. Neither source supplies custody, offer-state evidence, or a reversal attribution.

## Storage and UX

Migration 011 stores float as double precision, paint seed/index, per-field source/time, safe inspect link; previous verified immutable observations can survive later omitted metadata on the same asset, but contradictory Steam observations fail closed, and direct Steam wins over conflicting third-party observations. Revisions snapshot exact metadata and own price provenance. UI displays float to eight decimals (scientific notation for very small nonzero values), pattern, phase or unknown, and only validated inspect links. Pricing continues to require exact phase + market hash, never generic Doppler fallback. Float/pattern/sticker premiums remain unpriced. Old revisions do not inherit later discoveries.

## Follow-up

Validate both response formats in an authorized controlled deployment and inspect known regular and special finishes. Review provider terms/keys, explicit consent wording and credits before enabling. Test PostgreSQL and browser separately. No automatic offer action or Steam result observation.
