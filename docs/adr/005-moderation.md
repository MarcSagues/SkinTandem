# ADR-005 — Reports, disputes and moderation

- **Date:** 2026-12-19
- **Status:** Accepted by Marc for the local MVP (migration 005 approved in chat). Production use still needs the beta gates (legal/privacy review, retention, real authentication).

## Context

PLANNING §1 and §8 require moderation, reports and a dispute mechanism before beta, and AGENTS.md forbids turning user reports into Steam facts or blame. Until now there was no way to flag phishing in chat, a misleading listing or a problem after an agreement.

## Decision

1. **Reports** (`USER`, `MESSAGE`, `LISTING`) are claims for review. The server resolves the reported user (`subject_user_id`); the client never supplies it. Message reports require the reporter to be a participant in that trade (otherwise 404, so existence does not leak). No self-reports; one open report per reporter and target.
2. **Disputes** belong to a trade and open only once both players accepted the same revision (`AGREED` and later states). Only participants can open or see them. The counterparty is notified. **A dispute never changes the trade status, Steam verification, reservations or any public metric.**
3. **Moderators** are a separate grant (`staff_roles`), never derived from SteamID or verified identity. Demo: `mod` / "Morgan (moderator)". A moderator cannot review a case they filed, that is about them, or a dispute on their own trade (enforced in the service and by `CHECK` constraints).
4. **Decisions** require a note. Every decision writes one row to `moderation_actions` (append-only via trigger). A moderator can hide a reported chat message: the row is kept for audit, and clients receive `body: null, hidden: true`. Resolving a report closes every open report on the same target, each with its own audit row and notification.
5. **Privacy:** the reported user is not told who reported them, and the reporter sees only the status, not the moderator's note. Dispute notes go to both participants. Moderators read private chat only through an existing dispute or a message report.
6. **Abuse:** reports and disputes share a `report` limit (10/hour per actor) on top of the general limits.

## Not included (pending)

Sanctions (suspensions, listing removal), appeals, moderator read-access auditing, retention/redaction of reports, multiple moderator levels, and a link to reputation. Reputation may only use verified, attributable events (ADR-001, PLANNING §8), never a report or a dispute on its own.

## Consequences

Migration `005_moderation.sql` adds `staff_roles`, `reports`, `disputes`, `moderation_actions`, `messages.moderation_status` and `notifications.dispute_id`. Existing demo databases get the moderator through `seeds/002_moderation_demo.sql` at startup.
