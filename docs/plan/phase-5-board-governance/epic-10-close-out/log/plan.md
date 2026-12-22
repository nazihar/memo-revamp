# E10 Close-out — plan log

Written 2026-12-22 on `phase5/close` (from `master` 10daa473). The plan gate is delegated (Phase 5 Q1). The lead decides everything here except the questions below, which need the owner. Nothing is built yet.

## Questions for the owner

1. **Q1 — Names in other scripts on the watermark** (open since E02 T1). A name in Arabic or Bengali script prints as "?" in the mark on every page. The copy code still identifies the copy.
   - Options:
     - (a) **Fall back:** when a name has characters the font cannot draw, print the person's Latin name from the directory, or their sign-in name.
     - (b) **Draw the script:** bundle Noto Sans Arabic and Bengali (OFL, like Noto Sans today). Shape each name with Java's text layout and draw it as outlines, once per copy. This also closes half of L3: the name can no longer be found as text. About one builder session, and larger copies.
     - (c) Leave it as is.
   - **Recommendation: (a) now**, since Phase 5 is English only (A6). (b) comes when a client's directory holds names in another script.
2. **Q2 — Review rooms (E09) in this phase.** The backend is built (T2–T5). The screens wait for your review of the room boards (R1–R6, `NOTES.md` "Review rooms (Phase 5 E09)", with Q5 on who sees others' sign-offs).
   - Options:
     - (a) Review the boards now. The rooms' screens and close are built beside E10's first two sessions, and rooms join the walk, the demo and the pen-test scope.
     - (b) Close Phase 5 without rooms and carry them to the next phase.
   - **Recommendation: (a).** Rooms are in the phase's scope, and the review is one short sitting.
3. **Q3 — The screen-reader pass by a person.** Every epic carried it here (viewer, notes, voting, signing, live follow, director mode).
   - Options:
     - (a) You do a 15-minute pass with NVDA during the walk, from a short script;
     - (b) The agent records its keyboard pass plus checks of the accessibility tree, and a pass by an assistive-technology user is carried, as in Phase 4.
   - **Recommendation: (b)**, unless you are comfortable with NVDA.
4. **Q4 — The walk on dev, with the reader check** (about 60 minutes, design §5). You walk the board cycle on dev. That is the evidence for exit criterion 1 under A1.
   - On your own computer, you check the signed PDF in Acrobat and Edge before and after trusting the test root, then remove the root. This closes E06's reader criterion.
   - You also decide the director frame's width and the 12 px phone labels.
   - **Recommendation:** yes, once E10's second session is done (about two days after the lanes merge). Please say when suits you.

The independent security review needs no question: Q2 of the overview chose (b), one external test before the first client goes live. E10 writes the scope, and the criterion is carried. **M3 is declared with it carried**, as M1 and M2 were.

## Lead decisions taken in the plan (change if wrong)
- **The representative board (C2):** no new seed. The BOD exists with the Board type and E05's circulations. The book with history is the BRC's seeded Quarterly risk review.
- **L2, L3, L7 and voting I1–I4** are recorded as known and accepted in the pen-test scope, not built. L3's interleaving and outlines come with Q1 (b) if it is chosen.
- **Director places beyond Home** get no baselines (E08's decision stands).
- **The retention purge of notes and books** stays with Phase 7's retention, per the runbook's order.

## Owner's answers and lead decisions (2026-12-22)

- **Q1, names in other scripts on the watermark: (a), decided by the owner** as recommended. The mark prints the person's name in Latin script when it has one, else their sign-in name (the email's local part), never "?". Built in T3 (C11).
- **Q3, the screen-reader pass: (b), decided by the owner** as recommended. The agent records its keyboard pass and the ARIA snapshots (T4); a pass with a screen reader by a person is **carried** to a later phase (see "Carried" below).
- **Q4, the walk: one walk.** First split in two by the owner; then, 2026-12-22, **one walk of about 60 minutes at the end** (the book, voting, signatures, live and director mode, review rooms and the close, the reader check included), with `demo.md` as the phase's single walk script.
- **Q2, rooms:** the lead decided that **rooms (E09) and the close ship as one PR**. `phase5/rooms` is merged into `phase5/close` when its screens are done, and the lane's single PR carries both. This replaces "rooms join when they merge".
- **The lead's order (2026-12-22):** T3 and T5 start before the entry condition, on a branch brought up to `origin/phase5/director` (25bc2821: `master` with #409, voting part 2 (#410, open) and director E08 (#411, open)). T1, T2, T4 and T6 wait until everything is merged.

## Carried (so far)

- The independent security review (overview Q2 (b)): one external test before the first client goes live.
- A screen-reader pass by a person (Q3 (b)).
