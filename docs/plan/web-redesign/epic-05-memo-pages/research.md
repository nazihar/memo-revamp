# E05 Memo pages — research

> The overview gives E05 one research question, R6 (last seen at volume, `../overview.md §6`), and one ADR, ADR-LAST-SEEN (§7), written as **ADR-0073**. The other questions below came up while reading the memo boards against the code (2026-11-30). Sources were accessed on 2026-11-30. Versions are the repository's; nothing is taken from memory.

## Versions
- No package is added. The memo pages use the kit E02 built and the frame E03 built (`web/src/components/README.md`). `@base-ui/react` is still **1.9.0** (E03 research, same day). TanStack Form, Query and Router stay on the lockfile's versions.
- Backend: there is no new library. The new table follows the pattern of `meeting_reader_state` (Phase 4 E03).
- No `docs/dependencies.md` row is needed.

## What exists (read for this plan)
- **Web.** `features/memo/MemoPage.tsx` (522 lines) is one page with two columns of `Section` cards and an action toolbar. Every action lives in `ActionDialog.tsx` (18 kinds, fields in `useState`, the kit `FormDialog` without `form`).
  - Refusals go to a page toast through `onProblem`, which breaks Rules §6 ("errors stay inside the dialog").
  - `NewMemoPage`, `EditMemoDialog`, `RouteEditor`, `MemoLinks`, `MemoCoauthors`, `MemoInterests` and the copies dialog still keep their fields in `useState`. E02 left them for this epic.
  - The Share, Correct, Reclassify and Regenerate dialogs and the step-up are already on TanStack Form. Step-up already uses the kit `InputOTP`.
  - The memo strings, 462 `memo.*` keys, all sit in the **core** catalogue. Its Arabic half is at 14.3 KiB gzip against the 15 KiB limit (E03 T4 log).
- **API.** `MemoView` (`memo/internal/MemoViews.kt:170`) has the status, `allowedActions`, `myTask`, holders, `route` (the initiator's entries only, **with no state, actor or time**), `round`, links, interests, co-authors, `readingAs`, `withForum`, `followsUp` and `rendition`.
  - It has no counts. `AttachmentView` has no `addedAt`.
  - The steps' states (`StepState`: PENDING, ACTIVE, DONE, SKIPPED) exist only inside the workflow engine.
  - `DoaPreviewView` groups carry people and `needed` / `covered`, but **not the position or role** that is missing.
  - `MemoRequest` (create) has no follow-up.
  - Nothing records when a person last opened a memo. `memo_receipt` keeps only the first open, and only for copies and approvers. `memo.updated_at` is not bumped by notes, attachments or later document versions.

## R6 — Last seen at volume

**Need:** NOTES 10 and 11, and IMPROVEMENTS 2 and 3 (High).
- "Since you last looked" on a memo the person opened before.
- A "New" tag on notes added since then.
- `unread` on My tasks and Watching rows; opening the memo clears it.

**Volume.** One row per person per memo they open.
- At 1,000,000 memos with about six readers each, that is about 6 million rows. Each row is about 110 bytes (three uuids, three timestamps, header), so about 0.7 GB of heap plus two indexes.
- The writes come from page visits: one per visit, not one per request.

### Where the visit is recorded
1. **In `GET /memos/{id}`**, after the read, in a second read-write transaction, as receipts are today (`MemoControllers.kt:110`).
   - Pros: no new endpoint.
   - Cons: TanStack Query refetches a stale query on mount, on window focus and on reconnect (TanStack Query, "Important defaults", https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults, accessed 2026-11-30). The page also refetches the memo after every action. Each refetch would move "last seen", so the "Since you last looked" card would vanish when the person comes back to the tab. It also turns a GET into a write.
2. **An explicit visit, `POST /memos/{id}/visits`**, made once when the page opens (recommended).
   - The answer is the time of the previous visit and what changed since then. The page keeps that answer for the visit, so refetches do not disturb it.
   - The meetings already work this way: `POST /meetings/{id}/seen` upserts `meeting_reader_state` (`MemberAgendaController.kt:64`).
   - Cons: one more request when the page opens (the API already answers in parallel with the memo's GET).
3. **In the browser** (local storage).
   - Cons: no cross-device state, and no `unread` in the inbox, which the server must compute. Rejected.

### Keeping it to one row per person and memo
- The row holds `seen_at`, `previous_seen_at` and `visit_id`.
- A visit with a new `visit_id` moves `seen_at` into `previous_seen_at` and sets `seen_at = now()`. A repeat of the same `visit_id` (React's development double mount, a retry) answers the same `previous_seen_at` and changes nothing. That makes the visit id its idempotency key, held on the row itself, so the idempotency store gets no row per page view.
- No history is kept: last seen is a marker, not a record.

### Update cost
`seen_at` is not in any index, so the update is a heap-only tuple (HOT). PostgreSQL makes an update HOT when no indexed column changes and the page has room. A lower fillfactor makes room more likely, and HOT updates need no new index entries (PostgreSQL docs, "Heap-Only Tuples (HOT)", https://www.postgresql.org/docs/current/storage-hot.html, accessed 2026-11-30). Decision: `fillfactor = 80` on the table.

### What counts as news (the "since" diff)
**Options:**
1. **Compute `unread` from the history tables in the list query:** `EXISTS` over `workflow_action`, `memo_note`, `memo_attachment` and `files_version`, after `seen_at`, per row.
   - Cons: four probes per row, three of them across modules, inside the inbox query.
2. **A memo-level `news_at` column** (recommended), set in the same transaction as each change a reader should hear about.
   - `unread` then compares two timestamps. The inbox already reads the memo row for its summaries.

**Decision: option 2.**
- `news_at` is bumped by exactly the changes the "Since you last looked" card lists, so an unread row always has something to show (design §9.2):
  - the workflow actions a reader cares about (not Claim, Release, Notify, Route, Carry or Migrate);
  - a note posted;
  - an attachment added;
  - a new document version;
  - closing.
- **A person's own change is not news to them.** The same transaction that bumps `news_at` sets the actor's own `seen_at = now()`, so `news_at > seen_at` is false for them.
- **Expand-only:** the column is nullable. `NULL` means "no news since this release", so nothing is backfilled and existing tasks do not all turn unread on the release day:
  - `unread = news_at IS NOT NULL AND (seen_at IS NULL OR news_at > seen_at)`.
- **The card's diff** is read at visit time, from the tables that hold each change, after `previous_seen_at`, excluding the reader's own changes. Each probe is an indexed range: `(tenant_id, instance_id, seq)`, `(tenant_id, memo_id, created_at)`, `memo_attachment.added_at`, the document file's versions.

### How others do it
- GitHub's notifications keep read and unread per person, show a blue dot while anything is unread, and offer "Mark as read" and "Mark as unread" ("Managing notifications from your inbox", https://docs.github.com/en/subscriptions-and-notifications/how-tos/viewing-and-triaging-notifications/managing-notifications-from-your-inbox, accessed 2026-11-30).
  - Adopt: the dot plus a word for screen readers (Rules §6), and unread cleared by opening.
  - Do better: say what changed, not only that something did. That is what the card is for. "Mark as unread" stays out, since no board draws it.

**Retention.** Rows live as long as the memo, and memos are never deleted. A deactivated person's rows stay; they are ids and times only. Rows are not audited, as with `meeting_reader_state`: a visit changes no business record, and the opening of the document itself is already audited as `file.opened` (`files/internal/Downloads.kt:83`).

Recorded in **ADR-0073** (`docs/adr/0073-memo-last-seen-and-unread.md`).

## Q1 — The route with states (X4)
The boards' Approvers card shows each step's state and fact:
- "Recommended · 15 Nov, 10:22"
- "Waiting for you · overdue 1 day"
- "Not yet · meeting of 18 Nov"
- "Returned it · 10 Nov"
- "Not reached"
- "Stopped at step 2"

The overview's X4 asks only for the committee entry's meeting date. Today's `RouteEntryView` has no state at all, so the whole card needs a read.

**Options:**
1. **`MemoView.progress`** (recommended). The current or last round's steps, from the workflow instance `MemoViews.of` already loads, through a new published query `WorkflowQueries.progress(instanceId)`. For a draft or a discarded memo, the planned route.
2. **Build it in the browser** from history, approvals and holders. It is fragile: fixed and committee steps defined by the workflow are not in the initiator's route, and history names steps only by text.

**Decision:** option 1, T3.
- A committee step carries the committee's id and name and whether the memo waits for it.
- **The meeting date** comes from the forum submissions the page already reads for its Committees panel (`GET /memos/{memoId}/forum-submissions`, which has `meetingDate`). That read already applies the forum's visibility rule. It also keeps `memo` from depending on `forum`, which depends on `memo` (Modulith verify).

## Q2 — Counts on the tabs and the phone rows (X7)
- Tabs show a count only when they have items (Rules §5). The phone boards for ended and returned memos draw rows with a one-line summary ("8 notes over 2 rounds", "3 files", "Follows up CR/2025/0388", "Submitted 11 Nov · rejected 17 Nov").
- **Decision:** `MemoView.counts` gives `notes`, `noteRounds`, `attachments` (restricted ones included, since a number is never hidden) and `links` (both directions). `MemoView` also gains `submittedAt` (first submission) and `endedAt` (approved, rejected, withdrawn, cancelled, discarded or closed).
- One query with scalar sub-selects, each on an existing `(tenant_id, memo_id, …)` index.
- The summaries are composed in the browser from these and from what the page already has. No sentences come from the server.
- `AttachmentView` gains `addedAt`, for "Changed since it was returned" (T4).

## Q3 — Next task: where the queue and the choice live
- **The queue** is My tasks in its current sort and filters. The boards and NOTES say "nothing new: they follow the inbox order the client already has".
- **E04 owns the queue.** E04 T6 builds `features/inbox/queue.ts` (E04 design §6), and E05 uses it; it builds no queue of its own:
  - `queueState(queue)` is the link state that every My tasks subject link carries;
  - `useOpenedFrom()` gives the queue the memo was opened from, or null;
  - `useMyTasksQueue(queue, taskId)` gives the position, the total, the previous and next actionable task (skipping restricted and blocked), and `pending`. It reads the list's own infinite query, fetching the next page by cursor.
- **The queue context** (the sort, filters and words) travels in the router's history state, **never in the URL**. The text filter holds words of subjects, and `AGENTS.md §3.4` keeps content out of URLs. A reload loses the position; the page then shows no "1 of 7", as for any memo opened from elsewhere.
- **"1 of 7"** takes its total from the same hook. E04 T2 serves My tasks' total (NOTES 1).
- **"Open my next task after this"**, on by default and remembered per person. Options: browser storage (as `memo.sidebar`, E03 research Q5), or a server preference.
  - **Decision:** E04's research R5 chose browser storage. E04 T5 adds `PREFERENCE_KEYS.nextTask` (`memo.nextTask`) to `lib/preferences.ts` and the allowed-key lists. E05 reads it through one hook (`useNextTaskChoice`) and adds no key of its own.
  - A preference is not a secret or a token (`AGENTS.md §2`).
- **J and K** move to the next and previous task. They are ignored while typing in a field, while a modal is open, or with a modifier, the same guard as E03's "/" and E04's reading pane.

## Q4 — A follow-up memo (X5)
- Today a follow-up of a rejected, withdrawn or cancelled memo means creating a draft and then linking it by number (`POST /memos/{id}/links`, its own transaction).
- **Decision:** an optional `followsUpId` on `POST /memos` creates the draft and its `FOLLOWS_UP` link in one transaction:
  - the target must be readable by the creator and numbered;
  - DRAFT and DISCARDED targets are refused;
  - not found and unreadable give the same answer;
  - the audit is `memo.created` and `memo.link.added` in that transaction.
- The new-memo page takes `?followsUp=<memo id>`. A memo's id is not content, and memo ids already sit in paths.
- It prefills the type, which the person can change. It shows "Follows up {reference} · {subject}" once it has read the target.

## Q5 — "Add Managing Director" on the draft (X6)
- `DoaMatcher` resolves the rule's members (positions or roles) to people and drops the ids. The preview can then say only "Group 2: 2 approvals needed; your route has 1."
- **Decision:** each `DoaPreviewGroupView` gains `members`, each with `kind` (POSITION or ROLE), id, title, current holder and `onRoute`. The draft then names the missing approver and offers "Add {position}", which adds a position entry to the route.
- `DoaSimulationGroup` (the admin simulator) gets the same `members` from the same matcher result. Its acting-for line is E07's.

## Q6 — Strings
- The memo pages add about 250 strings. The core catalogue cannot take them (Arabic core 14.3 of 15 KiB).
- **Decision:** a catalogue part **`memoPage`** for `/memos`. New ids start `memoPage.` (`memoPage.decide.…`, `memoPage.since.…`).
- The `memo.*` ids that other pages read (`statusLabels`, `referenceOf`, `mm` used by the inbox and search) stay in core. The ones only the memo pages read move into the part when their component is rebuilt, and are removed at the close.
