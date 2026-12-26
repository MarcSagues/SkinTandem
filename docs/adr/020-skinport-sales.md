# ADR-020 — Median of real Skinport sales

**Status:** built and off (S26-R, 2026-12-25). Turning it on needs Skinport's written permission and Marc's decision. Extends ADR-008 and ADR-012.

## Context
Marc found the estimates too high: the Skinport listing median is what people ask, not what they pay. Skinport publishes completed sales in `GET /v1/sales/history` (https://docs.skinport.com/sales/history), without a key, with 8 requests every 5 minutes shared with `/v1/items`.

## Decision
- `PRICE_SALES=1` makes the worker read both endpoints every 10 minutes (2 of the 40 requests allowed in that time).
- The price is the median of the last 7 days with at least 5 sales; if not, of 30; if not, of 90. With fewer sales, the listing median stays.
- `skinport_catalog.basis` says which one it is, and the source shown with each price says it too.
- If either answer fails, the previous prices stay until they expire. They never jump between the two because of one failed request.
- Skinport documents `version` only as `null` in this endpoint. A Doppler phase without sales of its own keeps its listing median; a generic Doppler sale never prices a phase.

## Before turning it on
1. Skinport's written permission.
2. The terms say prices are "not on completed sales" (`apps/web/app/terms/page.tsx` and `es.tsx`). Change them, with `TERMS_VERSION` and `LEGAL_VERSION`: everybody is asked to accept again.
3. `PRICE_SALES=1` in the private environment and restart `pricing`. To go back, empty it: the next read replaces everything with listing medians.
4. Saved skins (S26-Q) may tell some people that a price dropped, once.

## Not checked
The real endpoint: this environment cannot reach it. The code follows its documentation.
