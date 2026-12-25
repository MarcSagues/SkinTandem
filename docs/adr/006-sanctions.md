# ADR-006 — Sanctions and appeals

> **Changed by ADR-019 (S26-K, not deployed yet):** point 1 holds again: no sanction is issued without a moderator (ADR-017 had made an exception). Closed cases are deleted after 90 days. With a single moderator, the issuer also decides the appeal.

- **Date:** 2026-12-19
- **Status:** Accepted for the local MVP. Marc asked to continue with sanctions without fixing a penalty policy, so the mechanism leaves the choice to the moderator and ships with conservative limits. A written penalty policy and a legal review are required before public beta.

## Decision

1. **Moderator chooses, case by case.** No automatic penalty table and no automatic escalation. Three kinds:
   - `WARNING`: notice only, no restriction.
   - `LISTING_REMOVED`: closes one specific active listing of that user (same effect as the owner hiding it).
   - `RESTRICTED`: temporary, **1–90 days** (`CHECK` in the database). No permanent bans in the MVP.
2. **What a restriction blocks:** new offers, counters, acceptances, listings, requests, reactivating requests and chat. Others cannot open or accept deals with that user either (`409 COUNTERPARTY_RESTRICTED`, no reason given). Their listings and community requests disappear from the market while it lasts. **Still allowed:** reading, declining, withdrawing, hiding listings, linking an already agreed Steam offer, reporting and appealing. It ends at `ends_at` according to the database clock, with no scheduled job.
3. **Each sanction requires a note** that the user sees. It can be linked to a report (which must be about that user; the open report and its duplicates are closed as `ACTIONED`) or to a dispute (the user must be a participant). A moderator cannot sanction themselves, act on a report they filed, or act on a dispute they are part of.
4. **One active restriction per user.** To change it, revoke it first. Issuing a sanction locks the user row, so two concurrent restrictions cannot both succeed (PostgreSQL test).
5. **Appeals:** one per sanction, decided by **a moderator other than the issuer** (service check + database trigger). Accepting the appeal lifts the sanction. While an appeal is open, the sanction cannot be revoked directly.
6. **Privacy and reputation:** sanctions are private moderation records. They do not appear on public profiles, do not affect metrics, and are never derived from a report or dispute alone (ADR-001, ADR-005).
7. **Audit:** `SANCTION_ISSUED`, `SANCTION_REVOKED`, `APPEAL_UPHELD` and `APPEAL_REVOKED` go to `moderation_actions` (append-only). Migration 006 extends that table's constraints.

## Pending before public beta

A written penalty policy and appeal deadlines, legal review of restrictions, retention of sanctions and appeals, sanctions on accounts tied to the same Steam identity (needs real login), suspending sessions, and notifying counterparties of open trades.

## Consequences

`006_sanctions.sql` adds `sanctions`, `appeals` (with the second-reviewer trigger), new columns and constraints on `moderation_actions`, and `notifications.sanction_id`. Second demo moderator `mod2` / "Riley (moderator)" in `seeds/003_second_moderator_demo.sql`.
