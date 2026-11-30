# E05 Memo pages — tasks

Each task is one PR. Sizes: S up to 2 days, M up to a week, L up to two weeks. Main files are under `web/src/` or `backend/src/main/kotlin/com/memo/` unless the path says otherwise; tests sit beside them. The files several tasks touch, and how to merge them, are in `design.md §18`.

**Every E05 worktree branches from the plan commit on `redesign/e05-plan`.** The plan docs then ride in whichever PR merges first, nominally T7 (the owner's rule, 2026-11-29). The other PRs drop the identical commit when they merge `master`.

| # | Task | Size | Group | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **Last seen and the visit** (backend, NOTES 10, ADR-0073).<br>• `memo_last_seen` (RLS forced, fillfactor 80) and `memo.news_at`, nullable with no backfill.<br>• `MemoNews.touch` in each news kind's transaction, which also sets the actor's own `seen_at`.<br>• `POST /memos/{id}/visits` → `MemoVisitView` (previous visit, changes by others since).<br>• Contract and client regenerated | L | A | — | `resources/db/migration/memo/V21__last_seen.sql`; new `memo/internal/MemoVisits.kt`, `MemoVisitsController.kt`, `MemoNews.kt`; one call each in `MemoStore.kt` (`applyWorkflow`), `MemoNotes.kt`, `MemoAttachments.kt` (listener), `MemoDocuments.kt` (listener), `MemoClosing.kt`; `workflow/WorkflowQueries.kt` (actions after a time, read only); tests `MemoVisitIT`, `MemoNewsPropertyTest`, `MemoLastSeenCrossTenantIT`, `MemoVisitPerformanceIT` (load); `docs/adr/0073-…` |
| T2 | **Unread on My tasks and Watching** (backend, NOTES 11).<br>• `InboxItem.unread`, `WatchingItem.unread`, computed in the summaries query (a LEFT JOIN on `memo_last_seen`'s PK), on `GET /inbox/tasks`, E04's `POST /inbox/tasks/query` and `GET /inbox/watching` | S | A2 | T1; **E04 T1 and T2** merged (same files) | `memo/internal/MemoListStore.kt` (summaries), `MemoInbox.kt`, E04's `InboxQuery.kt`, `MemoWatches.kt`, `MemoWatchStore.kt`, `workflow/internal/TaskQueryStore.kt` (only if the item is built there); tests `MemoUnreadIT`, `MemoPerformanceIT` (inbox and watching with seen rows) |
| T3 | **Route progress** (backend, X4).<br>• `MemoView.progress` (`StepProgressView`: state, outcome, who, when, due, since, committee step) from the published `WorkflowQueries.progress(instanceId)`.<br>• The planned route for drafts and discarded memos | M | A | — | `workflow/WorkflowQueries.kt`, new `workflow/internal/StepProgressStore.kt`, new `memo/internal/MemoProgress.kt`, `memo/internal/MemoViews.kt` (one field); tests `MemoProgressIT` (every state of design §6), `ApplicationModulesTest` |
| T4 | **Counts and dates** (backend, X7).<br>• `MemoView.counts` (notes, noteRounds, attachments, links), `submittedAt`, `endedAt`.<br>• `AttachmentView.addedAt` | S | A | — | new `memo/internal/MemoCounts.kt`, `memo/internal/MemoViews.kt` (fields), `MemoAttachments.kt` (view); tests `MemoCountsIT` (counts equal the lists' lengths, restricted included) |
| T5 | **A follow-up memo on create** (backend, X5).<br>• `MemoRequest.followsUpId`: the draft and its FOLLOWS_UP link in one transaction; readable, numbered targets only, never DRAFT or DISCARDED; not found and unreadable give one answer | S | A | — | `memo/internal/MemoControllers.kt` (`MemoRequest`), the drafts service (`MemoDrafts.create`), `memo/internal/MemoLinks.kt` (an in-transaction add); tests `MemoFollowUpIT` (audit `memo.created` and `memo.link.added` in one transaction, the refusals, a second tenant) |
| T6 | **Who the DoA still needs** (backend, X6).<br>• `DoaPreviewGroupView.members` and `DoaSimulationGroup.members` (kind, id, title, holder, onRoute) from `DoaMatcher` | S | A | — | `workflow/internal/DoaMatcher.kt`, `memo/internal/MemoDoaController.kt`, `workflow/internal/DoaAdminController.kt` (field only); tests `MemoDoaPreviewIT`, `DoaSimulationIT` |
| T7 | **The page frame** (web).<br>• `MemoPage` chooses the read page, the draft page or the imported page.<br>• `page/MemoReadPage` with its slots; `pageModel` (design §3).<br>• `MemoHeader` (back link from `from`, reference line, Watch, Edit details, More options with Claim, Release and Raise classification).<br>• The five tabs in the address, the right column, the phone column and pills.<br>• `PageSkeleton`, `pageStateFor` and `MissingState`.<br>• The `memoPage` catalogue part; `features/memo/index.ts` (`useMemoView`, `MemoHeader`).<br>• Today's sections moved into tabs as they are; `e2e/smoke/memo-page.spec.ts`.<br>• **The plan docs** | M | B | — | `features/memo/MemoPage.tsx`, new `features/memo/page/{MemoReadPage,MemoHeader,MemoTabs,MemoAside,memo-page-state.ts,page-messages.ts}.tsx`, `features/memo/index.ts`, `routes/_shell/_signedIn/memos.$memoId.tsx` (`tab`, `from`; `staticData.back` removed), `i18n/catalogue-parts.json`, `e2e/smoke/memo-page.spec.ts`; the specs whose sections move (`memo`, `notes`, `attachments`); this folder |
| T8 | **Decision dialogs on the engine** (web).<br>• `decide/DecisionDialog` on `FormDialog form` for the 18 kinds (design §7): remark rules, rich remark through `field.CustomField`, targets, the key per open reused through step-up, refusals in "Not done".<br>• `ActionDialog` removed; `MemoPage` opens the new one | M | B | — | new `features/memo/decide/{DecisionDialog.tsx,decision-kinds.ts,RemarkField.tsx,decide-messages.ts,decide.test.tsx}`, `features/memo/ActionDialog.tsx` (removed), `features/memo/MemoPage.tsx` (one line), `memo.test.tsx` (its dialog tests move); e2e `memo`, `workflow` (dialog labels) |
| T9 | **Step-up and the document page** (web).<br>• StepUp: "Checking…" with the field locked, "Too many attempts" as an alert in the dialog, the wrong code kept.<br>• The document page as the board: BackLink, version Combobox, Compare, Done, the save note, the failed state | S | B | — | `features/auth/StepUpDialog.tsx`, `features/auth/auth-flows.test.tsx`, `features/memo/DocumentEditorPage.tsx`, `routes/_shell/_signedIn/memos.$memoId_.document.tsx`, `memo-documents.test.tsx`; e2e `document-editing` |
| T10 | **New memo and Edit details** (web).<br>• `NewMemoPage` on `FormPage` (760 px, the type chooser, classification Select, the type's fields, "From draft to decision").<br>• `?followsUp=` with its banner, the type preselected and `followsUpId`; `StartFollowUp` (the link the outcome cards place).<br>• `EditMemoDialog` on `FormDialog form` as a side sheet | M | B | T5 (for the follow-up; the rest can land first) | `features/memo/NewMemoPage.tsx`, `EditMemoDialog.tsx`, `MemoFields.tsx`, new `features/memo/create/{StartFollowUp.tsx,create-messages.ts}`, `routes/_shell/_signedIn/memos.new.tsx` (`followsUp`), `memo-create.test.tsx`; `MemoTypeChooser.tsx` and `MetadataFields.tsx` keep their props (other features use them); e2e `memo-types`, `templates`, `authority` (create steps) |
| T11 | **Right column: the cards and the approvers** (web).<br>• Your decision (buttons from `allowedActions`, "⋯" with the hand-ons, Declare an interest, blocked and shared lines), Your opinion / answer, Waiting for approval (Recall, Withdraw), Back with you (changed since return, Resubmit, Withdraw), Approvals (stamps), Stopped at step N.<br>• `RouteProgress` from `progress`, with the meeting date from the forum submissions; Committees restyled.<br>• The phone decision bar.<br>• **`DecisionBar`** exported (`onDecided`, `hideNextTask`) for E04's reading pane | L | C | T7, T8, T3, T4 | new `features/memo/aside/{DecisionCard,DecisionBar,OpinionCard,WaitingCard,BackWithYouCard,ApprovalsCard,RouteProgress,aside-messages.ts}.tsx`, `MemoCommittees.tsx`, `page/MemoReadPage.tsx` (its slots), `features/memo/index.ts` (one line), `e2e/cycle.ts` (`memoAction`); e2e `memo`, `workflow`, `builder`, `authority`, `inbox-team`, `committee-escalation` |
| T12 | **Overview by state** (web).<br>• `OutcomeBar` (design §3 sentences, step N of M from `progress`).<br>• The lead cards: What to change, Reason for …, Trying again with `StartFollowUp`, If you still need it, Closing remark, Final decision, the question.<br>• The document card (returned: changed since return, edit, upload, compare with the returned version); Details; Latest note; `FinalRecord` restyled with its versions | M | C | T7, T3, T4, T10 | new `features/memo/overview/{OutcomeBar,LeadCard,DocumentCard,LatestNote,FinalDecision,overview-messages.ts}.tsx`, `FinalRecord.tsx`, `MemoDetails.tsx`, `page/MemoReadPage.tsx` (its slots), `final-record.test.tsx`; e2e `final-record`, `memo` (status lines) |
| T13 | **Next task** (web).<br>• "{n} of {m} in My tasks" with previous and next, J and K, from E04's `useMyTasksQueue`.<br>• "Open my next task after this" in the dialogs that leave the task, `useNextTaskChoice` on `PREFERENCE_KEYS.nextTask`.<br>• The toasts (next opened, or "Open next task" / "Back to Inbox"), the last task.<br>• Back to where the reader came from without a queue | M | C | T7, T8; **E04 T5 and T6** (`nextTask`, `queue.ts`) | new `features/memo/next/{QueuePosition.tsx,useNextTask.ts,useTaskKeys.ts,next-messages.ts}`, `decide/DecisionDialog.tsx` (the `nextTask` prop), `page/MemoHeader.tsx` (the queue slot); e2e new `next-task.spec.ts` |
| T14 | **Since you last looked and New tags** (web).<br>• `useVisit` (one visit per mount, kept for the visit, lists invalidated after).<br>• `SinceCard` (design §9.2; `firstTime` for the pane), exported.<br>• `newSince` on the note sheet; a failed visit shows nothing | S | C | T7, T1 | new `features/memo/since/{SinceCard.tsx,useVisit.ts,since-messages.ts,since.test.tsx}`, `notes/NoteSheet.tsx` (the prop), `page/MemoReadPage.tsx` (its slot), `features/memo/index.ts` (one line); e2e new `since.spec.ts` |
| T15 | **People with access, co-authors, interests** (web).<br>• People with access grouped Authors, Copies, Shared with (D9); Copy to on `FormDialog form`; Copies and receipts as a `DataTable`.<br>• Co-authors and Declared interests as lists with their add dialogs | M | C | T7 | `features/memo/MemoAccess.tsx` → `aside/{PeopleWithAccess,CopyToDialog,ReceiptsDialog}.tsx`, `MemoCoauthors.tsx`, `MemoInterests.tsx`, `access.test.tsx`; e2e `access-and-copies`, `attachments` (co-author steps), `final-record` (Share steps) |
| T16 | **The note sheet** (web).<br>• Rounds and their hints, the read-only line, the authenticated approval with Check, corrections.<br>• `WriteNoteDialog` on `FormDialog form`, keeping the autosave, mentions, files and Share and mention; the Correct dialog | M | C | T7 | `notes/NoteSheet.tsx`, `notes/WriteNoteDialog.tsx`, `notes/NoteRender.tsx`, `notes/notes.test.tsx`; e2e `notes`, `search` (its note steps) |
| T17 | **Attachments, linked memos, history, previews, counts** (web).<br>• The Attachments tab (classification Select, upload progress, restricted rows); file preview states; Compare restyled.<br>• Linked memos with "Link a memo" in a dialog; Linked from.<br>• The new History tab.<br>• Tab counts and empty texts; the phone rows with their summaries | M | C | T7, T4 | `MemoAttachments.tsx`, `MemoLinks.tsx`, new `features/memo/MemoHistory.tsx`, `FilePreviewDialog.tsx` (props kept), `CompareVersions.tsx`, `page/MemoTabs.tsx` (counts, phone rows), `memo-documents.test.tsx`; e2e `attachments` |
| T18 | **The draft page** (web).<br>• Stacked sections: Document (template or upload), Approvers (`RouteEditor` on the kit, Add approver menu, unsaved bar, Who approves this?, "Add {position}" from X6), Details with "Needed before you submit", the optional parts' rows.<br>• The readiness checklist; Submit (enabled, focus to the list) and Discard | L | C | T7, T8, T6 | new `features/memo/draft/{DraftPage,DocumentSection,ApproversSection,DetailsSection,DraftExtras,ReadinessChecklist,draft-messages.ts}.tsx`, `RouteEditor.tsx`, `DoaPreviewDialog.tsx`, `route-entry.ts`, `MemoPage.tsx` (one line); e2e `memo`, `builder`, `authority`, `memo-types`, `committee-escalation` (create and submit steps), `e2e/cycle.ts` helpers `uploadDocument`, `routeTo` (only if their labels change) |
| T19 | **The imported memo** (web).<br>• On the read page's parts: the neutral bar, the four tabs, Legacy details with corrections, Original documents, the legacy approvals, the record and access in the right column; Raise classification in More options | M | C | T7 | `features/memo/ImportedMemo.tsx` (split into `imported/*`), `legacy-messages.ts`, `imported-memo.test.tsx`, `MemoPage.tsx` (one line); e2e `legacy-import` |
| T20 | **Close.**<br>• Visual baselines re-rendered (mode `all`); the full e2e suite green in CI and against dev; the `load` stage and the nightly green on `master`; the bundle within P5.<br>• `memo-page.spec` at 390, 800, 1280 and 1440 px in light, dark and Arabic; the keyboard and 400 % reflow pass over every memo page.<br>• D8, D9, D13 and D14 fixed in the boards and Rules (D15 is an app change, T7); IMPROVEMENTS 1–3 "Built".<br>• Unused `memo.*` messages removed; `components/README.md` ("Memo pages"); ASVS rows; ADR-0073 accepted; the log, STATUS.<br>• The owner's check of one memo page on dev (overview §11 Q2) asked for | M | D | T1–T19 | `web/e2e/__screenshots__/`, `e2e/visual/memo.spec.ts`, `imports.spec.ts`, `memo-types.spec.ts`, `docs/design/web-ui/canvas/project/{Sent,Returned,MemoParts,Rules,Draft,Memo}.dc.html`, `docs/design/web-ui/NOTES.md`, `IMPROVEMENTS.md`, `features/memo/memo-messages.ts`, `components/README.md`, `docs/security/`, `docs/adr/0073-…`, `docs/plan/STATUS.md` |

## Parallel
- **Group A (backend), from the start, each in its own worktree:** T1, T3, T4, T5 and T6. They meet only in `MemoViews.kt` (T3 and T4 add a field each), `contracts/openapi.json` and the generated client. The client is regenerated after merging `master`, never hand-merged. T1 is the only migration (`memo/V21`).
- **Group A2:** T2 once T1 and **E04 T1 and T2** have merged, because it edits the same inbox and watching files. It is small, so E04 T12 (the dot) is not held long.
- **Group B (web), from the start, beside Group A:** T7, T8, T9 and T10.
  - T7 is kept to the frame, so it lands first among the web tasks.
  - T8, T9 and T10 touch their own files and `MemoPage.tsx` by one line at most.
  - T10's follow-up part waits for T5's client.
- **Group C (web), once T7 is merged, each in its own worktree:** T11 (also T8, T3, T4), T12 (also T3, T4, T10), T13 (also T8, E04 T5 and T6), T14 (also T1), T15, T16, T17 (also T4), T18 (also T8, T6) and T19.
  - They meet in `page/MemoReadPage.tsx` (one slot each), `features/memo/index.ts` (one export line each), the catalogues, `memo-page.spec.ts` (appended) and two single props: T13 on `DecisionDialog`, T14 on `NoteSheet`.
- **Group D:** T20 after all of them.
- **The local stack.** Only one worktree runs the local Compose stack at a time (overview §2). The backend tasks run on Testcontainers and need the stack only for the journeys. T1 and T3 hold it longest.
- **Cross-epic:**
  - E04 T12 (the unread dot) needs T2.
  - E04 T13 (the reading pane) needs T7 (`useMemoView`, `MemoHeader`), T11 (`DecisionBar`), T13 and T14 (`SinceCard`).
  - E05 T13 needs E04 T5 and T6.
  - E04 T5 moves `features/memo/InboxPage.tsx` to `features/inbox/`; no E05 task touches it.

## Acceptance criteria
- **T1:**
  - **Given** a reader's first visit, **then** `previousSeenAt` and `changes` are null and a row exists.
  - **Given** a second visit with a new `visitId` after another person returned the memo with a remark, uploaded version 3, added an attachment and posted two notes, **then** `changes` lists exactly those, with `mine` holding the reader's last action and remark.
  - **Given** the same `visitId` twice, **then** the second answer equals the first and `seen_at` does not move.
  - **Given** an attachment above the reader's clearance, **then** it is counted in `restrictedAttachments`, never named.
  - **Given** a reader's own note, decision or upload, **then** it is not in their changes and does not leave their row behind `news_at`.
  - **Given** someone who cannot read the memo, **then** the visit answers 404, as the GET does, and writes nothing.
  - **Given** tenant B's session, **then** tenant A's rows can be neither read nor written (RLS).
  - **Given** each news kind of ADR-0073, **then** `news_at` moves and the change shows in the next visit's `changes`; Claim, Release, Notify and Route do not move it (property test).
  - The visit's p95 is ≤ 100 ms at 1,000,000 rows (`load`).
- **T2:**
  - **Given** a task on a memo with news since the assignee's last visit, **then** its `InboxItem.unread` is true. After a visit it is false, and it stays false after the assignee's own decision on another step.
  - **Given** a memo with `news_at` null (no news since the release), **then** it is not unread.
  - The same holds on Watching.
  - The first pages stay within 150 ms at 10,000 tasks (`MemoPerformanceIT`).
- **T3:**
  - **Given** a memo in review at step 3 of 5 after two recommendations, **then** `progress` reads DONE, DONE (group, by whom), CURRENT (since, due), UPCOMING, UPCOMING.
  - **Given** a returned, rejected, withdrawn, cancelled, approved, draft or discarded memo, **then** the states are those of design §6's table.
  - **Given** a committee step, **then** it carries the committee and `waits`.
  - **Given** a vacant position, **then** `who` is empty.
  - `GET /memos/{id}` stays within 20 ms of its earlier p95.
- **T4:**
  - **Given** a memo, **then** each count equals the length of its list as the same reader sees it, restricted attachments included.
  - **Given** an ended memo, **then** `endedAt` is when it ended and `submittedAt` its first submission.
  - Attachments carry `addedAt`.
- **T5:**
  - **Given** a rejected memo the person can read, **when** they create a draft with `followsUpId`, **then** the draft and its FOLLOWS_UP link exist and both audit entries are in that transaction.
  - **Given** a DRAFT or DISCARDED target, or one they cannot read, or one that does not exist, **then** the create is refused with the same problem for the last two and nothing is created.
- **T6:**
  - **Given** a draft whose DoA rule ends with the Managing Director and a route without that position, **then** the preview's group lists the Managing Director with `onRoute: false` and its holder.
  - The simulator's groups carry the same members.
- **T7:**
  - **Given** a memo in each status, **then** the header, the tabs in their order and the right column's order follow design §3–§4. `?tab=notes` opens the note sheet. A reload keeps the tab.
  - **Given** `from=search`, **then** the back link says "Back to Search" and returns to the results.
  - **Given** a memo that does not exist, or that the person may not see, **then** "This memo does not exist, or you cannot see it." shows, the same for both.
  - **Given** 390 px, **then** the page is one column with pill tabs (in review) or rows (returned or ended).
  - axe and the CSP fixture pass in light, dark and Arabic. The first route is within 250 KB gzip.
- **T8:**
  - **Given** Return with an empty remark, **then** "A remark is required." shows under the field, focus goes there, and the button stays enabled.
  - **Given** a 409, **then** the alert says the memo changed, the memo is reloaded, and the dialog keeps the text.
  - **Given** Approve that needs step-up, **then** the code dialog opens over it, and after Confirm the approval goes with the same key.
  - Every kind of design §7 sends its body as before (the existing journeys pass).
- **T9:**
  - **Given** a code being checked, **then** the field is locked and the button says "Checking…".
  - **Given** too many attempts, **then** an alert in the dialog says so and Confirm still works.
  - **Given** the editor fails to open, **then** "The editor could not be opened." shows with Try again and Download.
- **T10:**
  - **Given** `/memos/new` with nothing filled, **when** Create draft is pressed, **then** "Required." shows under Subject and focus goes there.
  - **Given** `?followsUp={id}` of a rejected memo, **then** "Follows up {ref} · {subject}" shows, its type is chosen, and the created draft links to it.
  - **Given** Edit details on a returned memo and a concurrent change, **then** the side sheet's alert says so and keeps the values.
- **T11:**
  - **Given** an approver with a DECIDE task, **then** Your decision shows the step, the due badge, Approve, Return and Reject, and "⋯" with only the allowed hand-ons.
  - **Given** the initiator while nobody has acted, **then** Waiting for approval offers Recall; once someone has acted, only Withdraw with its sentence.
  - **Given** a returned memo with version 3 uploaded since, **then** Back with you ticks Document "(changed)".
  - **Given** a committee step with a meeting, **then** it says "Not yet · meeting of {date}".
  - **Given** `DecisionBar` mounted outside the memo page with `hideNextTask`, **then** a decision calls `onDecided(taskId, memo)` and shows no next-task box.
  - **Given** 390 px, **then** the decisions are in the bottom bar.
- **T12:**
  - **Given** each ended status, **then** the outcome bar's tone, sentence and "at step N of M" match design §3, and the lead card is the right one.
  - **Given** a rejected memo, **when** Start a follow-up memo is pressed, **then** the new-memo page opens with the follow-up banner.
  - **Given** an approved memo, **then** the final record with its check and hash shows first, and its pending and failed states still work.
- **T13:**
  - **Given** a memo opened from My tasks at position 1 of 7, **then** the header says "1 of 7 in My tasks"; J opens task 2 and K does nothing on the first.
  - **Given** Approve with "Open my next task after this" ticked, **then** the next actionable task opens, with the toast.
  - **Given** the last task, **then** "That was your last task: My tasks is clear." shows and Inbox opens.
  - **Given** the box unticked, **then** the choice is remembered on the next memo.
  - **Given** a memo opened from search, **then** there is no position and no box.
- **T14:**
  - **Given** a memo opened before and changed since by others, **then** "Since you last looked" lists the changes of design §9.2, and the new notes carry "New".
  - **Given** a refetch on window focus, **then** the card stays.
  - **Given** the visit fails, **then** the page shows no card and no error.
- **T15:**
  - **Given** a memo with co-authors, copies and a share, **then** People with access groups them as Authors, Copies and Shared with, and the copy's line says Sent, After approval or Not sent.
  - **Given** Add a co-author, Declare interest or Copy to, **then** each is a dialog with the kit's validation.
- **T16:**
  - **Given** a note sheet over two rounds, **then** the earlier round says "Earlier round: its approvals no longer count".
  - **Given** an own note, **then** Correct posts a correction under it.
  - **Given** a mention of someone who cannot see the memo, **then** "Share and mention" still works.
  - Write a note validates with the kit.
- **T17:**
  - **Given** a memo with 3 attachments and none linked, **then** the tab reads "Attachments 3" and Linked memos has no count and says what will appear.
  - **Given** an upload, **then** its progress shows.
  - **Given** Link a memo with an unknown number, **then** the error is under the field.
  - **Given** 390 px on a rejected memo, **then** the rows read "{n} notes", "{n} files" and "Submitted … · rejected …".
- **T18:**
  - **Given** a new draft, **then** the checklist says "3 things before you submit" and Submit moves focus to the list.
  - **Given** a credit draft whose DoA needs the Managing Director, **then** "Add Managing Director" adds the position, the unsaved bar shows, and after "Save approvers" the checklist ticks Approvers.
  - **Given** everything done, **then** Submit opens its dialog and the memo goes to the first approver.
- **T19:**
  - **Given** an imported memo, **then** the neutral bar, the four tabs, the legacy approvals and "No final record: for an imported memo the original documents are the record." show.
  - Correct a legacy detail and Raise classification still work through step-up.
- **T20:**
  - The full e2e suite is green in CI and against dev; the baselines are re-rendered; the first route is within 250 KB gzip.
  - The `load` and nightly stages are green on `master`.
  - Every memo page passes the keyboard and 400 % reflow pass in English and Arabic.

## Tests to write
See `test-plan.md`.
