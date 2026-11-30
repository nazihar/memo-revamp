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
