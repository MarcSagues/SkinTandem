# ADR-017 — Canceling an agreement and automatic penalties (S25-A)

**Status:** built 2026-12-24 at Marc's request ("after accepting there must be a way to cancel, and some penalty if you accept and do not send it"). Changes ADR-006 ("no automatic penalty table") and ADR-010 (closing always needs the other person or 48 hours) for agreements with no offer on Steam. Needs legal review before large-scale use: these are automatic restrictions.

## Decision
- Either trader can cancel an agreement at once while no offer of it waits on Steam. The reservations are released; nothing is hidden or resynced, because no skin left. With an offer on Steam, it is canceled or declined there first, or closed as in ADR-010.
- Who broke it:
  - Nobody in the first 15 minutes, or when Steam showed the offer declined, expired or countered.
  - The sender, if 24 hours passed with no sign of an offer and the recipient cancels, or if the sender canceled the offer on Steam.
  - Otherwise, whoever cancels.
- Nothing is applied by a timer. Without the extension SkinTandem cannot know whether an offer was sent, so it only acts when the waiting trader cancels.
- Ladder over the last 90 days: warning, 2, 7 and 30 days without trading. At most one per trade. Closing alone after 48 hours (ADR-010) with no sign of an offer counts against the sender too.
- They are ordinary rows in `sanctions` with no issuer (`issued_by` NULL) and the trade: private, never on a profile, with one appeal, and a moderator can lift them. Lifted ones do not count.

## Residual risk
- A recipient could receive the offer, ignore it and say after 24 hours that it never came. The sender's extension leaves a record that prevents it; without it, the sender can appeal. The first time is only a warning.
