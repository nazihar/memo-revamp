# E04 Home and the Inbox — tasks

Paths under `web/src`, `backend/src/main/kotlin/com/memo` and `backend/src/test/kotlin/com/memo` are shortened. Each task is one PR. Every web task regenerates nothing by hand: the client comes from the backend tasks (design §16).

| # | Task | Size | Group | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **Watching and Team: status and totals** (backend; NOTES 8, X1).<br>• `WatchingItem.status`; `WatchingPage.total`; `TeamPage.total` and `.overdue`, first page only (design §9.1).<br>• Volume cases: 5,000 watches, a unit of 500.<br>• **This plan** (the PR carries the folder) | S | A | — | `memo/internal/MemoWatches.kt`, `MemoWatchStore.kt`, `MemoTeam.kt`, `MemoTeamController.kt`, `workflow/WorkflowTeamQueries.kt`, `workflow/internal/TaskQueryStore.kt` (`countOpen`, appended); tests `MemoWatchIT`, `TeamViewIT`, `MemoPerformanceIT` (two methods), `authz/p3-e05-inbox.yaml`; `perf/…/SearchAndTeamLoadSimulation.kt`; contract and client; `docs/plan/web-redesign/epic-04-home-and-inbox/` |
| T2 | **My tasks: fields, filters, sorts, total** (backend; NOTES 1–5).<br>• `InboxItem.action`, `.from`, `.watching`; `InboxMemo.type`.<br>• `POST /inbox/tasks/query` (`q`, `types`, `due`, `sort` DUE / NEWEST / OLDEST, `total`, `dueSoonBefore`), the `SubjectFilter` across modules (research Q2), `RateLimit.INBOX_FILTER_PER_USER`.<br>• The due index migration (design §9.2) | L | A | — | `workflow/WorkflowQueries.kt`, new `workflow/SubjectFilter.kt`, `workflow/internal/TaskQueryStore.kt` (`open`), `workflow/internal/Calendars.kt` (read only), `resources/db/migration/workflow/V19__task_mine_due_idx.sql`, `memo/internal/MemoInbox.kt` (`InboxItem`, `tasks`), new `memo/internal/InboxQuery.kt`, `MemoControllers.kt` (`InboxController`), `MemoListStore.kt`, `common/ratelimit/RateLimit.kt`; tests `MemoInboxIT`, new `InboxQueryIT`, `MemoPerformanceIT`, new `authz/redesign-e04-tasks.yaml`; `perf/…/InboxLoadSimulation.kt`; contract and client |
| T3 | **Home's counts and Your memos** (backend; X1, NOTES 1).<br>• `GET /inbox/summary` (`tasks`, `overdue`, `dueThisWeek`, `inReview`, `returned`).<br>• `status` on `GET /memos?box=sent`; `BoxItem.returned` (at, by, remark) | M | A | — | new `memo/internal/InboxSummary.kt` and `InboxSummaryController.kt`, `MemoInbox.kt` (`BoxItem`, `box`), `MemoControllers.kt` (`MemoListsController`), `MemoListStore.kt` (`box`), `workflow/WorkflowQueries.kt` (`myTaskCounts`, `lastReturns`, appended), `TaskQueryStore.kt` (`countsOf`, appended); tests new `InboxSummaryIT`, `MemoInboxIT` (box), `MemoPerformanceIT`, new `authz/redesign-e04-summary.yaml`; contract and client |
| T4 | **The list kit and `InboxList`** (web).<br>• `page/FilterButton`, `page/SortButton`, `page/BulkBar` (moved from `features/inbox`, now dark and in the kit), `DataTable`'s phone `selectMode`, `footer` and `rowState` (design §4.2).<br>• `features/inbox/InboxList.tsx`: the subject cell (with the `unread` and restricted states), selection and bulk, the ⋯ menu, the footer, the states.<br>• The gallery's Lists section shows the new parts; `components/README.md` | M | B | — | `components/page/DataTable.tsx`, `data-table-features.ts`, new `FilterButton.tsx`, `SortButton.tsx`, `BulkBar.tsx`, `DataTable.test.tsx`; `features/inbox/InboxList.tsx`, `InboxList.test.tsx`, `bulk.ts`; `features/patterns/*` (Lists section); `components/README.md` |
| T5 | **The Inbox frame** (web).<br>• `features/memo/InboxPage.tsx` → `features/inbox/InboxPage.tsx` with a tab map (`tabs.tsx`); segmented tabs (pills on phones) with a count slot per tab (My actions' count as today; My tasks' filled by T11).<br>• Every address parameter of design §4.1, defined once (`inbox-params.ts`; the words in the fragment).<br>• Drafts, Sent and Closed on `DataTable` (design §4.1); Sent's status filter is T11's.<br>• `PREFERENCE_KEYS.readingPane` and `.nextTask`, and the three allowed-key lists.<br>• The existing My tasks, Watching and Team lists keep working inside the frame until T6–T8.<br>• `e2e/smoke/inbox.spec.ts` (new) | M | B | — | `features/inbox/InboxPage.tsx`, `tabs.tsx`, `BoxTab.tsx`, `inbox-params.ts`, `inbox-messages.ts`, `features/memo/InboxPage.tsx` (removed), `features/memo/memo.test.tsx` (its inbox tests move to `features/inbox/inbox.test.tsx`), `routes/_shell/_signedIn/inbox.tsx`, `lib/preferences.ts`, `components/shell/AppShell.test.tsx`, `features/search/search.test.tsx`, `e2e/smoke/security.spec.ts`, `i18n/catalogue-parts.json`, `e2e/smoke/inbox.spec.ts` |
| T6 | **My tasks** (web).<br>• The board's columns (design §4.3), the toolbar (Filter tasks…, Memo type, Due, Sort), the phone Filters sheet and sort, the row menu (Claim, Release, Watch / Stop watching), bulk, the total in the footer, the empties.<br>• `features/inbox/queue.ts` for E05 (design §6): queue state on every subject link, `useMyTasksQueue` | L | C | T2, T4, T5 | `features/inbox/MyTasksTab.tsx`, `TaskFilters.tsx`, `TaskRowMenu.tsx`, `queue.ts`, `queue.test.ts`, `my-tasks-messages.ts`, `features/inbox/inbox.test.tsx` (its describe), `tabs.tsx` (its entry), `e2e/smoke/inbox.spec.ts` (appended) |
| T7 | **Watching** (web).<br>• The board's columns with Status, the footer note and "{n} of {total} selected", Stop watching per row and in bulk, phone cards (design §4.4) | S | C | T1, T4, T5 | `features/inbox/WatchingList.tsx` → `WatchingTab.tsx`, `watching-messages.ts`, `inbox.test.tsx` (its describe), `tabs.tsx` (its entry), `e2e/smoke/inbox.spec.ts` (appended) |
| T8 | **Team** (web).<br>• The Unit, Status and Person filter buttons in the address, "{total} tasks · {overdue} overdue · …", the columns, Reassign… and Watch per row and in bulk, no client-side sort (design §4.5) | M | C | T1, T4, T5 | `features/inbox/TeamList.tsx` → `TeamTab.tsx`, `ReassignDialog.tsx`, `team-messages.ts`, `inbox.test.tsx` (its describe), `tabs.tsx` (its entry), `e2e/smoke/inbox-team.spec.ts`, `e2e/smoke/inbox.spec.ts` (appended) |
| T9 | **My actions** (web).<br>• The list pills with counts, the colour words, `DataTable` with `useShowMore`, the key, phone cards (design §4.6) | S | B | — (T5 to mount in the new frame; until then it mounts in the old one) | `features/actions/MyActions.tsx`, `my-actions.ts`, `features/actions/messages.ts` (its keys), `features/actions/actions.test.tsx` (its describe), `e2e/smoke/committee-actions.spec.ts` |
| T10 | **Home** (web).<br>• The layout, greeting and date (design §3.1); Needs your decision (on `GET /inbox/tasks?sort=due&limit=5` until T2, then `queryMyTasks`); My meetings re-skinned; My committees; Notifications; Saved searches; Your unit; each card's skeleton and `SectionError`; the phone order.<br>• At a glance and Your memos as cards T11 fills (hidden until then).<br>• The `home` catalogue part.<br>• `e2e/smoke/home.spec.ts` | M | B | — | `features/home/HomePage.tsx`, new `features/home/NeedsDecision.tsx`, `YourUnit.tsx`, `HomeNotifications.tsx`, `HomeSaved.tsx`, `AtAGlance.tsx`, `YourMemos.tsx` (shells), `home-messages.ts`, `home.test.tsx`; `features/meetings/MyMeetings.tsx` (`MyMeetingsCard` only); `i18n/catalogue-parts.json`; `features/auth/auth-flows.test.tsx`, `e2e/smoke/auth.spec.ts`, `platform.spec.ts` (the "Welcome" heading); `e2e/smoke/home.spec.ts` |
| T11 | **Home's counts and the Inbox badge** (web).<br>• At a glance with the age line, Your memos (returned first, with the remark), Needs your decision on `queryMyTasks` with the action words.<br>• The sidebar's Inbox badge with its words and the collapsed dot (design §5); the summary refreshed after any mutation; the My tasks tab's count; Sent's All / Returned / In review (`status`) | M | C | T2, T3, T5, T10 | `features/home/AtAGlance.tsx`, `YourMemos.tsx`, `NeedsDecision.tsx`, new `features/inbox/summary.ts`, `routes/_shell.tsx`, `components/shell/AppSidebar.tsx`, `AppSidebar.test.tsx`, `components/ui/sidebar.tsx` (`SidebarMenuBadge`), `main.tsx` (`mutationCache`), `features/inbox/InboxPage.tsx` (the count, one line), `features/inbox/BoxTab.tsx` (Sent's filter), `e2e/smoke/home.spec.ts` (appended) |
| T12 | **Unread markers** (web).<br>• The dot, the weight and "Unread: " on My tasks and Watching rows (design §8); the lists refetched after a memo is read | S | D | T6, T7; **E05's NOTES 11** (`unread` served) | `features/inbox/InboxList.tsx` (the subject cell's `unread`), `MyTasksTab.tsx`, `WatchingTab.tsx` (one prop each), `inbox.test.tsx`, `e2e/smoke/inbox.spec.ts` (appended) |
| T13 | **The reading pane** (web).<br>• The switch at 1400 px or wider (`memo.readingPane`), the 380 px list, the pane from E05's parts, `task=` in the address, J / K / ↑ / ↓ / Enter, the 300 ms rest, the next task in the pane, "My tasks is clear." (design §7) | L | D | T6; **E05's memo page layout, decision dialogs with next task, Since you last looked** (design §7, "Needs from E05") | new `features/inbox/ReadingPane.tsx`, `PaneList.tsx`, `use-pane-keys.ts`, `reading-pane.test.tsx`, `features/inbox/InboxPage.tsx` (the layout), `MyTasksTab.tsx` (the switch), `lib/use-media-query.ts` (`WIDE_QUERY`), `e2e/smoke/inbox.spec.ts` (appended) |
| T14 | **Close**.<br>• Visual baselines for Home and the Inbox re-rendered (mode `all`) with Home's new spec; the full e2e suite green; bundle within P5; `load.yml` run by hand on `master` (design §13).<br>• The keyboard, axe and 400 % reflow pass over Home and every Inbox tab in English and Arabic, light and dark, at 390, 800, 1280 and 1440 px.<br>• `NOTES.md`: API items 1–5, 8 marked built, and their "New, not in the app yet" tags dropped on the Home and Inbox boards.<br>• `components/README.md` (the list kit); ASVS rows (V8.2, V14.2, V2.4 rate limit); the log; STATUS | M | E | T1–T13 | `e2e/visual/inbox.spec.ts`, new `e2e/visual/home.spec.ts`, `e2e/__screenshots__/`, `docs/design/web-ui/NOTES.md`, `canvas/project/{Home,Main,…}.dc.html` (tags only), `components/README.md`, `docs/security/`, `docs/plan/STATUS.md`, this folder's `log.md` |

## Parallel
- **Group A: backend**, all three at once, each in its own worktree from `master` (T1 from this plan's commit, because its PR carries the plan): **T1, T2, T3**. They meet in the contract, `TaskQueryStore.kt`, `WorkflowQueries.kt`, `MemoInbox.kt`, `MemoControllers.kt` and `MemoPerformanceIT.kt`; design §16 says how each merges. They start first because the web tabs wait on them.
- **Group B: web, at once beside Group A:** **T4, T5, T9, T10**. None needs a new field:
  - T4 is the kit and `InboxList`;
  - T5 is the frame and the boxes;
  - T9 restyles My actions in its own feature folder;
  - T10 lays Home out on today's reads.

  They meet only in the catalogues (and T5 with T10 in `catalogue-parts.json`: a union).
- **Group C**, as their dependencies merge, each in its own worktree:
  - **T6** (T2, T4, T5);
  - **T7** (T1, T4, T5);
  - **T8** (T1, T4, T5);
  - **T11** (T2, T3, T5, T10).

  T6, T7 and T8 meet in `tabs.tsx` (one entry each), in `inbox.test.tsx` (one `describe` each) and in `inbox.spec.ts` (appended).
- **Group D waits on E05:**
  - **T12** after E05 serves `unread`;
  - **T13** after E05's memo page parts and decision dialogs merge.

  Both can be built in parallel with each other.
- **Group E:** **T14** after T1–T13.
- **Most at once:** seven builders (Groups A and B). Then up to four (Group C), and two (Group D) when E05 allows.
- **Local resources:**
  - The backend ITs run on Testcontainers, so T1–T3 do not need the Compose stack. On a shared machine, run their `MemoPerformanceIT` cases one worktree at a time; they compete for CPU and skew the p95.
  - Only one worktree runs the local stack at a time (`pnpm dev`), for the journeys.
- **Shared files and how to merge them:** `design.md §16`.

## Acceptance criteria
- **T1:**
  - **Given** a reader watching 7 memos, one of which they may no longer read, **when** the first Watching page loads, **then** each row has its status, `total` is 6 and the unreadable memo is absent; a second page has no `total`.
  - **Given** a head of a unit with 7 open tasks, 3 of them overdue, **then** `GET /inbox/team` answers `total` 7 and `overdue` 3 for status `pending`, and 3 and 3 for `overdue`; for a unit outside the scope, 403.
  - **Given** tenant B's watches and tasks, **then** tenant A's totals do not count them.
  - The budgets of design §13 hold at 5,000 watches and 500 people.
- **T2:**
  - **Given** a task on a REVIEW step, **then** its `action` is `RECOMMEND`; on an approval step `APPROVE`; an opinion `GIVE_OPINION`; a question `ANSWER`.
  - **Given** a memo submitted by Tanvir and approved by Nasrin before it reached the reader, **then** `from` is Nasrin; for a restricted memo, `from`, `memo.type` and `memo.subject` are null and `restricted` is true.
  - **Given** `POST /inbox/tasks/query {q: "Meghna"}`, **then** only tasks whose readable memo's subject or reference matches are returned, a restricted memo whose subject matches is not, and `total` counts the same rows; **given** `types` and `due: OVERDUE`, likewise.
  - **Given** a Friday afternoon and a task due on Monday at 10:00, **then** `dueSoonBefore` is after it and `due: SOON` returns it.
  - **Given** each sort, **then** paging by cursor returns every task once in that order.
  - **Given** more requests with `q` than the bucket allows in its window, **then** the next answers 429 with `Retry-After`; requests without `q` are not limited.
  - The budgets of design §13 hold at 300 and 2,000 tasks; `EXPLAIN` uses the new index for DUE.
- **T3:**
  - **Given** 8 open tasks (2 overdue, 1 due this week beyond them) and the reader's memos (3 in review, 1 returned), **then** `GET /inbox/summary` answers 8, 2, 3, 3, 1.
  - **Given** `box=sent&status=RETURNED`, **then** only returned memos come, each with `returned.at`, `.by` and `.remark` from the latest return; `status` on `box=drafts` is a 422.
- **T4:**
  - **Given** a `FilterButton` with a value, **then** it shows "Memo type: Credit proposal" and its popover has Clear.
  - **Given** a 390 px window, **then** the list has "Select"; pressing it shows the checkboxes and the dark bulk bar once a row is chosen; "Done" leaves Select mode and clears the selection.
  - **Given** rows selected on desktop, **then** the footer says "{n} of {total} selected".
  - The CSP fixture and axe pass on the gallery's Lists section in light, dark and Arabic.
- **T5:**
  - **Given** `/inbox`, **then** the tabs are segmented in the board's order, Team only with team access, My actions only with actions, and each is an address.
  - **Given** `/inbox?tab=tasks&sort=due` or `?tab=team&unit=u1&status=overdue` (the Dashboard's links), **then** they open as before.
  - **Given** the Sent tab, **then** it is a table with Memo, Status, With and Updated, and Show more by cursor.
  - **Given** a phone, **then** the tabs are pills that scroll.
  - Web Storage holds only `memo.theme`, `memo.locale`, `memo.sidebar`, `memo.readingPane` and `memo.nextTask`.
- **T6:**
  - **Given** My tasks at 1280 px, **then** it shows the columns Memo, Your action, Type, From, Received, Due and ⋯, due first by default.
  - **Given** "Meghna" typed in Filter tasks, **then** the address has `#q=Meghna` and no query-string words, the request is a POST, and the list and footer total match.
  - **Given** Memo type and Due chosen, **then** the buttons show their values, the address keeps them, and "No task matches." offers Clear filters.
  - **Given** a shared, unclaimed task, **then** its ⋯ menu offers Claim and Watch (or Stop watching), not Release.
  - **Given** a phone, **then** Filters opens a bottom sheet with Memo type and Due, and the sort is a button.
  - **Given** a memo opened from My tasks, **then** `useOpenedFrom()` returns the list's sort and filters, and `useMyTasksQueue` gives its position and the next actionable task without a new request.
- **T7:**
  - **Given** Watching, **then** each row has its status badge in words and the reason, the footer says "Newest first · news from these memos reaches you in Notifications", and Stop watching works per row and in bulk.
- **T8:**
  - **Given** a head with 7 tasks, 3 of them overdue, **then** the line says "7 tasks · 3 overdue · overdue first, then by due time" before every row has loaded.
  - **Given** the Person filter, **then** it is in the address.
  - **Given** Reassign…, **then** the dialog asks for the person and the reason, then step-up.
- **T9:**
  - **Given** My actions, **then** the pills say "To do (3)", "To verify (1)" and "I'm involved (2)", each row has its colour in words, Show more adds 50, and the key is below.
- **T10:**
  - **Given** Home, **then** the title "Good morning, Farhana" (or afternoon or evening) and the date in the organisation's time zone render before any card's data.
  - Each card loads on its own, and a failed card shows its section error while the others stay.
  - **Given** someone without a unit scope, **then** there is no Your unit card; **given** a head, **then** it shows Waiting, Overdue, Over 10 days, Most overdue, and links to the dashboard for that unit.
  - **Given** a phone, **then** the cards are in the HomePhone order, without Saved searches.
- **T11:**
  - **Given** 8 open tasks, **then** the sidebar's Inbox link is named "Inbox, 8 tasks waiting", the badge shows 8, and collapsed, the icon has a dot and the tooltip has the same words.
  - **Given** a decision made on a memo, **when** the person comes back to any page, **then** the badge and Home's figures have changed without a reload.
  - **Given** a returned memo, **then** Your memos shows it first with "back with you since …" and the remark.
  - **Given** the age line's call failing, **then** At a glance still shows its four figures.
  - **Given** `/inbox?tab=sent&status=RETURNED` (the Returned tile's link), **then** Sent shows only returned memos, with All / Returned / In review above it.
- **T12:**
  - **Given** an item with `unread: true`, **then** its row has the dot, a semibold subject and "Unread: " in its name; after the memo is opened and the person returns, it no longer does.
- **T13:**
  - **Given** a 1440 px window and the switch on, **then** the list is 380 px and the first task shows in the pane with its decision bar.
  - J and K move the selection; the pane loads after 300 ms of rest; Enter opens the full page.
  - **Given** a decision made in the pane, **then** the next actionable task opens there; after the last, "My tasks is clear. Nothing is waiting for you.".
  - **Given** a reload, **then** the switch and the selected task are kept.
  - **Given** 1399 px or a phone, **then** there is no switch and memos open as pages.
- **T14:**
  - The full e2e suite is green and the Inbox and Home baselines are re-rendered.
  - The first route is within 250 KB gzip.
  - Home and the Inbox pass the keyboard and 400 % reflow pass in English and Arabic.
  - `load.yml` is green on `master`.

## Tests to write
See `test-plan.md`.
