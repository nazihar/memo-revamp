---
status: accepted
date: 2026-11-30
deciders: agent (gate delegated by the product owner, redesign overview §11 Q2)
---

# 0073 — Last seen and unread on memos

## Context and problem statement
The redesign boards add three things:
- "Since you last looked" at the top of a memo the person opened before;
- a "New" tag on notes added since then;
- unread markers on My tasks and Watching (NOTES 10–11, IMPROVEMENTS 2–3).

Nothing records today when a person last opened a memo. `memo.updated_at` misses notes, attachments and later document versions. Research: `docs/plan/web-redesign/epic-05-memo-pages/research.md §R6`.

## Decision drivers
- Volume: about 6 million rows at 1,000,000 memos; one write per page visit; the inbox stays within its 150 ms budget.
- No backfill on release, and no wave of unread rows on release day (expand-only).
- A person's own changes are not news to them.
- The "since" card must not flicker away when the page refetches.
- Tenant isolation (RLS) and no new disclosure of who read what.

## Considered options
1. Record the visit inside `GET /memos/{id}` and compute `unread` from the history tables.
2. An explicit visit (`POST /memos/{id}/visits`), one row per person and memo, and a memo-level `news_at`.
3. Browser storage.

## Decision outcome
Chosen option: **2**.

**Table.** `memo_last_seen(tenant_id, user_id, memo_id, seen_at, previous_seen_at, visit_id)`.
- Keys and indexes: PK `(tenant_id, user_id, memo_id)`; FK `(tenant_id, memo_id)` to `memo`, with its index `(tenant_id, memo_id)`.
- RLS enabled and forced, with the tenant policy; `fillfactor = 80`.
- `DELETE` and `TRUNCATE` revoked from the app role.

**Visit.** `POST /api/v1/memos/{id}/visits` with `{ visitId }`, made once per page visit.
- A new `visitId` moves `seen_at` to `previous_seen_at` and sets `seen_at = now()`.
- The same `visitId` again changes nothing and answers the same thing.
- It answers `previousSeenAt` and the changes since then by others: their decisions and resubmissions with remarks, document versions, attachments added, notes added, and the reader's own last action with its remark.
- Who may call it: anyone who may read the memo; otherwise 404, as the GET.

**News.** `memo.news_at`, nullable. It is set in the same transaction as each change the card lists:
- the workflow actions SUBMIT, RESUBMIT, APPROVE, RECOMMEND, RETURN, REJECT, WITHDRAW, RECALL, CANCEL, SEND_BACK, FORWARD, DELEGATE, ASK, ANSWER, REFER, OPINION, RECUSE, ESCALATE_TO_FORUM, FORUM_DECIDED, FORUM_DECLINED;
- a note posted;
- an attachment added;
- a document version stored;
- closing.

The same transaction sets the actor's own `seen_at = now()`.

**Unread.** `unread = news_at IS NOT NULL AND (seen_at IS NULL OR news_at > seen_at)`. It goes on `InboxItem` and `WatchingItem`, computed in the summaries query those lists already run.

**Retention and audit.** Rows live as long as the memo. They are not audited:
- a visit changes no business record;
- opening the document is already audited (`file.opened`);
- the API never shows one person's last-seen to another.

### Consequences
- Good: unread is two timestamp compares in a query that already reads the memo row. The card is stable for the visit. Nothing is backfilled.
- Good: one rule ("news is what the card lists") keeps the dot and the card agreeing. A property test checks it.
- Bad: one more request when a memo page opens, and about 0.7 GB of heap at 1,000,000 memos.
- Bad: every module path that makes news must call `MemoNews.touch`. A missed path means a change that does not turn the row unread. The property test covers the kinds listed above.
- Follow-ups:
  - E04 shows the dot.
  - The reading pane (E04) makes the same visit when it shows a memo.
  - "Mark as unread" is not designed; no board draws it.

### Confirmation
- `MemoVisitIT`: a first visit, a repeat visit, a new visit, own changes, and each news kind.
- `MemoLastSeenCrossTenantIT`.
- `RlsMetaTest` (the table has RLS forced).
- `MemoPerformanceIT`: the inbox and watching first pages within 150 ms at 10,000 tasks with unread computed.
- `MemoVisitPerformanceIT` (load stage): a visit within 100 ms at 1,000,000 rows.

### Accepted at E05 T20 (2026-12-06)
Built in E05 T1 (the table, the visit and `MemoNews.touch`), T2 (`unread` on My tasks, the E04 query and Watching) and T14 (the card and the New tags); E04 T12 draws the dot (`docs/plan/web-redesign/epic-05-memo-pages/log.md`, `log/T2.md`, `log/T14.md`). What changed from the decision above:
- Closing is news, so the visit's changes also carry `closedAt` (the card has a line for it); otherwise the dot and the card would disagree on an auto-closed memo.
- The note count counts note-sheet entries, a decision's remark included, so it matches the New tags.
- The changes are read from the workflow's existing `history(instanceId)`, filtered in memory, not from a new workflow query.
- A person who never opened the memo and never changed it sees it as unread once it has news (`news_at` set, `seen_at` null), and their first visit lists nothing. An imported memo is never touched.
- A restricted row (a memo the holder may no longer read) is never unread.
- Measured: a visit at p95 38 ms at 1,000,000 rows on a busy memo (budget 100 ms); the inbox's first page 11 ms and Watching's 27 ms with unread at 10,000 tasks (budget 150 ms).
- The reading pane (E04 T13) makes its visit through E05's `SinceCard`.

### Changed 2026-12-14 (the Inbox's tabs)
The Watching list is gone from the web. Watch now only sends notifications, and every memo the reader has a part in is on Ongoing or Ended (`POST /inbox/memos/query`). Those rows carry `unread`, computed the same way, and a visit reads them again (`docs/plan/web-redesign/epic-11-improvements/log/memo-pages.md`).

## Pros and cons of the options
### 1. In the GET, unread from history
- Good, because there is no new endpoint.
- Bad, because TanStack Query refetches on mount, focus and reconnect, and the page refetches after every action. Last seen would move under the reader's eyes.
- Bad, because unread costs four probes per inbox row, three across modules.

### 2. Explicit visit and `news_at`
- Good, because it mirrors `meeting_reader_state` (Phase 4 E03).
- Good, because the updates are HOT (`seen_at` is not indexed).
- Bad, because there is one more column on `memo` and one more call per page open.

### 3. Browser storage
- Good, because nothing changes on the server.
- Bad, because there is no cross-device state and the inbox cannot know.

## More information
- PostgreSQL, "Heap-Only Tuples (HOT)", https://www.postgresql.org/docs/current/storage-hot.html (accessed 2026-11-30).
- TanStack Query, "Important defaults", https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults (accessed 2026-11-30).
- GitHub Docs, "Managing notifications from your inbox", https://docs.github.com/en/subscriptions-and-notifications/how-tos/viewing-and-triaging-notifications/managing-notifications-from-your-inbox (accessed 2026-11-30).
