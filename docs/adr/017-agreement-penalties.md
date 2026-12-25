# ADR-017 — Canceling an agreement and automatic penalties (S25-A)

> **Changed by ADR-019 (S26-K, not deployed yet):** breaking an agreement no longer applies a penalty. It opens a case that a moderator decides. The rules below still say when a case opens and about whom.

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

## Changes in S25-C (2026-12-24)
The local tests with fictional accounts found ways around the penalty and ways to hold someone else's skins:
- An agreement can be reopened only in the first 15 minutes. Later: go ahead, cancel, or close it by mutual consent (ADR-010, no penalty).
- "I have my skins" from one side no longer blocks the other for 48 hours. Canceling first reads both inventories. If the exchange happened, it completes. If any skin has left, it cannot be canceled. Otherwise, one hour after the claim it can: when both reads show every skin still with its owner and the sender made the claim, the sender is penalized; if they cannot be read, nobody is.
- An offer number typed by hand, never seen by an extension, blocks canceling only until the 24 hours are up. Then the recipient cancels without penalty for anyone.
- Asking for closure before the 24 hours are up and closing alone is penalized to whoever asked, not to the sender.
- Penalties survive deleting the account: `penalty_records` keeps the sanction id, its date and an HMAC of the SteamID for 90 days.
- Reminders to the sender 12 and 3 hours before the deadline, and to both when it passes.

## Changes in S26-I (2026-12-24): either trader sends
Marc asked for it after the first real trade: "either of the two, whoever gets there first". Both now get the other's trade offer link, from their own side.
- Until someone opens it on Steam, whoever made the offer still has the 24 hours. Opening it (the button in the trade) takes the job: from then on that trader is "the sender" above. The other can take it back while Steam shows no offer.
- Taking it less than an hour before being canceled for lateness costs nobody. Taking it once the 24 hours are over does not move the blame.
- An offer canceled on Steam counts against whoever had the job when it was seen.
- Changing the agreed offer frees the job.
- If both send it, no skin is lost: they are the same skins, and Steam voids the second offer once the first is accepted.

Still open: a recipient who agrees and then declines on Steam is not penalized, because SkinTandem cannot see whether that offer had the agreed skins. Observations come from the person's own browser and could be forged.
