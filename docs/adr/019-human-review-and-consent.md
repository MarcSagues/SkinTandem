# ADR-019 — Human review, consent and Steam only on request (S26-K)

**Status:** built 2026-12-24 at Marc's request, after an outside legal review of the terms. Not deployed. Replaces the automatic penalties of ADR-017 and the background reading of ADR-016. It does not replace advice from a lawyer.

## Decision
- **No penalty without a person.** Breaking an agreement opens a private case (`agreement_cases`), never a sanction.
  - The rules of ADR-017 still say when, and who is asked about it.
  - The trader is told and has 24 hours to explain. A moderator outside the trade can confirm only after the explanation or those 24 hours, always with a reason.
  - Confirming issues the same ladder as before (warning, 2, 7 and 30 days over the last 90) with the moderator as issuer. The appeal goes to another moderator if there is one outside the case; if not, the same one decides it again.
  - Closing it has no consequences. Undecided after 30 days, it closes by itself, with none.
  - Cases that wait for a decision for over a day alert the moderators, like reports.
- **Sanctions already applied by the system** and never reviewed become cases (migration 034). Reviewed or lifted ones stay.
- **The extension never goes to Steam on its own** (0.6.0). It acts on a button: "Open trade offer on Steam" in SkinTandem, which also adds the agreed items (since 0.7.0, S26-AX; before, a second button in Steam's window), and "Check on Steam" in the trade, which looks once. It still notes the state of the agreed offers when the person opens their own trade offers page. Every 15 minutes it asks SkinTandem, not Steam. The API stops giving trades to look at unless the request comes from a press (`/extension/watch?look=1`), so installed 0.5 versions stop reading Steam too.
- **Everywhere it is offered, it says that Valve has not authorised it** and that the same can be done by hand.
- **18 or over, and terms accepted** before writing anything in Steam mode (`TermsGuard`). The version and date are kept (`users.terms_version`, `terms_accepted_at`), not the age or a birth date. Changing `TERMS_VERSION` asks everybody again. Until then a person can still read, decline, withdraw, download their data, appeal, leave and delete the account.
- **Traders is opt-in.** Everyone starts out of it, including whoever was in. Changed by S26-AW (Marc, 2026-12-27): whoever has skins on the Market is in, unless they turn it off. Since S26-AY it shows and counts only the skins they list, already public on the Market, never the whole inventory. The basis is legitimate interest instead of consent; the listing window, Settings and the privacy page say so.
- **"Remember me" is a choice.** Without it, the cookie goes when the browser closes, 7 days at most. With it, 180 days (30 until S26-AJ).
- **Closed cases are deleted after 90 days** (reports, disputes, sanctions, appeals, agreement cases, their notices and log lines). The append-only log accepts deletions only from that job.

## Consequences
- Somebody has to review. Marc is the only moderator (2026-12-25), so he also decides the appeals against his own decisions. The rule of two in ADR-006 comes back by itself with a second moderator.
- **Reserve moderator** (`staff_roles.role='reserve'`, Marc 2026-12-25): sees and decides only the reports, disputes, broken agreements, sanctions and appeals that every moderator is part of. Nothing else is listed, opened or decided for them, and they get no system alerts or launch figures. They are notified when a case of theirs arrives.
- Nobody decides on their own case. If the reserve is part of it too, or there is no reserve, a broken agreement closes after 30 days with no consequences and a report or dispute waits.
- A trade done on Steam is noticed when somebody presses "Check on Steam" or says "I have my skins", not by itself.
- The Traders page starts empty.
- Existing users see the 18+ screen on their next visit. In the iPhone app, they have to tick "Remember me" to stay signed in.
- Deleting the account drops its open cases. Only confirmed breaches leave the 90-day record of ADR-017.

## Still open
- Valve has not authorised the extension or the reading of public inventories. Pressing a button lowers the risk; it does not remove it.
- The age is what the person says. There is no check.
