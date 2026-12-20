# ADR-010 — Explicit closure when Steam status cannot be verified (0.14)

**Status:** MVP implementation; 48-hour fallback is a product/engineering default pending Marc's review. No new Steam permissions or live access.

## Context

The [Steamworks IEconService documentation](https://partner.steamgames.com/doc/webapi/IEconService?l=english) lists a user authentication key for trade offer/history reads. [OpenID authentication](https://partner.steamgames.com/doc/features/auth?l=english) identifies the player but is not delegated access to private offer status. Reviewed 2026-12-20. ADR-001 still prohibits collecting player credentials/API keys, impersonating a player or inventing evidence. Without an authorized source, a completed, canceled, declined, or never-sent external offer can leave a local agreement reserved indefinitely. None of those Steam outcomes can be inferred from silence, elapsed time, self-attestation or inventory changes.

## Decision

- Either participant may ask to close an **AGREED** or **PENDING_ON_STEAM** trade that has no verified Steam evidence. They explicitly attest they checked Steam and no offer remains open (finished, canceled or never sent). This is only a participant report, **not** evidence of any Steam outcome.
- The request remains attached to the same frozen revision. Both players get an audit event and notification. Reservations remain. New handoff URLs, reopen and report-ID actions in SkinTandem are blocked until the request is withdrawn or resolved. After an offer ID has already been reported, no new-offer URL is returned.
- The other participant can confirm local closure immediately with the same explicit attestation. If they do not respond, the requester can explicitly confirm again once 48 hours have elapsed from the persisted server timestamp. No background timer closes agreements, no automatic Steam calls and no automated attribution.
- The requester alone may withdraw their request before closure, returning to the same agreement. The counterparty may decline to confirm, discuss in chat or open a dispute. Disputes are not evidence and do not automatically block or resolve closure. Restrictions do not block winding down an existing trade.
- Closure is atomic, optimistic-versioned, participant-scoped and idempotent under repeated/stale requests. State is `CLOSED_UNVERIFIED`; the original revision, reported Steam offer ID and its REPORTED provenance remain. Append-only events distinguish requests, withdrawals, bilateral closure and requester-after-wait closure and carry the participant attestation. There is no verified Steam outcome, successful-trade count, decline/reversal attribution, or reputation penalty.
- Close releases only platform reservations. Both real inventories need a complete successful manual sync, because an offer may have completed or been canceled. Agreed real items are hidden and their listings closed; never auto-relist, even after they return. Invalidate existing sync leases so a response started before closure cannot republish the old snapshot. Preserve 429 backoff. Fictional demo items may be offered again without any Steam interaction. Verified transfer/terminal observation uses the same inventory invalidation fence.
- A correlated authorized observation arriving while a request is open takes precedence under the existing trade write gate: clears the closure request and follows the verified state machine. Already verified pending, protected, mismatch, final and reversed states cannot be closed by this mechanism. Already locally closed trades stay terminal; late evidence would require a separately designed review process, not silent reopening.

## Residual risk

SkinTandem cannot cancel an external offer or stop an already-open Steam tab. A dishonest user can misreport that no offer remains open; a new public inventory snapshot indicates current possession only, not whether an external pending offer could execute later. The UI explicitly warns users to check/resolve any outstanding Steam offers first. This fallback does not substitute for authorized offer verification. 48 hours is a configurable-in-code initial policy, not a Steam deadline or guarantee. After closure use a new negotiation; never auto-reactivate superseded offers.

## Implementation and verification

Migration 012 adds paired requester/time constraints and a refresh-required result. Domain checks role/state/version and server time. REST request/confirm require literal true attestation; withdraw requires version. Both clients see the closure badge and relevant action tab. Backend checks all authorization independently of UI. Tests cover request/withdraw, counterpart confirmation, timeout boundary, stale versions, nonparticipant, verified observation, unique notification, preserved offer provenance, inventory sync fencing and reuse after a valid later refresh.
