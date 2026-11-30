# E04 Home and the Inbox — log

## 2026-11-30 — Plan

- **State of the dependencies:**
  - E03 is built up to T8 (#284–#290); its close, T9, runs in parallel.
  - E05 (memo pages) is being planned at the same time in another worktree.
  - Per the owner's rule of 2026-11-29, E04's plan rides in its first build PR, T1. The gate is delegated (`../overview.md §11` Q2), so the plan goes straight to build.
- **Read for the plan:**
  - the boards: `Home`, `HomePhone`, `Main` (its data and the `tab` tweak), `Phone`, `InboxWatching`, `InboxTeam`, `InboxActions` (with their phone boards) and `InboxReading`;
  - `Rules.dc.html` (§1, §5, § Tabs, filters, sort, § Lists and tables);
  - `NOTES.md` (API 1–11, the behaviour notes, "Home and Dashboard", "Committees on the existing screens");
  - `IMPROVEMENTS.md` 1, 3, 5, 24, 46, 58.
- **Read against the boards:**
  - **Web:** `features/home/HomePage.tsx`; `features/memo/InboxPage.tsx` and `features/inbox/*`; `features/actions/MyActions.tsx`; `features/dashboard/*`; `lib/preferences.ts`; `components/page/DataTable.tsx` and `use-show-more.ts`; `components/shell/AppShell.tsx` and `AppSidebar.tsx`; `routes/_shell.tsx`.
  - **Backend:** `MemoInbox`, `MemoWatches`, `MemoTeam`, `MemoDashboards`, `InboxBulk`, `WorkflowQueries`, `TaskQueryStore`, the workflow and memo migrations, `MemoPerformanceIT`, the Gatling simulations, `load.yml`, and the Phase 3 E05 design's budgets.
- **Research** (`research.md`):
  - **R5:** both choices go in `localStorage` through `lib/preferences.ts` (`memo.readingPane`, `memo.nextTask`), so no ADR-PREFS. The tab, sort and filters stay in the address and are not remembered (IMPROVEMENTS 24 stays an idea).
  - **Q2:** My tasks filters by memo attributes through a `SubjectFilter` condition the memo module passes into the workflow query.
  - **Q3:** the filter words go in a POST body and the fragment.
  - **Q4:** totals come on the first page only, plus one summary read for Home and the badge.
  - **Q5:** the queue for next task travels in history state, from `features/inbox/queue.ts`.
- **Tasks T1–T14** (`tasks.md`):
  - **Group A, backend, at once:** T1 Watching and Team, T2 My tasks, T3 Home's counts.
  - **Group B, web, at once beside A:** T4 the list kit and `InboxList`, T5 the frame and the boxes, T9 My actions, T10 Home.
  - **Group C:** T6 My tasks, T7 Watching, T8 Team, T11 Home's counts and the badge.
  - **Group D, waiting on E05:** T12 unread markers, T13 the reading pane.
  - **Group E:** T14, the close.
  - Shared files: `design.md §16`.
- **Cross-epic with E05:**
  - E05 owns NOTES 10–11. E04 does not build the last-seen table or the `unread` flag; it renders `unread` (T12) once E05 serves it.
  - E05's change to the inbox query should start from `master` after T1 and T2.
  - E04 gives E05 `features/inbox/queue.ts` (design §6) and `PREFERENCE_KEYS.nextTask`.
  - T13 needs E05's memo header, Since you last looked and the decision bar with its dialogs as parts usable outside the memo page (design §7).
- **E03's open point:** the sidebar's Inbox badge had no words (the link read "Inbox 4") and disappeared when the sidebar collapsed. T11 puts the words in the link's label, hides the number from screen readers, and adds a collapsed dot (design §5).
- **Seen while planning:**
  - Phase 3 E05 design §9 names an index `(tenant_id, assignee_id, due_at)` for the inbox by due, but no migration creates it, and the due sort's `coalesce` has no matching expression index. T2 adds it.
  - The Team tab re-sorts rows on the client, although the server already orders by due.
  - Home's catalogue strings sit in core, whose Arabic part is at 14.8 of 15 KiB. T10 moves them to a `home` part.
  - The Inbox page lives in `features/memo`, so T5 moves it to `features/inbox`.
- **Not built here:**
  - Your committee work (E11, NOTES 14);
  - the Dashboard's own changes (E06);
  - remembering the Inbox's tab, sort and filters (IMPROVEMENTS 24, an idea).

## 2026-11-30 — T1 (Watching and Team: status and totals), #292

- **Watching** (`MemoWatches`, `MemoWatchStore`): `WatchingItem.status` (`MemoStatus`, required) from the list's own join on `memo`; `WatchingPage.total` on the first page only (no cursor), counted by `MemoWatchStore.watching` over the rows' own join and read rule, so a memo the person may no longer read leaves the rows and the total.
- **Team** (`MemoTeam`, `WorkflowTeamQueries.countOpenOf`, `TaskQueryStore.countOpen`): `TeamPage.total` and `.overdue` on the first page only. One statement, `count(*)` and `count(*) filter (where due_at < now)`, under the rows' filters (the seated people after `unit` and `person`, `due_at < now` for `status=overdue`), so `overdue` equals `total` for `overdue`. A unit outside the scope is still a 403 before anything is counted. `OpenTaskCount` is the workflow module's new public type.
- **Contract:** the three fields and the team operation's summary; the client regenerated. `WatchingItem.status` is required, so the two Watching fixtures (`inbox.test.tsx`, `e2e/visual/inbox.spec.ts`) gained a status; nothing on screen reads it until T7.
- **Tests:**
  - `MemoWatchIT`: seven watched memos (five drafts, two in review), one share revoked: the first page (limit 4) has `total` 6, the second none; statuses `DRAFT` and `IN_REVIEW`; the revoked memo absent; a second tenant's share and watch under the same user id never counted.
  - `TeamViewIT`: seven open tasks in the head's subtree, three overdue (five the officer's, two the head's): `total`/`overdue` 7/3, `status=overdue` 3/3, `unit=Loans` 5/2, `person` with `overdue` 2/2, a person outside 0/0; a second page has neither; `unit=Operations` 403; a task outside the subtree and a second tenant's task moved onto the officer's id never counted.
  - `p3-e05-inbox.yaml`: outcomes unchanged; the comments say the fields ride along.
  - `MemoPerformanceIT` (two methods, each seeding on first use): Watching at 5,000 readable watches (plus 500 unreadable) and Team for a unit of 500 seated people (the head and 499 officers, 97 of whom hold 9,700 open tasks). Locally, over three runs on a machine shared with other builds: **Watching first page with total p95 35–65 ms** (budget 150), **Team first page with totals p95 94–207 ms** (budget 300; the count itself is 3 ms, the rest is the existing page); the inbox and sent box tests moved with the load the same way (14–24 and 11–25 ms).
  - `EXPLAIN (ANALYZE, BUFFERS)`, printed by the test:
    - Watching's count, the statement as jOOQ renders it: `memo_watch_user_idx` (index only, 5,500 rows), `memo` by its key per row, the read rule's `EXISTS` as one hashed subplan over `memo_participant_active_idx` (5,000 rows); 23.7 ms, 21,597 buffers hit. A hand-written form of the same count (the `EXISTS` without the read rule's `OR`) let the planner turn it into a semi-join, misjudge the reader's rows as 1 and nest the loops the wrong way (4.4 s); the real statement is not planned that way, and the test now explains the rendered one.
    - Team's count: `workflow_task_open_idx` with the 500 ids as `= ANY`, 9,700 rows; 3.1 ms, 255 buffers hit.
  - `SearchAndTeamLoadSimulation`: approvers read `GET /inbox/watching` each round (p95 budget 150 ms) and the team view checks `total`; run by hand at T14.

## 2026-11-30 — T5 (the Inbox frame), #295

- **The page moved** from `features/memo/InboxPage.tsx` to `features/inbox/InboxPage.tsx`; the route passes it the search and the fragment. The header ("Inbox", the lead, New memo) is as before; its strings moved from `memo.inbox.*` (core) to `inbox.*` (the `inbox` part), which takes the Arabic core from 14.8 to 14.7 KiB. No new prefix was needed in `catalogue-parts.json`: every new id starts with `inbox`.
- **The tabs:** `Tabs` with `look="segmented"`, `"pills"` on phones (`usePhone`), `activateOnFocus={false}`, in the board's order. `tabs.tsx` maps each tab to its label, its audience (everyone; people with actions or who open it by its address; people with a team view) and its content, a lazy chunk. Each tab gets `TabProps` (`search`, `hash`, `go`).
  - **Count slots:** `InboxPage`'s `counts` map. A count is part of the tab's name ("My actions, 5", `inbox.tab.count`) with the number in a chip hidden from screen readers, and shows only above 0. My actions' is the same figure as before (to do plus to verify); My tasks' is T11's one line.
  - **Interim entries,** each replaced by its task: My tasks is the old list moved as it was to `TaskList.tsx` (T6 deletes it), still on `GET /inbox/tasks`, newest first when `sort` is absent; Watching is `WatchingList` (T7); Team is `TeamTab.tsx`, an adapter around `TeamList` (T8 builds the table there); My actions is `ActionsTab.tsx`, an adapter around `MyActions` (T9 restyles `MyActions`).
- **The address** (`inbox-params.ts`): every parameter of design §4.1, parsed per tab (another tab's are dropped): `tab`; My tasks' `sort` (`due`, `newest`, `oldest`; the old `assigned` reads as `newest`), `type` (ids, comma-separated, at most 10, no repeats), `due`, `task`; Sent's `status` (`RETURNED`, `IN_REVIEW`); Team's `status`, `unit`, `person`; My actions' `list`. Ids keep the `/^[\w-]{1,64}$/` rule. The words: `wordsOf(hash)` and `wordsHash(q)` for `#q=` (at most 200 characters); a `q` in the query string is dropped. Helpers for the tabs: `inboxSearch(tab, params)`, `tabOf`, `typesOf`, `typeParam`, `sentStatusOf`, `teamStatusOf`, `DEFAULT_TASK_SORT` (`due`, for T6).
- **Drafts, Sent and Closed** (`BoxTab.tsx`) on `DataTable` with `useShowMore` (50 rows, 25 on phones): Memo (the subject link; "{ref} · Round {n}"), Status, With (Sent only: the holders, or "With the {committee}"), Updated ("16 Nov, 14:20"). On phones a card: the subject, the status badge, then the reference, the holders and the relative time. No selection. The empties in the board's words, with New memo for Drafts and Sent. Sent's status filter stays T11's. `when.ts` holds the two time formats (short and relative), for the tab tasks too.
- **Preferences:** `PREFERENCE_KEYS.readingPane` (`memo.readingPane`) and `.nextTask` (`memo.nextTask`). The three allowed-key lists (`AppShell.test.tsx`, `search.test.tsx`, `e2e/smoke/security.spec.ts`) name the five keys. The Semgrep rule `memo-web-storage-only-preferences` lists no keys: it only requires writes through `lib/preferences.ts`, so it needed no change.
- **Tests moved:** `memo.test.tsx`'s inbox test is in `inbox.test.tsx`. Tests outside the task's files that read the old page: `actions.test.tsx` (the tab is named "My actions, 5", was "My actions (5)") and `memo-committees.test.tsx` (Sent's With column says "With the {committee}"), one assertion each.
- **Bundle** (production build, gzip level 9, `dist/index.html`'s scripts and modulepreloads with `theme-init.js`; master built the same way at 3a649720 in a scratch worktree): first route **191.4 KB**, master **190.9 KB**; budget 250. The difference is the bundler splitting Base UI's `visuallyHidden` into its own preloaded chunk; the Inbox and its tabs are lazy chunks of the route.
- **Checks:**
  - Lint (no warnings), typecheck, `pnpm i18n`: clean.
  - Vitest: `inbox.test.tsx` 23 (new: the frame's tabs, order, audiences, counts in names, pills on phones, the Dashboard's two links, Team by its address without a team view; Sent's table, columns, Show more by cursor with 50 rows; phone cards with 25; the empties; the address parser, the types, the fragment, the preference keys). `actions`, `memo`, `shell`, `search`, `dashboard` and `app` suites pass; under load from other worktrees seven route tests timed out on their first render and passed when rerun.
  - Semgrep: `memo-web-storage-only-preferences` unchanged; no Web Storage write was added outside `lib/preferences.ts`.
  - E2E against the e2e build on port 4295 and the local stack (core plus ClamAV for the upload), one worker: the new `inbox.spec.ts` 3/3 (tabs at 1280 and 390 px, Sent's table and cards, the reload, light, dark and Arabic, axe and the CSP fixture on each step); `security`, `shell`, `search` (the attachment test skipped without the documents stack), `committee-actions` and `inbox-team`'s bulk test pass. `inbox-team`'s Team test fails on this stack because the demo head of credit has no team view in its long-lived data (a known failure on `master`); CI's fresh stack runs it.
  - Visual: `e2e/visual/inbox.spec.ts` and `memo.spec.ts`'s inbox shots change on purpose (segmented tabs, the box tables); T14 re-renders them.
- **For T6–T14:** each tab changes its own entry in `tabs.tsx` and reads `TabProps`; My tasks' count goes in `InboxPage`'s `counts` (T11). T6 replaces `TaskList.tsx` and makes `DEFAULT_TASK_SORT` the order when `sort` is absent; T7 replaces `WatchingList`; T8 builds the table in `TeamTab.tsx` with `person` from the address; T11 adds Sent's All / Returned / In review to `BoxTab.tsx` from `sentStatusOf`. When T4's `BulkBar` moves to `components/page`, `TaskList.tsx`'s import follows it until T6 removes the file.

## 2026-11-30 — T4 (the list kit and `InboxList`)
- **Kit (`components/page/`), all additive:**
  - `FilterButton`: a dashed outline button with the filter's name, "Memo type: Credit proposal" once chosen (two values, then "+2"), opening the kit's Popover (named by the filter) with the picker the page passes, or `(close) => …` for a picker that closes on choosing, and Clear at the foot while a value is chosen.
  - `SortButton`: "Sort: Due first" (on phones only the order shows; the name is the same), a menu of radio items; choosing the current order reports nothing.
  - `BulkBar` with `BulkBarAction`: the dark bar (`bg-primary`, so it follows a tenant colour and is light in dark mode), sticky and centred 16 px above the bottom of the content from 640 px, a full-width bar fixed at the bottom of the screen on phones with room left under the list. `role="toolbar"` "Bulk actions"; `status` is said in a polite live region that stays after the bar has gone with the selection.
  - `DataTable`: `selectMode` (phones: "Select" / "Done" with `aria-pressed` in the list's header, checkboxes only while selecting, Done clears; desktop always shows them; without the prop phones keep the old behaviour), `selectRowLabel` and `selectAllLabel` (the checkboxes' names), `footer={{ total }}` ("{n} of {total} selected" in place of the note while rows are selected; the rows shown without a total; the footer only appears for it while something is selected), `rowState` (`selected`: `--hover` at 60 %, as a checked row; `muted`: `--muted` at half, 4.9:1 under muted text). Only the gallery passed selection before, so no caller changes.
- **`features/inbox/InboxList.tsx`:** `InboxList` wraps `DataTable` for the Inbox tabs: selection by id (`useSelection` gained a `map` / `setMap` for `DataTable`), "Select {name}" and "Select all {noun}", Select mode on phones, the bulk bar with the tab's actions (`bulk.actions({ selected, busy, perform, nameOf })` over `useBulk`, unchanged `POST /inbox/bulk`), the outcome card (summary, the items not done, Dismiss) with the same summary said by the bar's status, the ⋯ column (`menu(row)`: items only for what the person may do; none, no menu; "More actions for {name}"), the footer's count against `total` or the tab's `note`, Show more from the tab's `useShowMore` (50 / 25), skeletons, the tab's `empty` and, with `filters.active`, "No task matches." with Clear filters. `SubjectCell`: the subject as the memo's link (inline, so it truncates with its line and the whole row opens through it), the second line and a note chip, `unread` (7 px primary dot, semibold, the link named "Unread: {subject}"), `restricted` (lock, "Restricted memo", the reason, a badge; no link, still selectable), `state` for E05's queue.
- **The old bar:** `features/inbox/BulkBar.tsx` stays for the old My tasks, Watching and Team lists until T6–T8 move them onto `InboxList`; the last of them deletes it with `Listing.tsx`.
- **Strings:** the kit's words have the prefix `listKit` and their own catalogue part (`/inbox`, `/patterns`): the Arabic core had 213 bytes left of its 15 KiB. A page elsewhere that uses the list kit adds its route to the part (README). `InboxList`'s are `inbox.list.*`.
- **Gallery:** a new "Lists" section (lazy, after Dialogs, so the visual spec's indexes stay): Memo type (checkboxes) and Due (`RadioField`) filters, the sort, a selectable table with Select mode, the footer's count of 5, a muted row, row menus and the bulk bar.
- **Outside the task's files** (minimal): `i18n/catalogue-parts.json`, `catalogue-parts.ts` and `locales.ts` (the `listKit` part); `features/actions/actions.test.tsx` and `actions/officer/officer.test.tsx` (`/inbox` now loads `listKit` too); one comment in `features/inbox/BulkBar.tsx`; `e2e/smoke/list-kit.spec.ts` (new).
- **Bundle** (production build, gzip 9, `dist/index.html`'s scripts and modulepreloads with `theme-init.js`, after merging `master` at 14a2c857): first route **191.1 KB**; budget 250. The list kit is not on it.
- **Checks:**
  - Lint (no warnings), typecheck, Prettier, `pnpm i18n` (Arabic core 14.8 KiB, `listKit` 0.3), both builds: clean.
  - Vitest: `DataTable.test.tsx` (+6: Select mode on phones, desktop unchanged, no Select mode as before, the footer's count with and without a total, row states), new `list-kit.test.tsx` (12: FilterButton's value and "+2", popover named and closed by choosing, Clear, Escape and focus back, Arabic; SortButton's radio items, no report for the same order, phones; BulkBar's toolbar, polite status after it has gone, Arabic; axe on each), new `InboxList.test.tsx` (10: subject cell, restricted row selectable without a link, names, bulk with a result per item, menu items and none, 50 / 25 and Show more, phone Select mode with the bar, unread, skeleton and empties, no bulk). The whole suite passes; under the full parallel run on this shared machine some `findBy` waits time out, and those files pass when run again with three workers.
  - E2E against the e2e build on port 4297 (API proxied to a closed port): `list-kit.spec.ts` 5/5 (light, dark, Arabic with each popover, the menu and the bar open under the CSP fixture and axe; the phone's Select mode with the bar on the bottom of the screen), `primitives.spec.ts` all, `patterns.spec.ts` all but the theme test, which needs the top bar's menus and so a backend's anonymous session; `density.spec.ts` 6/6 with the new section.
- **For T5–T8 and T14:** tabs pass `columns` (with `SubjectCell`), `rowName`, `noun`, `bulk`, `menu`, `note`, `total`, `empty` and `filters`; `useShowMore`'s `.table` is `list`. T6's toolbar uses `FilterButton` and `SortButton`; the phone Filters sheet is T6's. The nightly visual job's patterns screenshots are unchanged by this (the new section is after the shot sections), but `density` and any full-page gallery shot now include the Lists section.
