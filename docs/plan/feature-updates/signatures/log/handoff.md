# Signatures group: handoff

Items 11 (first part) and 12, on `updates/step-3-signatures`, from `updates/step-2-memos`. Built as `../plan.md` says (its end lists
where it differs from the boards). No pull request: it goes in with the viewer and marking group.

## What was built, and where
| Part | Web | Backend |
|---|---|---|
| Saved signature | `features/autograph/` on My security, and inside the approve dialogs | module `autograph` |
| Places | `features/memo/signatures/PlacesPage.tsx`, route `/memos/$memoId/signatures` | `memo/internal/signing/` |
| Approving | `features/memo/decide/{use-signing,AddSignature}.tsx` | `MemoTasks.approve`, `MemoApprovals.record` |
| The view | `features/memo/signatures/{SignedDocument,SignatureLayer}.tsx` | `MemoSignatures`, `MemoSignaturesController` |
| Final record | none | `memo/internal/rendition/{RecordSigning,SignatureArt,SignatureRows,DocumentText}.kt` |
| Minutes, extracts | `features/minutes/ApproveDialog.tsx`, `features/resolutions/ResolutionPage.tsx` | `minutes/internal/MinutesSigning.kt` |
| Written decisions | `features/voting/WrittenDecision.tsx` | `voting/internal/WrittenDecisions.kt` |

## Worth knowing
- **Migrations:** `autograph/V1`, `memo/V27`, `minutes/V10`, `voting/V2`. The viewer group has memo V28. Check them against step 2
  before the merge.
- **`signatureId` on a request that signs is what the person was shown, null for none.** If they have a saved signature and the
  request says none, it is refused (409 `SIGNATURE_CHANGED`). Anything that approves through the API must send it.
- **An approval keeps its place** (`place` in its content, beside `signed`), so a carried approval stays where it was seen.
- **`StepProgress` now knows whose approval a carried step stands on**, a delegate's included, and shows the steps before the one a
  `resume` round started at as done (they were shown as still to come).
- **Tests that wait for a document's pages** must run the conversion themselves (`MemoSignaturesIT.signatures`): test contexts share
  the job table, and a job can run in another test's context.

## For the merge with the viewer and marking group
- `DocumentEditorPage.tsx`: keep their `MemoReader`; inside it draw `SignatureLayer` on each page and `AddedSignatures` after the last,
  with `useSignatures(memo)`.
- `signatureId` moves into their `DecisionRequest`; in the decision dialog `{signing.part}` goes after their `SendComments`.
- `DocUse` gained `memo` and `decision`. `inWriting` moved to `voting/ballot.ts`.
- `ar.json`, `openapi.json` and the generated client: as usual, keep the keys of both and generate again.

## Security
The threat model is in `../threat-model.md`, with both reviews' findings and how each was settled.

## Tests
- Server: 4,345 tests of the memo, workflow, minutes, voting, templating, authorization, demo and contract packages pass; so do
  detekt and ktlint.
- Web: all 1,851 unit tests, type check and lint.
- Browser, with the real document server: the whole suite, 483 passed, 145 skipped themselves, 6 failed on one check that expected
  the editor where a memo with signatures shows its pages; the check is corrected.
