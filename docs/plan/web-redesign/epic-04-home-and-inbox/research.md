# E04 Home and the Inbox — research

> The overview gives E04 one research question, R5: where per-person choices live (`../overview.md §6`). The design raised four more: how My tasks filters by memo attributes across the workflow and memo modules (Q2), where the filter words go (Q3), how totals are counted (Q4) and how next task knows the Inbox's order (Q5). They are answered from the sources below (accessed 2026-11-30) and the code. Versions are the repository's; nothing is taken from memory.

## Versions
- No package is added. The epic uses the kit E02 and E03 built: `@base-ui/react` 1.9.0 (MIT; E03 checked the registry on 2026-11-30), TanStack Table and Query as pinned in `web/package.json`, `DataTable` and `useShowMore` (`components/page`), `Popover`, `Sheet`, `Dialog`, `ComboboxSelect`, `SimpleSelect`, `Switch`, `Tabs` (`look="segmented"`, `"pills"`), `ResponsiveMenu`.
- No new backend library. The new reads are jOOQ queries over existing tables, plus one index.
- So there is no `docs/dependencies.md` row.

## R5 — Where per-person choices live
The boards remember two choices "per person" (`NOTES.md`, behaviour notes):
- **the reading pane switch**, which is off by default and offered only at 1400 px and wider;
- **"Open my next task after this"**, which is on by default and sits in every decision dialog (E05 builds the dialog).

The overview also lists the Inbox tab and sort as candidates.

How others do it:
- **Gmail** keeps the reading pane in the account's settings: Settings › See all settings › Inbox › Reading pane, with No split, Right of inbox or Below inbox. The help page says the reading pane is not offered on phones (Google, "Preview your emails", https://support.google.com/mail/answer/9499937, accessed 2026-11-30).
- **Outlook** keeps it in View › Layout › Reading pane: on the right, at the bottom, or hidden (Microsoft Support, "Change the reading pane settings", https://support.microsoft.com/en-gb/office/change-the-reading-pane-settings-e7a73d01-e685-4f9b-9ffd-91c91654713f, accessed 2026-11-30).
- Both are full mail clients with a settings page per account. Ours is one switch in the toolbar, shown only on wide screens.

How `localStorage` behaves (MDN, "Window: localStorage property", https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage, accessed 2026-11-30):
- it is per origin and kept across browser sessions;
- a private window clears it when the last private tab closes;
- a browser that blocks site data throws `SecurityError`, which `lib/preferences.ts` already catches.

**Options:**
1. **`localStorage` through `lib/preferences.ts`** (recommended).
   - Pros:
     - No endpoint, table, RLS policy, audit event or ADR.
     - It is how theme, language and the sidebar already work (E03 research Q5).
     - The switch only shows at 1400 px or wider, so a per-device choice fits: a person with a wide desk monitor and a laptop may well want different layouts.
     - The owner's rule allows it: Web Storage is written only through `preferences.ts`, and preferences are not secrets.
   - Cons:
     - The choice does not follow the person to another browser.
     - It is lost in a private window.
2. **A small preferences API** (`GET` and `PUT /api/v1/me/preferences`). It would need a new table with RLS, a migration, the cross-tenant test and an audit decision (a preference change is state-changing, `AGENTS.md §3.3`), and it would be one more read on every page load before the Inbox knows its layout. Pros: the choice follows the person. Cons: every item above, for two booleans. It would need ADR-PREFS.
3. **A cookie.** It would be sent with every API request for no use (E03 research Q5).

**Decision:** option 1, so no ADR-PREFS is written. Two keys join `PREFERENCE_KEYS` (T5):

| Key | Values | Default when absent | Written by |
|---|---|---|---|
| `memo.readingPane` | `on` | off | the Inbox's "Reading pane" switch (T13) |
| `memo.nextTask` | `off` | on | E05's "Open my next task after this" |

- Only the non-default value is stored; turning a choice back to its default removes the key (`removePreference`).
- The three lists that pin the allowed keys gain both keys in the same PR:
  - `components/shell/AppShell.test.tsx`;
  - `features/search/search.test.tsx`;
  - `e2e/smoke/security.spec.ts`.
- E05 uses `PREFERENCE_KEYS.nextTask` and adds no key of its own.

**The Inbox tab, sort and filters are not remembered.** They live in the address (`?tab=…&sort=…`), so reload, back, bookmarks and the Home and Dashboard links keep working. Remembering them across visits is IMPROVEMENTS 24, still an "Idea", and §1 of the overview keeps ideas out. Revisit after the usability walkthrough (E10) if people ask for it.

## Q2 — Filtering My tasks by memo attributes
NOTES 5 asks My tasks to filter by text (subject or reference), memo type and due, "working with sort and the cursor".

Today the module boundary splits the work:
- **The workflow module** owns the tasks: `TaskQueryStore.open` reads `workflow_task`, `workflow_instance` and `workflow_step`. It is generic over subjects (`subject_type`, `subject_id`).
- **The memo module** owns the memo's type, subject, reference and read rule. `MemoInbox.tasks` adds titles after the page is read and marks the rows the reader may not see as `restricted`.

A filter on memo attributes therefore has to cross the boundary inside one SQL statement. Anything else breaks the cursor and the total.

**Options:**
1. **A subject condition passed into the workflow query** (recommended).
   - `WorkflowQueries.myTasks` takes an optional `SubjectFilter(subjectType, condition: (Field<UUID>) -> Condition)`.
   - The memo module builds the condition as a semi-join over its own table, `subjectId IN (SELECT memo.id FROM memo WHERE … AND <read rule>)`. The workflow module puts it in `WHERE` without knowing what it says.
   - The same filter drives the total.
   - Pros:
     - Each module keeps its tables (Modulith still verifies).
     - Keyset paging and the total stay one query each.
     - The read rule sits inside the condition, so a text or type filter can only match memos the reader may read (threat model I2).
   - Cons: jOOQ's `Condition` becomes part of the workflow API. It is already the project's query type, and `MemoReadable.condition` is passed the same way inside the memo module.
2. **Denormalise the memo type, subject and reference onto `workflow_instance`.**
   - Cons:
     - The memo's subject would be copied into another module's table and kept in step on every edit and reclassification.
     - The read rule would still need the memo table.
     - It is against `AGENTS.md`'s own example, which denormalises onto the memo row, not away from it.
3. **Filter in the memo module after reading every open task id.** Cons: the result is unbounded for a heavy approver, and the cursor and total are no longer the database's.

**Decision:** option 1 (T2). The team view (T1) does not need it: its filters (unit, status, person) are all workflow and org attributes.

## Q3 — Where the filter words go
- `AGENTS.md §3.4`: never put sensitive content in URLs or logs. A memo's subject is content.
- Search already settled this (Phase 3 E05 design §4, threat model I4): `POST /api/v1/search` takes the words in a JSON body, and the page keeps them in the address's fragment (`/search?status=IN_REVIEW#q=…`). Browsers never send the fragment.

**Options:**
1. **`POST /api/v1/inbox/tasks/query`** (recommended). It takes a body `{q, types, due, sort, cursor, limit}` and answers the same `InboxPage`.
   - The page keeps sort, types and due in the query string, and the words in the fragment (`#q=…`), exactly as Search does.
   - `GET /api/v1/inbox/tasks` stays as it is (expand-only).
   - It is a safe read: no idempotency key; CSRF applies as for every POST.
2. **`GET` with `q` in the query string.** Cons: the words would reach access logs and proxies.
3. **Filter words in the browser only.** Cons: they would only filter the rows already loaded, so neither the total nor Show more could be right.

**Decision:** option 1 (T2).
- A request with `q` takes a token from a new per-user bucket, `RateLimit.INBOX_FILTER_PER_USER`, at the search suggestion's rate. Search is a rate-limited operation (`AGENTS.md §3.4`).
- The field is debounced by 300 ms, as the search palette is.

## Q4 — Totals
- **Rules (§ Tabs, filters, sort):** "counts only when the server returns a total".
- **What the boards count:**
  - the My tasks tab and the sidebar badge (NOTES 1);
  - "x of N selected" on My tasks, Watching and Team;
  - "7 tasks · 3 overdue" on Team (X1);
  - Home's four figures (X1).

**Options:**
1. **A `total` on the first page only** (recommended). The total comes from the same predicates as the rows, as `SELECT count(*)` over the filter with no limit, for the page without a cursor; later pages leave it null. The client keeps the first page's total for the list.
   - Pros: one count per list view, not per Show more, and it is always the filter's own count.
   - Cons: a total can be a few seconds stale while someone scrolls. That is acceptable: a decision refetches the list.
2. **A total on every page.** Cons: a count per Show more for nothing.
3. **Window functions (`count(*) OVER ()`).** Cons: the database has to read every matching row to return the first 50, which defeats the keyset index for big teams.

**Decision:** option 1 for the lists (T1, T2).
- Home and the badge get one small read, `GET /api/v1/inbox/summary` (T3). It returns `{tasks, overdue, dueThisWeek, inReview, returned}`: three counts over open tasks and two over the person's own memos, each served by an existing index.
- The badge and Home share the summary's cache. The bell already polls its unread count every 60 s; the summary follows the same cadence and refreshes after any successful mutation.

## Q5 — How next task knows the Inbox's order
- **NOTES:** next task "follows My tasks in its current sort and filters, and skips restricted and blocked tasks", fetching "the next page by cursor when needed". "1 of 7 in My tasks" with J and K is shown when the memo was opened from My tasks.
- **Ownership:** E05 builds both (the dialogs and the header). E04 owns the order, because the Inbox owns the filters and the sort.

**Options:**
1. **History state on the link** (recommended).
   - Opening a memo from My tasks navigates with `state: { queue: { sort, types, due, q } }`. TanStack Router's `state` "is stored in the history API and can be useful for passing data between routes" (TanStack Router docs, "Navigation", https://tanstack.com/router/latest/docs/framework/react/guide/navigation, accessed 2026-11-30).
   - `features/inbox/queue.ts` (T6) turns that state into the same infinite query the list used, so the cache is shared and no request is repeated.
   - Pros: the words never go into a URL; back and forward keep the queue; a link from a notification, search or Home has no queue, so it opens without "1 of 7" (the boards' rule).
   - Cons: the queue is lost in a new tab, which is correct: a new tab is a new reading.
2. **Query parameters on the memo's address** (`/memos/…?from=tasks&sort=due`). Cons: the words would need the fragment too, and a copied link would carry someone else's queue.
3. **A module-level store.** Cons: lost on reload, and it is shared across tabs in ways history state is not.

**Decision:** option 1.
- T6 exports `myTasksQueue(state)`, `useMyTasksQueue()` and `linkToTaskFromQueue()` (design §6).
- E05's header, J/K and next task consume them.
- T13's reading pane uses the same queue, so both move through the same list.
