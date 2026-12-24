# Memos group: handoff

Items 27, 13, 1, 26, 29, 28, 3 and 25, on `updates/step-2-memos`, which already holds the shared look and the sidebar
(`82d8528e`). Built as `../plan.md` says; the differences are below. No pull request: the lead opens one for step 2.

## What was built, and where
| Item | Web | Backend |
|---|---|---|
| 27 | `components/page/FilesUpload.tsx` and its queue: memo attachments (50), note files (5), agenda papers (20), action evidence (10) | none |
| 13 | `memo/submit/*` (`useSubmitCheck`, `SubmitProblems`), `memo/draft/AttachmentsStep.tsx`; Submit and Resubmit alike | `GET /memos/{id}/submit-check` |
| 1 | the document step's "Write it in the browser" | `POST /memos/{id}/document/blank` |
| 26 | `memo/page/CopyMemoDialog.tsx`, `memo/draft/CopiedFrom.tsx` | `POST /memos/{id}/copy` |
| 29 | Drafts tab `?show=discarded`, `memo/page/use-restore.ts` (list, page and Undo) | `POST /memos/{id}/restore`, view `DISCARDED` |
| 28 | `memo/find/FindMemo.tsx`, in memo links and committee actions | `POST /search/memos` |
| 3 | one "Verify approval records" on the note sheet and on approved minutes | the three checks need `audit.read` |
| 25 | `memo/progress/ReminderPart.tsx`, the timeline's reminder lines, the type's time limit | `POST /memos/{id}/remind`, `stepDueDays` |

## Worth knowing
- **Migration:** `V26__reminders_and_step_days.sql`. Renumber it when the step 2 branches meet, if another took 26.
- **History:** the memo's page has no History tab while it is in review or ended, so reminders show on the steps' timeline
  (under the step the memo waited at) as well as in the History tab where there is one.
- **Submit pressed early:** every step still to do says what it needs at once, and the first takes the focus.
- **Approval checks:** the tenant administrator holds `audit.read`, so they see "Verify approval records" too, not only the
  auditor role. The authorization tables (`p3-e03-templates.yaml`, `p4-e06-minutes.yaml`) say so.
- **The smoke stack has no document server**, so item 1's journey skips itself there and runs nightly and on dev; what the
  smoke stack checks is that the draft then offers the upload only.
- `--tests '*Authz*'` does not match `AuthorizationMatrixTest`; name it when a permission changes.
- A window dragged across the phone width while a dialog of More options is open closes the inner dialog (as before).

## Tests
RESULTS

## For the other step 2 groups
- Files: use `FilesUpload` (a list of files) and `FileUpload` (one file); don't build a third.
- Choosing a memo: use `FindMemo`, with `action` for the button each row has.
