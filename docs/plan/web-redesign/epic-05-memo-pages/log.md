# E05 Memo pages — log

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
