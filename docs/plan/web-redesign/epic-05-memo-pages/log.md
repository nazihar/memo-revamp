# E05 Memo pages — log

Entries from 2026-12-05 on are one file per task in `log/` (`log/TNN.md`, or `log/<short-name>.md` for an entry that is not a task).

## 2026-11-30 — Plan
- **Where things stood.** E01–E03 were built. E03's close (T9) was running in another worktree and edits `docs/plan/STATUS.md`, so this plan leaves STATUS alone; T7, the first build PR, records it there. The gate is delegated (`../overview.md §11` Q2), so the plan goes straight to build. Per the owner's rule of 2026-11-29, the plan rides in the first build PR, nominally T7, and every E05 worktree branches from the plan commit.
- **Read for the plan:**
  - the boards `Memo`, `Sent`, `Returned`, `Approved`, `Closed`, `Rejected`, `Withdrawn`, `Cancelled`, `Discarded`, `Draft`, `NewMemo`, `Imported`, `Document`, `MemoParts`, `MemoDialogs` and `StepUp`, and the phone boards of the in-review, returned and ended memos;
  - `Rules.dc.html` §1, §5–§8 and §10, `NOTES.md` (NOTES 10–11 and the behaviour notes) and `IMPROVEMENTS.md` 1–7 and 13;
  - against them `features/memo/*` (every file), `features/auth/StepUp*` and the memo specs;
  - in the backend: `MemoViews.kt` (`MemoView`), the route, DoA preview, links, notes, attachments, history, receipts, inbox and watching queries, `meeting_reader_state` and the transactions.
- **Research** (`research.md`):
  - R6, last seen at volume: an explicit visit, one row per person and memo, `news_at` on the memo, no backfill (ADR-0073, proposed);
  - Q1, the route with states: `MemoView.progress`, with the meeting date from the forum submissions so `memo` does not depend on `forum`;
  - Q2, counts and dates;
  - Q3, next task, on E04's queue;
  - Q4, a follow-up on create;
  - Q5, DoA members;
  - Q6, a `memoPage` catalogue part, because the core catalogue's Arabic half is at 14.3 of 15 KiB.
- **Found while planning:**
  - The overview's X4 asks only for the committee step's date, but `RouteEntryView` has no state at all (`StepState` is engine-internal). Every state line on the boards' Approvers card needs T3's `progress`. Recorded here rather than as a new API row: it is X4's read, done in full.
  - `memo.updated_at` misses notes, attachments and later document versions, hence `news_at`.
  - `AttachmentView` has no `addedAt` (needed for "Changed since it was returned"); T4 adds it.
  - Every decision's refusal reaches a page toast today (`MemoPage.onProblem`), against Rules §6. T8 moves them into the dialog.
  - New design defects D13 (the Rules' phone rows against the in-review phone boards), D14 (the Draft board's Submit does nothing until the list is done) and D15 (Watch and Watching against Follow): `design.md §16`.
- **Cross-epic, agreed with the E04 plan** (`redesign/e04-plan`, 548b7ff5; E04 `design.md §6–§8`):
  1. E05 owns NOTES 10–11. T2 (unread) edits the files E04 T1 and T2 rewrite, so it starts after both merge. E04 T12 draws the dot.
  2. E04's reading pane (T13) uses E05's `useMemoView`, `MemoHeader` (T7), `DecisionBar` with `onDecided` and `hideNextTask` (T11) and `SinceCard` (T14), exported from `features/memo/index.ts`.
  3. Next task uses E04's `features/inbox/queue.ts` (`queueState`, `useOpenedFrom`, `useMyTasksQueue`); E05 T13 depends on E04 T6. The queue travels in history state, never in the URL.
  4. `PREFERENCE_KEYS.nextTask` comes from E04 T5; E05 adds no key.
  5. E04 migrates only `workflow/V19`; E05 only `memo/V21`.
- **Tasks** (`tasks.md`):
  - Group A (backend) from the start: T1, T3, T4, T5, T6. Then T2, after T1 and E04 T1–T2.
  - Group B (web) from the start: T7, T8, T9, T10.
  - Group C (web) after T7: T11–T19.
  - Group D: T20, the close.
  - Shared files and how to merge them: `design.md §18`.
- **Kept although the boards leave it out** (`design.md §15`): Claim and Release, shared and blocked tasks, Raise classification, the stale-fields note, earlier final record versions, the DoA preview on resubmit, the note sheet's autosave and mentions, and Linked from.

## 2026-11-30 — T7 The page frame
- **Built** (`web/src/features/memo/page/`):
  - `memo-page-state.ts`: `pageModel(view, me)`, design §3's table as a pure function (reader, outcome tone, lead cards, first card of the right column, tabs, phone layout), tested row by row;
  - `memo-search.ts`: the route's `tab` and `from` (fixed words or `committee:{id}`, anything else dropped);
  - `MemoHeader` with `MemoBackLink` ("Back to Inbox" to the tab it came from, Search back through the history, Home, Notifications, the committee by name), the reference line (Geist Mono reference, type, round, classification, the committee holding it; "From …" on phones), Watch, Edit details, Close memo and More options (Claim and Release with their hints, Raise classification, Watch on phones), hidden when empty; `compact` for E04's pane;
  - `MemoTabs`: the five tabs in the address (`activateOnFocus={false}`, only the chosen part mounted), pills on phones in review, rows with "Back to the memo" on phones once returned or ended;
  - `MemoAside` (the right column's order) and `MemoReadPage` with one named slot per later task (T11–T17), each holding today's part as it was; `DocumentPart`, `StateCard` and `RouteCard` are today's document, holders-and-toolbar and route sections, kept until T12, T11 and T18 replace them;
  - `MemoPage` only chooses the page (read, draft — still the read page until T18 — or imported) and owns the decision dialogs and Edit details; `PageSkeleton`, and `pageStateFor` with `MissingState` for 403 and 404;
  - `features/memo/index.ts` exports `useMemoView` and `MemoHeader`; the `memoPage` catalogue part (routes `/memos`; E04 T13 adds `/inbox` when its pane mounts the header).
- **D15 fixed in the app:** `FollowToggle` is one Watch / Watching toggle with `aria-pressed` and the reason as its description; the unused `follow.follow`, `follow.unfollow`, `follow.following` and `follow.followingBecause` ids are gone.
- **The route** drops `staticData.back`; the page draws its one way back. The imported memo gets the same back link above its own page until T19.
- **Outside the task's files:** `components/page/BackLink.tsx` (optional `search` and `onClick`, additive), `features/search/SearchPage.tsx` (results open the memo with `from=search`), `i18n/locales.ts` and `catalogue-parts.ts` (the part's loader and name).
- **Journeys updated** where parts moved into tabs or More options: `memo`, `notes`, `attachments`, `search`, `authority` (Claim and Release), `workflow` (the note sheet's history), `committee-cycle` and `committee-escalation` (the note sheet's resolution line); component tests in `memo`, `memo-create`, `memo-documents`, `memo-committees` and `search` likewise. New: `page/memo-page-state.test.ts`, `page/page.test.tsx`, `e2e/smoke/memo-page.spec.ts`.
- **Left for later:** the History tab says the history is on the note sheet until T17's `MemoHistory`; the decisions' toolbar stays (named "Actions", so `e2e/cycle.ts` is unchanged) until T11; the memo visual baselines change and are re-rendered at T20.

## 2026-11-30 — T8, the decision dialogs on TanStack Form
- **Built** `features/memo/decide/`:
  - `DecisionDialog` (`memo`, `kind`, `onClose`, `onDone(next)`) on the kit's `FormDialog form` (`useAppForm`), for the 18 kinds of design §7. Errors go under the fields with the focus on the first; the button is never disabled for a mistake. The server's refusals go in "Not done": the document being edited, a conflict (409 or 412: "This memo changed meanwhile…", with the memo refetched and the text kept), `doa-missing`, route and document problems, and a cancelled step-up. A remark, person or step problem goes under its field.
  - The `Idempotency-Key` is made when the dialog opens and reused on every retry, through step-up too; the server rolls a refused key back (`system/Idempotency`).
  - On success the dialog says "Done.", puts the answered memo in the cache and refreshes the memo's reads (history, notes, approvals, committee submissions, My tasks, Sent), so it works the same outside the memo page (E04's reading pane, through T11's `DecisionBar`). The caller closes it and decides what opens next. T13 adds its `nextTask` prop here.
  - `decision-kinds.ts`: the kinds, design §7's table as `DECISION_RULES` (remark, rich, target, leaves the task, destructive), `KIND_OF_ACTION` and `allowedKinds(view)` for T11's buttons, and the form's values.
  - `RemarkField`: "Remark" (required) or "Remark (optional)". There are also "Reason (optional)" for Withdraw, "Covering note (optional)" for Submit and Resubmit, "Closing remark (optional)" for Close, and "Your answer" / "Your opinion" with "Write your answer." / "Write your opinion.". The note-sheet remarks use the note editor inside `field.CustomField`, with "Goes on the note sheet with your name and position."; the others use a text box with the board's placeholder and "0 / 4,000".
  - Answer and Give your opinion quote the question or request they reply to, from the history: "{name} asked · {time}". Ask for opinions says "{n} of 10 chosen.".
  - `decide-messages.ts`: the new strings, with `memoPage.decide.*` ids. The `memoPage` catalogue part (routes `/memos`: `catalogue-parts.json`, the `CataloguePart` union and its loader in `locales.ts`) is added here too, as T7 adds it, because T8 may merge first.
- **Removed** `features/memo/ActionDialog.tsx`. `MemoPage` opens `DecisionDialog`. It no longer toasts refusals or refreshes after a decision (the dialog does both); it still goes to My tasks after a decision that leaves the task, until T11 and T13.
- **Outside T8's files:** `notes/NoteEditor.tsx` takes an optional `control` (`describedBy`, `invalid`, `required`), so the editor carries the field's error and takes the focus on submit. `memo.test.tsx` loses its three dialog tests, now in `decide/decide.test.tsx`; `memo-create.test.tsx`'s Close test names "Closing remark (optional)".
- **Wording.** The titles, leads and buttons are today's catalogue, which already matches `MemoDialogs` for the drawn kinds. The undrawn kinds (Submit, Resubmit, Withdraw, Recall, Close, Discard) keep today's titles and leads, as design §7's wording rule says. Discard stays a `FormDialog` (red "Discard draft", "Keep it"), not an `AlertDialog`: the kit's `AlertDialog` closes on confirm and has no "Not done" alert for a refusal.
- **Left for later:** the note editor has no placeholder (Tiptap's placeholder extension is not a dependency). E04's reading pane under `/inbox` will need the `memoPage` part there too (E04 T13). The visual baselines that open the approve dialog (`visual/memo.spec` `phone-approve-*`) change and are re-rendered at T20.

## 2026-11-30 — T1, last seen and the visit
- **Built** (ADR-0073, design §9.1, §13):
  - `memo/V21__last_seen.sql`: `memo_last_seen (tenant_id, user_id, memo_id, seen_at, previous_seen_at, visit_id)`, PK on the first three, FK `(tenant_id, memo_id)` with its index, `fillfactor = 80`, RLS enabled and forced with the tenant policy, `DELETE` and `TRUNCATE` revoked from `memo_app`. `memo.news_at`, nullable, no backfill. jOOQ regenerated.
  - `MemoNews.kt`: `LastSeen` (the row and its two transitions, a visit and one's own change, as pure functions), `MemoNewsRule` (the news kinds of the ADR, `unread`, the visit's window), `MemoLastSeenStore` (the same transitions as guarded upserts: a repeat of the row's `visitId` matches no row and writes nothing) and `MemoNews.touch(memoId, actor)`, which sets `news_at` and moves the actor's own `seen_at` in the change's transaction. An imported memo is never touched (its row never changes, `memo_imported_guard`).
  - `MemoVisits.kt` and `MemoVisitsController.kt`: `POST /api/v1/memos/{id}/visits` with `{ visitId }` → `MemoVisitView { previousSeenAt?, changes? }`. 404 through `Memos.get`, as the GET, before anything is written. The changes are read in the window (previous visit, this visit], by others only: `mine`, `resubmissions` (with remarks), `decisions` (every other news action), `document` (`from` the version current at the previous visit, `to` the latest), `attachments` named only when the reader is cleared for them, else counted in `restrictedAttachments`, `notes` (count and authors, no bodies) and `closedAt`. Not audited.
  - One call each: `MemoStore.applyWorkflow` (now given the action's kind; news kinds only), `MemoNotes.write` (every entry), `MemoAttachmentListener` (an attachment added), `MemoDocumentListener` (every stored version), `MemoClosingStore.close` (by the initiator or the auto-close, which touches as the system: news to everyone).
  - Contract and client regenerated (`visitMemo`, `MemoVisitView`, `SinceChanges` and its parts). Authorisation matrix: `r-e05-memo-pages.yaml` (`signedIn`).
- **Decided while building:**
  - The note count is of note-sheet entries, a decision's remark included, so it matches the "New" tags T14 draws (the AC's "two notes" story counts 3: the two and the resubmission's remark).
  - `closedAt` was added to `changes`: closing is news (ADR-0073), so the card needs a line for it, or the dot and the card would disagree on an auto-closed memo. T14 draws it.
  - The changes read the workflow's existing `history(instanceId)` (one query, filtered in memory) instead of a new "actions after a time" query in `WorkflowQueries`: no workflow file changes.
  - Unread for a person who never opened the memo nor changed it is `news_at IS NOT NULL` (T2's rule); their first visit lists nothing. The property holds from the second visit, or after one's own change.
- **Tests:** `MemoNewsTest` (every `ActionKind` on one side of the rule, unread, the transitions), `MemoNewsPropertyTest` (jqwik: for any history of changes and visits by four people, unread exactly when the next visit lists a change; one's own change never unread), `MemoVisitIT` (the four groups of the test plan, with approval and closing), `MemoLastSeenCrossTenantIT`, `MemoVisitPerformanceIT`; `RlsMetaTest` picks the table up.
- **Performance** (`MemoVisitPerformanceIT`, 1,000,000 rows over 100,000 memos, a busy memo with 200 actions, 200 notes, 30 attachments and 20 versions, half in the window; budget 100 ms): p95 38 ms locally. `EXPLAIN`: the upsert takes the conflict path on `memo_last_seen_pkey` (a repeat filtered by `visit_id IS DISTINCT FROM`, no tuple written); the notes probe is an index scan on `memo_note_tenant_memo_idx` (`tenant_id, memo_id, created_at` range, 7 buffers). The actions, attachments and versions are read by the memo's instance, memo and file through their existing indexes.
- **Left for later:** T2 reads `news_at` and `memo_last_seen` in the summaries query. T14 draws the card (with `closedAt`) and the New tags.

## 2026-11-30 — T9, step-up and the document page
- **Step-up** (`features/auth/StepUpDialog.tsx`, the `StepUp` board):
  - While the server checks, the code boxes (or the password) lock and Confirm reads "Checking…"; the field gets the focus back when the check is over.
  - A wrong code stays in the boxes with "That did not match. Try again." under them (centred, as the board draws the field).
  - Too many attempts is now the "Not done" alert inside the dialog ("Too many attempts. Wait a minute and try again."), not a field error; Confirm stays pressable and asks again.
  - The 30-minute window and the backend rules are unchanged (Phase 2 decision). T8's contract holds: Cancel returns to the dialog that asked with what was typed (now tested in `decide.test.tsx`), and Confirm carries on with the same `Idempotency-Key`.
  - New string `stepUp.checking` in the core catalogue (the dialog opens on every page).
- **The document page** (`features/memo/DocumentEditorPage.tsx`, the `Document` board):
  - `page/BackLink` "Back to the memo", then a slim header: "Editing {ref}" / "Reading {ref}" and "{file} · version {n} · your changes become version {n+1}" or "{file} · version {n} of {count}".
  - Editing: the save status ("All changes saved", "Saving…" while ONLYOFFICE's `onDocumentStateChange` says changes are on their way, "Saving your changes as a new version…" when closing), "Done", and the note "Changes save on their own. Closing saves them as version {n+1}…". Done and Back both close the editor and wait for the save before going back.
  - Reading: the Version Combobox (from `GET /files/{id}`; an earlier version shows as its PDF rendition, because the editor opens only the current one), Compare versions (`CompareVersions`) and Download for the version shown. Phones add "Editing the document needs a computer." (`DocumentPhone`).
  - The failed state: "The editor could not be opened." and "Your document is safe…", with Try again (reopens the editor) and Download.
  - No co-editor avatars (X13, not now). New strings in `document-messages.ts` (`memoPage.document.*`); the kept ones stay `editor.*`.
- **Outside T9's files:** `memo.test.tsx` loses the document page's two tests and helpers, now in `memo-documents.test.tsx` (its "offers editing" test of the memo page stays). The page uses T7's `BackLink` `onClick` to wait for the save first. `decide.test.tsx`'s cancelled step-up test also checks the remark is kept.
- **Journeys:** `document-editing` presses Done instead of the old Back button and checks the version line and the note; it runs where a document server is (nightly, dev).
- **Left for later:** visual baselines that show the step-up dialog or the document page change (T20).

## 2026-11-30 — T15, people with access, co-authors and interests
- **Built** (design §12, D9; the `MemoParts` board), each a right-column card in the slots T7 left for them, in `MemoAside`'s order (4–6):
  - `aside/PeopleWithAccess` (was `MemoAccess.tsx`, removed): **Authors** (initiator and co-authors, "(you)", "Initiator" / "Co-author"), **Copies** ("{kind} · {n} people · {at submit | after approval}" and Sent, After approval, At submit for a draft's, or Not sent; "Copies due after approval are not sent: it was rejected." on an ended memo), **Shared with** ("by {name} · until {date}", the reason under it, "Revoke {name}"). Then "Approvers on the route can read it too.", "Copies can be changed again if the memo comes back to you." (in review, initiator) and the buttons Share, Copy to… and Copies and receipts. An empty group is left out. The copy reader's notice stays at the top of the card.
  - "Copies and receipts" shows to the authors and to holders of `audit.read` (the server's rule, `MemoCopiesController.receiptsOf`); others are no longer offered a dialog the server refuses.
  - `aside/CopyToDialog` on `FormDialog form`: the recipients are one array field (`mode="array"`), with Add a person / position / distribution list, "When to send to {name}" as a `SelectField` per unsent row (its label visually hidden), and Remove {name}. Sent copies are listed and cannot change. After approval (`canAdd` only) the list starts empty and must name someone ("Add a person, a position or a list.", under the first adder, with the focus). The replacement still carries `If-Match`; API field errors go under the field, anything else to the page.
  - `aside/ReceiptsDialog`: two `DataTable`s (Copies: Person, Via, Sent, Opened; Approvers: Person, Opened) in a `list` dialog, with the table's loading and error states. "Sent {time}" comes from the copy the receipt came through (`ReceiptView` has no send time).
  - Share moved onto the new card unchanged, but its Reason is now a text area (the board).
  - `MemoCoauthors`: the list with "(you)" and Remove (initiator, draft); "Add a co-author" opens a `FormDialog form` with Person, checked before sending ("Already a co-author.", "You are the memo’s author already."; the server's `userIds` errors go under Person).
  - `MemoInterests`: the list, or "Nobody has declared an interest."; "Declare interest" opens a `FormDialog form` with Person and Reason, both required. The card decides its own visibility now (editable, or any declared).
  - `aside/PersonLine` (initials, name, detail lines, actions) and `AsideCard` for these cards; `aside/access-messages.ts` with `memoPage.access.*`, `memoPage.copy.*`, `memoPage.share.*`, `memoPage.receipts.*`, `memoPage.coauthors.*` and `memoPage.interests.*` ids. The old `memo.access.*`, `memo.copy.*`, `memo.share.*`, `memo.receipts.*` and `memo.coauthors.*` ids are gone with their files (Arabic kept under the new ids); `memo.interests.*` stay in the frozen `memo-messages.ts` for T20.
- **Outside T15's files:** `ImportedMemo.tsx` imports `PeopleWithAccess` instead of `MemoAccess` (one line each; T19 moves it).
- **Journeys:** `access-and-copies` checks the copy's row ("After approval", then "Sent") and opens Copies and receipts by its name; `attachments` adds the co-author through its dialog. `final-record`'s Share steps are unchanged.
- **Board defect:** `MemoParts` labels the Add a co-author dialog's button "Make version 2"; the app says "Add" (T20 fixes the board).
- **Left for later:** Declared interests show the name only: design §12 also wants the time, "stood aside" and the reason, which `MemoView.interests` (`Named`) does not carry; an API field would be needed (not in E05 §13). Co-authors show no position for the same reason. The visual baselines with these cards (`visual/memo.spec`) change and are re-rendered at T20.

## 2026-11-30 — T16, the note sheet
- **Built** `features/memo/notes/`:
  - `NoteSheet` (`NoteSheetProps`: `memoId`, `onChanged`, `stage`; T14 adds `newSince`) as the `MemoParts` and state boards draw it: one card with "Newest first. Entries cannot be edited; a correction is added as a new note." and Write a note, or "Newest first. Read-only: nothing can be added to a finished memo." once ended (no Write a note then, whatever `canWrite` says).
  - Rounds newest first, each a region named "Round {n}" with its hint: "Current round", "Returned to you" (`stage: 'returnedToYou'`, from the page model's `outcome.toYou`), "Earlier round: its approvals no longer count", and on an ended memo "Final round" or "The only round".
  - Entries newest first in each round, with a correction straight under the note it corrects (`note-rounds.ts`). Each row has initials, name, position (stamps carry it; notes have none in the API), the action as a muted chip, "Correction" and a "Corrected ↓" chip linking down to the correction, and the time. The ⋯ menu has Correct with "Post a correction under your note".
  - The authenticated approval is a tinted box ("Approved · authenticated", how it was authenticated, the document and hash, the client) with Check. Check now runs as its dialog opens ("Checking…"), then a status or an alert.
  - A failed read is `SectionError`: "The note sheet could not be loaded. The rest of the memo is fine."
  - `WriteNoteDialog` on `FormDialog form` (`useAppForm`): the note is a kit field (`CustomField` with T8's `NoteEditor control`), so "Write the note first." and the length rule go under it with the focus. The share reason ("Reason for sharing") is a kit field shown with "Share and mention". Autosave, files and mentions are kept.
  - A saved draft now fills the field, so posting it unchanged works. Before, it was refused as empty.
  - The Correct dialog follows the board: "Notes cannot be edited. The correction appears under the original.", the original as "Your note", the note starting from it with "The original stays, marked “Corrected ↓”.", and a required Reason ("What was wrong…", "Give a reason.").
- **The correction's reason.** `NoteRequest` has no reason field and T16 is web-only. The reason is posted as the correction's last paragraph, "**Reason:** …", so it is on the record with the correction. A separate field would need an API change (expand-only), which is not in E05's API rows.
- **Messages:** the new strings use `memoPage.notes.*` ids, in the `memoPage` part. `memo.notes.current` and `memo.notes.dialog.reason` are gone.
- **Outside T16's files:** `page/MemoReadPage.tsx` (the notes slot passes `stage`). In `e2e/smoke/memo.spec.ts`, the earlier-round hint lost its full stop, as the board has it.
- **Left for T20:** the memo visual baselines that show the note sheet change.

## 2026-11-30 — T3 Route progress (X4)
- **Built:**
  - `workflow/WorkflowQueries.progress(instanceId)`, published, with `StepProgress`, `StepProgressState`, `StepOutcome` and `StepForum`;
  - `workflow/internal/StepProgressStore.kt`: three reads (the instance with its current round, the round's steps with their tasks, the round's deciding actions), then the definition walked from its start. Each line is a route entry, a definition step, a DoA group or a committee step. Reached lines take their latest step (a step that ran again after a send back, a staff change or a recusal shows its last run). Lines not reached follow the branches the round took, or the item's attributes today, and the people they resolve to today. While the round runs, everything after the current step is UPCOMING; once it ended, everything after the stopping step is NOT_REACHED. A carried approval (`skip-unchanged`) is DONE, as is a committee told without waiting. The attributes, the DoA match and the committees are read only when the walk needs them;
  - `memo/internal/MemoProgress.kt`: `StepProgressView` (ordinal, of, round, title, who, mode, state, outcome, actedBy, actingFor, actedAt, since, dueAt, forum), with the route entries' names and position titles; a draft or a discarded memo gets its route as PLANNED, from what `MemoViews` already read;
  - `MemoView.progress`, one field and one constructor argument in `MemoViews.kt`.
- **The committee's id.** `StepForum.id` is the forum's id, so the page can find the step's submission (and its meeting date) in `GET /memos/{id}/forum-submissions` by `forumId`. The workflow only knows forum keys, so `EscalationTarget` gains an optional `id`, which `forum/internal/ForumEscalationTargets.kt` fills (one argument; outside T3's files). `memo` still does not depend on `forum`: a new `ArchitectureRulesTest` rule says so.
- **Wording kept for the client (T11):** a vacant position has an empty `who` ("Position holder"); STOPPED carries who withdrew or cancelled the memo, and when; `forum.waits` says whether the memo waits for the committee's decision.
- **Tests:** `MemoProgressIT`: in review at step 3 of 5 after two recommendations (a queue of two as ANY, the current step's since and due, a route entry and a vacant position to come); a delegate acting for the holder and a vacant position reached; returned, rejected, withdrawn and cancelled; draft and discarded (PLANNED, a group of all), approved and closed; committee steps that wait and that do not, before, while and after. Web fixtures of `MemoView` gain `progress: []` (one line each in the memo, actions and visual specs' fixtures).
- **Performance** (design §14). `MemoProgressIT` builds a memo of 5 rounds and 40 steps (eight approvers, returned four times) and measures `MemoViews.of` (the body of `GET /memos/{id}`) and the progress alone: view p95 105 ms with progress, of which progress p95 13 ms, so the read without it was about 92 ms. That was on the shared dev machine with several builders' test JVMs running; the test holds progress under 20 ms. Progress costs three workflow reads (instance with round, steps with tasks, the round's actions of the kinds it reads, on the `(tenant_id, instance_id, seq)` key), one names read and one position-titles read when the route names positions. The attributes, the DoA match and the committees are read only when the walk meets a branch not yet taken, a DoA step or a committee step.
- **Left for T11:** the Approvers card (`RouteProgress`) renders `progress`; the meeting date is the committee submission's `meetingDate`, found by `forum.id` = `forumId`.

## 2026-12-05 — T4, counts and dates
- **Built** (X7, design §4.3, §4.5, §13):
  - `MemoCounts.kt`: `MemoView.counts { notes, noteRounds, attachments, links }`, `MemoView.submittedAt?` and `MemoView.endedAt?`. The notes and the present attachments are counted in one query (one pass over the memo's notes on `memo_note_tenant_memo_idx`, a sub-select on `memo_attachment_present_idx`). The remarks without an entry of their own (before E03, and committees' decisions) and the dates come from the workflow's existing `history(instanceId)`, read once. The links count is the sizes of `links` and `linkedFrom`, already built for the reader.
  - `MemoViews.kt`: the three fields at the end of `MemoView`, filled by `MemoCounts.fill` (called as `.filledBy(…)` on the built view, so the build itself is unchanged and T3's `progress` merges beside it).
  - `MemoAttachments.kt`: `AttachmentView.addedAt`.
  - Contract and client regenerated. The web test fixtures of `MemoView` gain `counts` (required in the client).
- **Decided while building:**
  - Each count is the length of its list for the same reader. `notes` counts the note sheet's entries: comments, corrections, remarks and the remarks shown from the history. `attachments` includes restricted rows, which the list shows without their title (ADR-0046), so the count tells nothing the list does not. `links` leaves out links to memos the reader cannot open, as the lists do.
  - `endedAt`: `approvedAt` for an approved memo, `closedAt` for a closed one, the last REJECT, WITHDRAW, CANCEL or committee decision for a rejected, withdrawn or cancelled one, and `updatedAt` for a discarded draft (it changes no more). Null while live, and for an imported memo except its approval or closing date. `submittedAt` is the first SUBMIT; null for drafts, discarded drafts and imported memos.
  - `addedAt` is on restricted rows too. The visit already counts restricted attachments by when they were added (`restrictedAttachments`), and "{n} added" since a return (T11) should agree with it. The time names nothing.
- **Tests:** `MemoCountsIT` (each count equals its list for two readers of different clearance, with a correction, a remark from the history, a restricted attachment and a link to a memo one of them cannot open; `addedAt` on every row, the restricted one without its title; the dates of a draft, a memo in review after a return, and an approved, closed, rejected, withdrawn and discarded memo). `MemoCountsPerformanceIT` (new, `ci` backend).
- **Performance** (`MemoCountsPerformanceIT`: `GET /memos/{id}` by the holder of a memo with 5 rounds over 8 approvers (40 steps), 200 notes, 30 attachments and 3 links): p95 45 ms before T4 and 64 to 91 ms after, measured locally on a busy shared machine, where whole reads varied by more than 20 ms between runs (77 ms on one run with T4 switched off). So the test also times what T4 adds on its own (the history and the counts query): p95 7 to 10 ms against the design's 20 ms. `EXPLAIN`: the attachments sub-select is an index-only scan on `memo_attachment_present_idx` (2 buffers); the notes pass is one scan of the memo's 209 notes (8 buffers), a sequential scan only because the test tenant holds nothing else; at volume it takes `memo_note_tenant_memo_idx`, as T1's probe does.
- **Left for later:** T11 ("{n} added" from `addedAt`), T12, and T17 (tab counts, phone rows' summaries from `counts`, `submittedAt` and `endedAt`) draw them.
