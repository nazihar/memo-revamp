# Step 3 brought together: log (2026-12-24)

Viewer and marking (items 10, 2) and signatures (item 11's first part, item 12) joined on `updates/step-3-signatures` for one pull
request, on top of step 2. What each group built is in `../../step-3-viewer/log/handoff.md` and `../../signatures/log/handoff.md`.

## Joined
- The memo reader draws the signatures: on the pages of the current version of a submitted memo, and on one page after the last for
  those without a place. The signature takes no pointer events, so the words under it can be selected and a note put over it.
- One request approves: `TaskDecisionRequest` carries the remark, the comments to send and the signature shown. Submitting,
  withdrawing and the rest keep `RemarkRequest`.
- Migrations did not clash: autograph V1, memo V27 and V28, minutes V10, voting V2, beside step 2's memo V26, identity V7, meeting V14.
- The audit catalogue has words for the eight new events (`autograph.*`, `memo.comments.sent`, `memo.marks.changed`,
  `memo.signature_places.updated`, `vote.written_decision.opened`).
- A person's corrected name (item 23) does not change a signature: an approval, a confirmation and a written answer keep the name
  they were signed with.

## Security
Each group's change was reviewed by its builder and then by the other group. Signatures: seven findings, all fixed
(`../../signatures/threat-model.md`). Viewer and marking: one, fixed (`../../step-3-viewer/log/handoff.md`): the same comment sent
twice at once failed as a server error; now it goes once.
