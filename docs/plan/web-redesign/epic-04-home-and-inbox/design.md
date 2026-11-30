# E04 Home and the Inbox — design

> **Scope:** `../overview.md §2` E04, §3 (E04), and §5 (NOTES 1–5, 8, 11, and X1 for Watching, Team and Home).
>
> **Builds on:**
> - E01 (ADR-0071, ADR-0072);
> - E02's kit (`components/README.md`);
> - E03's frame: the sidebar's `badges` slot, page states, `staticData.back`.
>
> **Sources:**
> - the boards `Home`, `HomePhone`, `Main` (the Inbox, with its `tab` tweak), `Phone`, `InboxWatching`, `InboxTeam`, `InboxActions` (with their phone boards) and `InboxReading`;
> - `Rules.dc.html` §1 (components), §5 (layout, the reading pane), § Tabs, filters, sort, § Lists and tables;
> - `NOTES.md`: API items 1–11, the behaviour notes, "Home and Dashboard" and "Committees on the existing screens";
> - `IMPROVEMENTS.md` 1, 3, 5, 46.
>
> **Delivery:**
> - Three backend changes, all expand-only (§9).
> - NOTES 10–11 (last seen and `unread`) are **E05's**. E04 shows `unread` once E05 serves it (§8).
> - The reading pane waits on E05's memo page (§7).
> - The plan rides in T1's PR (owner's rule, 2026-11-29).

## 1. Goal
- **Home** is where everyone starts and acts. It shows:
  - four figures, with the age of what waits;
  - the next decisions;
  - the person's meetings and committees;
  - their own memos;
  - their unit, for heads;
  - the latest notifications;
  - their saved searches.

  It loads fast and never waits for a card.
- **The Inbox** is one list, drawn on one board with a `tab` tweak. My tasks, Watching and Team are tables with filters, counts, unread markers, a ⋯ menu per row and the bulk bar. My actions, Drafts, Sent and Closed are re-skinned onto the same kit. Phones get Select mode and a Filters sheet. At 1400 px and wider, a reading pane can be switched on.
- **The sidebar's Inbox entry** carries the count of open tasks, with words for screen readers.
- **E05 gets the Inbox's order** for next task, "1 of 7" and J/K.

## 2. What exists and what replaces it
| Today | After E04 |
|---|---|
| `features/home/HomePage.tsx`: "Welcome, {name}", "Memos, meetings and approvals arrive here in the coming releases.", My meetings, shortcut cards (My committees, My security, Users, Platform status) | Home of §3; the shortcuts go (each is in the sidebar or the account menu) |
| `features/memo/InboxPage.tsx`, 337 lines in the memo feature: underline tabs; a hand-written `ul` (`features/inbox/Listing.tsx`) with fixed `limit: 25`; checkboxes always shown; Assigned / Due sort in a Select | `features/inbox/InboxPage.tsx`, one file per tab, segmented tabs (pills on phones) with counts, every list on `DataTable` through `InboxList` (§4.2), Show more 50 / 25, phone Select mode, filter buttons, the sort button |
| My tasks rows: kind badge, blocked, due, acting for, claimed, "Waiting since" | The board's columns: Memo, Your action (Approve, Recommend, Give opinion, Answer), Type, From, Received, Due, ⋯ (NOTES 2–4) |
| Watching rows: reason and "Following since"; no status | Memo, Status (NOTES 8), Why you watch it, Watching since, ⋯ |
| Team: rows re-sorted on the client (`byDue`); count only once everything is loaded | The server's order (overdue first, then by due) and the server's total and overdue count (X1) |
| My actions: three `aria-pressed` buttons, its own Show more | The board's list pills with counts, the colour words, `useShowMore` |
| Drafts, Sent, Closed: plain rows | `DataTable` rows: Memo, Status, With (Sent), Updated |
| The sidebar's Inbox entry has no count; `SidebarMenuBadge` has no words, and a collapsed sidebar hides it | The count, a name that says what it counts, and a dot when collapsed (§5) |
| No reading pane, no unread, no next-task order | §6–§8 |

## 3. Home (T10, T11)
### 3.1 Layout
- **Desktop.** The date line ("Tuesday, 17 November 2026", in the organisation's time zone, as the Phase 4 pages use) sits above the title "Good morning, {first}", with "New memo" beside the title.
  - The greeting follows the browser's local hour: morning before 12:00, afternoon before 18:00, evening after.
  - `{first}` is the first word of the display name; there is no given-name field. A name whose first word ends in "." (such as "Md.") is shown whole.
- Below the title:
  - At a glance (four tiles in a row);
  - then a main column with Needs your decision, My meetings, My committees and Your memos;
  - then a right column (360 px from 1024 px) with Your unit, Notifications and Saved searches.
  - From 860 to 1023 px the right column drops below the main one (Rules §5).
- **Phone** (`HomePhone`), one column:
  - the date and the greeting;
  - At a glance as a 2 × 2 grid with one age line under it;
  - Needs your decision;
  - My meetings;
  - My committees;
  - Your unit, as one compact card;
  - Your memos;
  - Notifications.

  Saved searches is left out on phones, as the board does; it is in the sidebar.
- **Your committee work** (the `secretary` tweak) is E11 (NOTES 14), not built here.
- **Loading.** Each card loads on its own: a skeleton in its shape, then its content. A card whose read fails shows `SectionError` with the card's sentence, the reference and Try again (E03 T5); the rest of Home stays usable.
- **The title** renders at once, from the session.

### 3.2 The cards
| Card | Read | Words and rules |
|---|---|---|
| **At a glance** (`aria-label` "At a glance") | `GET /inbox/summary` (T3), plus `GET /dashboards/approvals?scope=me` for the age line | Four tiles, each a link: **Waiting for you** {tasks}, with "Oldest: {bucket} working days" (the oldest non-empty `pendingByAge` bucket; left out if that call fails or is slow, NOTES) → `/inbox`; **Overdue** {overdue}, "Show them" / "Show it" / "Nothing overdue", danger tone when > 0 → `/inbox?due=overdue`; **Your memos in review** {inReview}, "Sent" / "None" → `/inbox?tab=sent`; **Returned to you** {returned}, "Change and resubmit" / "Nothing to change", warn tone when > 0 → the memo when there is one, else `/inbox?tab=sent&status=RETURNED`. Each tile's link name is its sentence ("Waiting for you: 8. Oldest: 6–10 working days") |
| **Needs your decision** | `POST /inbox/tasks/query {sort: due, limit: 5}` (T2) | Up to five rows: subject (a link to the memo, carrying the queue, §6), "{ref} · {action}" with a note (Acting for …, Claimed by you, Shared), the due chip. Under them "{n} more in your Inbox" and ", none due this week" when the summary's `dueThisWeek` is all shown; "Nothing else in your Inbox." when none are left. "Open Inbox" in the header. Restricted rows show "Restricted memo" as in the Inbox. Empty: "Nothing is waiting for your decision." |
| **My meetings** | `GET /me/meetings` (as today) | The existing card, `MyMeetingsCard`, re-skinned to the board: date tile, committee and number, when · how, the agenda's state, "{n} changes since you last looked", "Will you attend? {reply}", "You attend as a guest.", "Open meeting"; the next three; shown only while a meeting is coming or under way (as today). "All my meetings" in the header |
| **My committees** | `GET /me/forums` (the shell's read) | One line, "My committees · {names}", a link to My committees; only for people on a committee |
| **Your memos** | `GET /memos?box=sent&status=RETURNED&limit=4`, `…&status=IN_REVIEW&limit=4`, `box=drafts&limit=2` (T3 adds `status`) | Up to four rows, returned first (on `--subtle`, with "{ref} · back with you since {when}: “{remark}”"), then in review ("{ref} · waiting for {holders}" or "With the {committee}"), then drafts ("Not submitted · changed {when}"); each a link, with its status badge. "Sent and drafts" → `/inbox?tab=sent`. Empty: "You have no memos in progress." with New memo |
| **Your unit** | `GET /dashboards/approvals?scope=unit:{first}` with no period | Only with a unit scope (`useScopeOptions()` gives a unit). It shows "{unit} · Waiting now"; Waiting = the sum of `pendingByAge`; Overdue; Over 10 days = its last bucket; a stacked bar (`aria-label` "Waiting by working days") with the legend in words; "Most overdue: {person}, {n} overdue of {m} waiting" (most overdue, then most pending, then name), or "Nobody is overdue."; "You also see {units} in the dashboard." with each unit a link. "Open the dashboard" → `/dashboards/approvals?scope=unit:{id}`. The bar's colours repeat the legend's words (Rules: never colour alone) |
| **Notifications** | `GET /me/notifications?limit=4` | The four latest, unread ones bold with a dot and "Unread: " for screen readers (the bell's rules, E03 T4); a link marks the notification read and goes to its page. "See all" |
| **Saved searches** | `GET /saved-searches` | The person's saved searches, each a link (`/search?saved={id}`), at most five, then "All" |

- **Counts and cache.** The summary's query is the badge's (§5): one request serves both.
- **Catalogue part.** Home's strings go in a new catalogue part `home` (route `/`), not in core. The Arabic core catalogue is at 14.8 of its 15 KiB limit (E03 T6). `home.*` leaves core.

## 4. The Inbox (T4–T9)
### 4.1 The frame (T5)
- **Header:** the title "Inbox", "Memos waiting for you, and the memos you write.", and "New memo".
- **Tabs** (`aria-label` "Inbox"): `Tabs` with `look="segmented"`, or `"pills"` on phones, scrolling sideways. `activateOnFocus={false}`, because each tab is an address. In order:

  | Tab | Who sees it | Count |
  |---|---|---|
  | My tasks | everyone | `summary.tasks` |
  | My actions | while `useMyActionCounts().visible` | `counts.mine` (as today) |
  | Drafts | everyone | — |
  | Sent | everyone | — |
  | Closed | everyone | — |
  | Watching | everyone | — |
  | Team | only with team access (as today) | — |

  There are counts only where the server returns a total (Rules). A count is part of the tab's name ("My tasks, 8").
- **The address** (`features/inbox/inbox-params.ts`, all the parameters defined once in T5 so the tab tasks do not edit the file):

  | Parameter | Tab | Values |
  |---|---|---|
  | `tab` | — | `tasks` (default), `actions`, `drafts`, `sent`, `closed`, `watching`, `team` |
  | `sort` | My tasks | `due` (default), `newest`, `oldest`; the old `assigned` reads as `newest`, so the Dashboard's `sort=due` link keeps working |
  | `type` | My tasks | memo type ids, comma-separated, at most 10 |
  | `due` | My tasks | `overdue`, `soon`, `later`, `none` |
  | `status` | Sent | `RETURNED`, `IN_REVIEW` |
  | `status` | Team | `pending`, `overdue`, as today |
  | `unit`, `person` | Team | ids; `person` moves into the address |
  | `list` | My actions | `verify`, `involved`, as today |
  | `task` | My tasks | the task in the reading pane (T13) |
  | `#q=` | My tasks | the filter words, in the fragment, never the query string (research Q3) |

  Ids are checked against `/^[\w-]{1,64}$/` as today.
- **Preferences:** `PREFERENCE_KEYS.readingPane` and `PREFERENCE_KEYS.nextTask` (research R5), with the three allowed-key lists updated.
- **Drafts, Sent and Closed** move onto `DataTable` in T5:
  - Columns: Memo (subject link; reference · round), Status (badge), With (Sent only: holders, or "With the {committee}"), Updated.
  - Phone cards: title, status badge, then "{ref} · {holders}" and the relative time.
  - Show more by cursor, no selection.
  - Empties in the board's words: "You have no drafts." and its sentence with New memo; "None of your memos is in review."; "No closed memos yet.".
  - Sent takes the `status` filter as a segmented choice, All / Returned / In review, in T11, once T3 serves `status`.

### 4.2 The list (T4)
The kit gains four parts in `components/page/`. Each is additive, so the other screen epics can use them:
- **`FilterButton`**: a dashed outline button that names its filter and, once chosen, shows the value ("Memo type: Credit proposal", "Due: Overdue", "+2" past two). It opens a `Popover` holding the picker, which is a `ComboboxSelect` list or a `RadioField` the caller passes, with "Clear" at the foot (Rules: "Filters are dashed buttons that show their chosen value").
- **`SortButton`**: a solid outline button, "Sort: Due first", which opens a menu of radio items. It also works on phones; the E02 log noted that phones had no sort control.
- **`BulkBar`**: the dark bar fixed at the bottom of the content: "{n} selected", the actions, and "Clear selection" as an icon. It is `role="toolbar"`, named "Bulk actions", with results in a polite status. It moves from `features/inbox/BulkBar.tsx`. Decisions are never bulk.
- **`DataTable` additions:**
  - `selectMode` on phones: the list's header gets "Select" / "Done" (`aria-pressed`), and checkboxes show only in Select mode. Desktop keeps checkboxes always visible (Rules).
  - `footer`: "{n} of {total} selected" while rows are selected, else the `note`.
  - `rowState` (`selected`, `muted`) for the row background. The selected background passes 4.8:1 (E02 T7).

`features/inbox/InboxList.tsx` wraps `DataTable` with what every Inbox table shares:
- **Selection and bulk:** a selection map by id, "Select {subject}" names, "Select all {noun}" (shown rows only), and the bulk bar's actions passed per tab; it runs `useBulk` (`POST /inbox/bulk`, unchanged).
- **The subject cell:**
  - the link (the whole row opens through it, `DataTable`'s rule);
  - the second line (reference · round · note);
  - the unread dot and weight (§8);
  - a restricted row: a lock, "Restricted memo" and the reason line, not a link, still selectable for Claim and Release.
- **The ⋯ menu** (`ResponsiveMenu`, "More actions for {subject}"): items passed per tab. It shows only what the person may do (Rules: hide, don't disable).
- **The footer:** "{n} of {total} selected", or the tab's note, and Show more. It uses `useShowMore` with 50 rows per batch, or 25 on phones (NOTES).
- **The states:** skeleton rows at the real height, `EmptyState` in the tab's words, and "No task matches." with "Clear filters" when filters find nothing (E03 T5).

### 4.3 My tasks (T6)
- **Toolbar** (Rules: filters above the list):
  - "Filter tasks…": a 240 px field, debounced 300 ms, with the words in the fragment.
  - `FilterButton` "Memo type": a `ComboboxSelect` list of the organisation's published memo types (`listMemoTypes`), more than one allowed.
  - `FilterButton` "Due": a `RadioField` with Overdue, Due soon, Later and No due date.
  - `SortButton`: Due first, Newest first, Oldest first.
  - "Reading pane": a `Switch`, at 1400 px and wider only (T13).
- **Phones:** the field on its own row; then "Filters" (a bottom sheet with Memo type and Due, "Show {n} tasks" and "Clear filters"); then "Due first" (the sort); then "Select".
- **Columns:**

  | Column | Content | Phone role |
  |---|---|---|
  | Memo | the subject cell | title |
  | Your action | `action` (NOTES 2): Approve, Recommend, Give opinion or Answer, with the step under it | meta |
  | Type | `memo.type` (NOTES 3), "—" when restricted | meta |
  | From | initials and `from` (NOTES 4) | meta ("from {name}") |
  | Received | `assignedAt`, "16 Nov, 14:20" (relative on phones, Rules) | meta |
  | Due | the due chip, or "No due date" | badge |
  | ⋯ | the row menu | actions |

- **Due chip tones:**
  - "Overdue {n} day(s)": the solid `overdue` tone.
  - "Due today, 17:00" or "Due tomorrow": `warn`, for a due time before the page's `dueSoonBefore`.
  - "Due in {n} days" or "Due {date}": `neutral`.

  The server decides "soon" (`dueSoonBefore`, §9.2), so the chip and the Due filter agree.
- **Row menu:**
  - **Claim:** shared and not claimed (`POST /tasks/{id}/claim`, `Idempotency-Key`).
  - **Release:** claimed by you.
  - **Watch:** shown when `watching` is false; **Stop watching** when it is true (`PUT` / `DELETE /memos/{id}/watch`).
  - The list and the summary are invalidated afterwards; a toast says "Done.".
- **Bulk:** Claim, Release and Watch, as today.
- **Footer note:** none. The count is in the tab.
- **The queue for E05** (§6): every subject link carries the queue state.
- **Empties:**
  - no tasks: "Nothing is waiting for you." with "Memos that need your decision, opinion or answer appear here.";
  - filtered: "No task matches." with Clear filters.

### 4.4 Watching (T7)
- **Columns:**
  - Memo;
  - Status: the memo's status badge (NOTES 8), with In review warn, Returned outline, Approved ok, Rejected danger, Closed muted;
  - Why you watch it: You watch it, You started it, You acted on it, You were mentioned;
  - Watching since;
  - ⋯: Stop watching.
- **Phone:** the title and status badge, then "{ref}", then "{reason} · since {date}".
- **Bulk:** Stop watching.
- **Footer note:** "Newest first · news from these memos reaches you in Notifications"; once rows are selected, "{n} of {total} selected" (X1).
- **Empty:** "You watch no memos." with "Open a memo and choose Watch to get its news here.".

### 4.5 Team (T8)
- **Toolbar:**
  - `FilterButton` "Unit": `ComboboxSelect` over `units`, with "All the units I oversee".
  - `FilterButton` "Status": Pending or Overdue.
  - `FilterButton` "Person": the directory `PeoplePicker`.
  - All three are in the address.
- **The line above the table:** "{total} tasks · {overdue} overdue · overdue first, then by due time" (X1). It shows at once, not after every row has loaded, as it does today.
- **Columns:**
  - Memo (with "{ref} · {unit}");
  - Held by (initials, name, step);
  - Due (chip, or "No due time");
  - Waiting ("Waiting {n} working days");
  - ⋯: Reassign… and Watch.
- **Restricted rows:** "{unit} · you are not cleared to read it; you can still reassign the task".
- **Bulk:** Reassign… (the existing `ReassignDialog` on the form engine, with step-up after Reassign) and Watch.
- **No client-side sort:** `byDue` goes; the server's order is the order.
- **Empty:** "No task matches." with "Change the unit, status or person to see more." and Clear filters.

### 4.6 My actions (T9)
- **Lists:** "To do ({n})", "To verify ({n})" and "I'm involved ({n})" as `aria-pressed` pills (`aria-label` "Which actions"), from `counts`.
- **Rows** (`DataTable`):
  - the colour word as a `StatusPill` (Overdue, Due soon, At risk, On track, Done, to be verified);
  - "{ref} {title}";
  - "{committee} · {due line}" (with "originally …, revised once");
  - Open.
- **Show more:** `useShowMore` with `getMyActions`'s cursor, which replaces the component's own.
- **Below:** the key, with the colours and their words.
- **Empties** say what would appear, in the board's words.
- **Restyle only:** the reads and the action page are unchanged.

## 5. The sidebar badge (T11)
- `routes/_shell.tsx` fills `AppShell`'s `badges.inbox` from the summary query `inboxSummaryOptions()`: `staleTime` 60 s, refetched every 60 s while the page is visible, like the bell.
- **What shows:**
  - the count (0 shows nothing; "99+" past 99);
  - in Arabic, the organisation's digits, through `formatNumber`.
- **Accessibility** (E03's open point: the badge had no words, so the link read "Inbox 4"):
  - `SidebarMenuBadge` gets `aria-hidden="true"`.
  - The link's label gains visually hidden text, so the name reads "Inbox, 8 tasks waiting". The words are in the label, which stays in the DOM when the sidebar collapses, so the collapsed link and its tooltip say the same.
  - Collapsed, the icon carries a 6 px dot (`aria-hidden`) while the count is above 0, as the bell does.
  - `AppSidebar.test`'s badge test now expects the words.
- **Refresh after a change:** the query client's `mutationCache.onSuccess` (`main.tsx`) invalidates the summary after any successful mutation. A decision, claim, return or submit changes it; one small read is cheaper than listing every mutation. The memo page's own file is not touched.

## 6. Next task's order, for E05 (T6)
`features/inbox/queue.ts` is the contract E05 builds on (research Q5):

```ts
/** The My tasks view a memo was opened from: the list's sort and filters. Words included, never in a URL. */
export interface TaskQueue { sort: TaskSort; types: string[]; due?: DueFilter; q?: string }
/** Link state for a memo opened from My tasks (or Home's Needs your decision, which is My tasks due first). */
export function queueState(queue: TaskQueue): { queue: TaskQueue }
/** The queue the current memo was opened from, or null (from a notification, search or a typed address). */
export function useOpenedFrom(): TaskQueue | null
/** The same infinite query as the list: position of a task, the previous and next actionable task (skipping
 * restricted and blocked), fetching the next page by cursor when needed. */
export function useMyTasksQueue(queue: TaskQueue | null, taskId: string): {
  position?: number; total?: number; previous?: InboxItem; next?: InboxItem; pending: boolean
}
```

- E05 renders "1 of 7 in My tasks", previous and next, J and K, and "Open my next task after this", from `useMyTasksQueue`.
- After the last one, E05 shows "That was your last task: My tasks is clear." and goes back to `/inbox`.
- The query key is the list's own (`queryMyTasks` with the same body and batch), so opening a memo from the list makes no new request.

## 7. The reading pane (T13, after E05)
- **When it shows** (`Rules §5`, `InboxReading`, IMPROVEMENTS 5): a "Reading pane" switch in the My tasks toolbar, at 1400 px and wider (`WIDE_QUERY`, `(min-width: 1400px)`). It is off by default and remembered in `memo.readingPane`. Narrower windows and phones always open a memo as its page. Links from notifications, search and Home always open the full page.
- **The list** is 380 px on the start side:
  - **Rows:** the unread dot, the subject with its short due ("Overdue 1d"), then "{ref} · {action} · from {name}".
  - **The selected row** has the `--active` background and `aria-current="true"`.
  - **Under the list:** "{n} left · J K to move".
  - **Show more** works as in the table.
- **The pane** (`aria-label` "Selected memo"), from E05's parts:
  - the state badge and "{position} of {total}";
  - "Open the full page";
  - the subject and "{ref} · {type} · Round {n} · from {name}";
  - **Since you last looked**, or "First time you open it.", with "{step}: you {verb}.";
  - the document card (Open);
  - the latest note;
  - **Your decision**, with the task's action, Return, Reject and More actions.
- **After a decision.** Each decision opens its dialog. In the pane there is no "Open my next task after this" checkbox: the next actionable task (`useMyTasksQueue`) opens in the pane. After the last one, the pane says "My tasks is clear. Nothing is waiting for you.", and a toast confirms the decision.
- **Address:** `task={taskId}`. Reload keeps the selection; back steps through the selections.
- **Keys:**
  - J and K move the selection, as do ↓ and ↑ in the list;
  - Enter opens the full page;
  - none of them act while focus is in a field or a modal is open (the ⌘K guard, E03 T3).
- **Loading.** The pane loads a memo only once the selection has rested for 300 ms. Running down the list with J does not open every memo, and so does not record a read or a "last seen" for each (threat model).
- **Needs from E05**, exported from E05's feature folder:
  - the memo header;
  - Since you last looked;
  - the decision bar with its dialogs, taking `onDecided(taskId)` and an option to hide the next-task checkbox;
  - `useMemoView(memoId)`.

  T13 composes them and adds nothing to the memo page.

## 8. Unread markers (T12, after E05's NOTES 11)
- E05 adds `unread: boolean` to `InboxItem` and `WatchingItem`, computed in the same query (overview §9 R8), and clears it when the memo is opened.
- E04 shows it on My tasks and Watching rows (Rules § Lists and tables):
  - a 7 px primary dot before the subject;
  - a semibold subject;
  - "Unread: " before the subject for screen readers. Colour is never the only signal.
- Team rows carry no marker (the boards).
- When a memo is opened, its query invalidates the lists. E05's memo view clears the flag; E04 refetches through the existing invalidation of `queryMyTasks` and `listWatching` after a memo read. The queue's cache is refreshed when the person returns to the list.
- Until T12, `InboxList`'s subject cell takes an `unread` prop that no tab passes.

## 9. API (T1, T2, T3), all expand-only
### 9.1 Watching and Team (T1; NOTES 8, X1)
- `WatchingItem` gains `status: MemoStatus`, read from the same join (`memo.status`). Watched memos are always readable (the read rule is in the query).
- `WatchingPage` gains `total: Int?`: the count of the person's watched memos that pass the read rule, on the first page only.
- `TeamPage` gains `total: Int?` and `overdue: Int?`, on the first page only:
  - `total` is the open tasks of the seated people, under the same unit, status and person filters as the rows;
  - `overdue` is those with `due_at < now`.

  They use the same scope rules as the list: 403 outside the scope, as today.

### 9.2 My tasks (T2; NOTES 1–5)
- **`InboxItem` gains:**
  - `action: TaskAction`: `APPROVE`, `RECOMMEND`, `GIVE_OPINION` or `ANSWER`. It comes from the role and the step's kind, with the rule of `TaskDescriptions` (REVIEW step → RECOMMEND), so it is the word the decision dialog uses.
  - `from: Named?`: the person behind the latest action of the instance before the task was created (submit, resubmit, an approval, a forward or delegation, a question). It is null for a restricted memo and for a task the engine created alone.
  - `watching: Boolean`: whether the person watches the memo (a semi-join on `memo_watch`'s key); false when restricted.
- **`InboxMemo` gains** `type: Named?`, the memo type's name; null when restricted.
- **`POST /api/v1/inbox/tasks/query`** (operationId `queryMyTasks`):
  - **Body:** `InboxQuery { q?: String (1–200), types?: UUID[] (≤ 10), due?: OVERDUE|SOON|LATER|NONE, sort?: DUE|NEWEST|OLDEST (default DUE), cursor?: String, limit?: 1–100 (default 50) }`.
  - **Answer:** `InboxPage` with `total: Int?` (first page only) and `dueSoonBefore: Instant`.
  - **Signed in:** the caller's own tasks.
  - **Errors:** 422 for an invalid body (Problem Details); 429 from `INBOX_FILTER_PER_USER` when `q` is present.
  - **Rate limit:** only a request with `q` takes a token, at the search suggestion's rate.
  - **Filters and the read rule:**
    - `q` matches the reference (prefix, case-insensitive) or the subject (`ILIKE`, words escaped);
    - `types` matches `memo.memo_type_id`.
    - Both are a `SubjectFilter` (research Q2) that includes the read rule, so **restricted rows never match a `q` or `types` filter**.
    - `due` and `sort` are workflow columns.
  - **`dueSoonBefore`:** the end of the next working day in the organisation's business calendar (`Calendars`), so "Due tomorrow" on a Friday is Monday's.
  - **Sort orders and keysets:**

    | Sort | Order | Keyset |
    |---|---|---|
    | DUE | `coalesce(due_at, 'infinity') asc, id asc` | as today |
    | NEWEST | `created_at desc, id desc` | as today |
    | OLDEST | `created_at asc, id asc` | — |

  - **`GET /inbox/tasks`** stays as it is. Its rows gain the new fields, and it never returns `total`.
- **Index** (`workflow/V19__task_mine_due_idx.sql`): `workflow_task (tenant_id, assignee_id, (coalesce(due_at, 'infinity'::timestamptz)), id) WHERE state = 'OPEN'`. This is the "inbox by due" index Phase 3 E05 design §9 names, but no migration made it. It is a plain `CREATE INDEX` in its own migration, as `V2__open_tasks_index.sql` and `V12__task_due.sql` were. On the `load` stage's V2 volume it builds in seconds; the upgrade runbook notes it.

### 9.3 Home (T3; X1, NOTES 1)
- **`GET /api/v1/inbox/summary`** (operationId `inboxSummary`, signed in, `Cache-Control: no-store`) answers `InboxSummary { tasks, overdue, dueThisWeek, inReview, returned }`:
  - `tasks`: the caller's open tasks;
  - `overdue`: those with `due_at < now`;
  - `dueThisWeek`: those due before the end of the current working week in the business calendar (Home's "none due this week");
  - `inReview` and `returned`: the caller's own memos in `IN_REVIEW` and `RETURNED`.
- **`GET /memos?box=sent`** gains `status=IN_REVIEW|RETURNED`. It is the same index (`memo_tenant_initiator_box_idx`); any other box with `status` is a 422.
- **`BoxItem`** gains `returned: { at: Instant, by: Named, remark: String? }?` for a RETURNED memo: the latest RETURN or SEND_BACK action of the instance, one batched history read per page (`WorkflowQueries.lastReturns(instanceIds)`). The initiator reads the same remark on the memo's note sheet today.

### 9.4 Unchanged
- Bulk (`POST /inbox/bulk`), claim, release and watch.
- `GET /me/actions`.
- `GET /dashboards/approvals`.
- `GET /me/notifications`.
- `GET /saved-searches`.
- The contract and the client are regenerated in each backend task (`./gradlew :backend:updateContract`, `pnpm --filter web generate:api`).

## 10. Authorisation
No permission or rule is added. Every new read is the caller's own data, or the team scope as today (deny by default, ADR-0027).

| Endpoint | Anonymous | Signed in | Team scope (`inbox.team.read` or a head seat) | Notes |
|---|---|---|---|---|
| `POST /inbox/tasks/query` | 401 | own tasks | — | `q` and `types` match only memos the caller may read |
| `GET /inbox/summary` | 401 | own counts | — | Counts own tasks (restricted ones too: they are the caller's tasks) and own memos |
| `GET /inbox/watching` (+status, total) | 401 | own watches, readable only | — | unchanged rule |
| `GET /inbox/team` (+total, overdue) | 401 | 403 without a scope | rows and counts in scope; 403 for a unit outside | unchanged rule |
| `GET /memos?box=sent&status=` | 401 | own memos | — | 422 for `status` on other boxes |

The authorisation matrix files are `authz/redesign-e04-tasks.yaml` (T2) and `authz/redesign-e04-summary.yaml` (T3). T1 extends `p3-e05-inbox.yaml`'s Watching and Team rows.

## 11. Audit
- **Nothing new.** Every new endpoint is a read of the caller's own lists, and lists are not audited (Phase 3 E05). Bulk keeps its one `inbox.bulk.performed` entry; claim, release and watch keep theirs.
- **The reading pane** reads the same memo view as the memo page. Whatever that page records (the document-open audit when the document is opened, E05's last seen), the pane records the same, and no more (§7, the 300 ms rest).

## 12. Tenancy and data
- **No new table**, so no new RLS policy.
- **One index** (T2), `tenant_id` first.
- **The new queries** run in `transactions.readInTenant` like the old ones. The cross-tenant tests extend the existing ones (`MemoInboxIT`, `MemoWatchIT`, `TeamViewIT`): tenant B's tasks, watches and memos never appear in tenant A's rows, totals or summary.
- **Migration:** expand-only. The index is additive; new fields are optional for old clients; `GET /inbox/tasks` stays.

## 13. Performance budget
The volumes are those of `MemoPerformanceIT` (10,000 memos in review, 300 tasks and 500 sent memos for the reader) and the `load` stage's V2. T1–T3 add:
- 2,000 open tasks for a heavy approver;
- 5,000 watched memos for one reader;
- a unit of 500 seated people.

Each new statement gets an `EXPLAIN (ANALYZE, BUFFERS)` review, recorded in the log.

| Read | p95 budget (CI, 2× headroom) | Volume | How |
|---|---|---|---|
| `POST /inbox/tasks/query`, first page with total, each sort, each filter | < 150 ms | 300 and 2,000 tasks | §9.2's index; the subject filter is a semi-join on `memo`'s primary key; the count shares the predicates |
| … with `q` | < 150 ms | 2,000 tasks | `ILIKE` only over the caller's own tasks' memos (bounded by the semi-join), never the tenant |
| `GET /inbox/summary` | < 100 ms | 2,000 tasks, 500 sent | three counts on `workflow_task_inbox_idx` and the due index; two on `memo_tenant_initiator_box_idx` |
| `GET /inbox/watching`, first page with total | < 150 ms | 5,000 watches | `memo_watch_user_idx`; the count joins the read rule |
| `GET /inbox/team`, first page with total and overdue | < 300 ms | 500 people, V2 | the existing query and its count |
| `GET /memos?box=sent&status=` | < 150 ms | 500 sent | `memo_tenant_initiator_box_idx` (status is its third column) |

- **Gatling:** `InboxLoadSimulation` moves to `POST /inbox/tasks/query` (due first, then with a type filter) and adds `GET /inbox/summary` once per page view. `SearchAndTeamLoadSimulation` adds `GET /inbox/watching`. The `load` stage's budgets are unchanged: inbox p95 300 ms, team 300 ms. T14 runs `load.yml` by hand on `master` before the epic closes.
- **The web side:**
  - Home renders its title without waiting and makes at most nine reads in parallel, each card on its own. The summary is shared with the badge, so it is already in the cache when Home opens from another page.
  - The first route stays within NFR P5, 250 KB gzip (190.1 KB after E03 T6):
    - the badge's query is on the first route;
    - Home is the index route's chunk;
    - the tabs are lazy chunks of the Inbox route;
    - the reading pane, the filter popovers and the phone Filters sheet load on first use.
  - Each task records the figure in the log.

## 14. What the boards leave out, kept
- **Blocked tasks** ("Waiting for reassignment") and their reason on My tasks rows. A restricted row stays selectable for Claim and Release, as today.
- **"Acting for …", "Shared" and "Claimed by …"** notes, as the boards draw them.
- **The `mine` / `verify` / `involved` list** in the address for My actions.
- **The Team tab's** `unit` and `status` addresses, which the Dashboard links to.
- **Home's shortcuts** to My security, Users and Platform status leave Home; each is in the sidebar or the account menu. Nothing is removed from the app (§1 of the overview).
- **The Home and Dashboard boundary** (NOTES): the Dashboard's own changes are E06's. Home only reads `dashboards/approvals`.
- **Your committee work** (IMPROVEMENTS 58) waits for E11.

## 15. Tests and guards
| Layer | What |
|---|---|
| Backend ITs | Per §9: rows, filters, sorts, totals, `dueSoonBefore`, the restricted-row rule for `q` and `types`, cross-tenant, the rate limit, the summary's five counts, the box's `status`, `returned` |
| Performance ITs | Per §13 |
| Component tests | Per tab and per Home card: rows, empties, filters, axe, phone cards, Select mode |
| E2E | `e2e/smoke/home.spec.ts` (new, T10) and `e2e/smoke/inbox.spec.ts` (new, T5, extended by each tab), the CSP fixture on every visit. The journeys that use the Inbox: `inbox-team`, `committee-actions`, `search`, `legacy-import`, `shell` |
| Visual | Inbox and Home baselines re-rendered at T14 (mode `all`). The nightly visual job is expected to be red on the Inbox until then |

The details are in `test-plan.md`.

## 16. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `contracts/openapi.json`, `web/src/api/generated/**` | T1, T2, T3 | Never merged by hand: on a conflict, take `master`'s file, run `./gradlew :backend:updateContract` and `pnpm --filter web generate:api`, and commit the result |
| `workflow/internal/TaskQueryStore.kt` | T2 (changes `open`, adds the subject filter, sort and count), T1 (adds `countOpen` at the end), T3 (adds `countsOf` at the end) | T1 and T3 only append functions; on a conflict keep both. T2 lands its `open` changes without reordering the file |
| `workflow/WorkflowQueries.kt` | T2 (`myTasks` takes the query), T3 (appends `myTaskCounts`, `lastReturns`) | Append; T2 keeps the old `myTasks` signature as an overload for `GET` |
| `memo/internal/MemoInbox.kt` | T2 (`InboxItem`, `InboxMemo`, `tasks`), T3 (`BoxItem`, `box`) | Different sections; merge `master` often |
| `memo/internal/MemoControllers.kt` | T2 (`InboxController`), T3 (`MemoListsController`) | Different classes. T3's new controller goes in its own file (`InboxSummaryController.kt`) |
| `memo/internal/MemoListStore.kt` | T2 (type name in summaries), T3 (box status) | Different functions |
| `memo/MemoPerformanceIT.kt` | T1, T2, T3 | Each adds its own test methods and seed helper; keep both on a conflict |
| `perf/…/InboxLoadSimulation.kt`, `SearchAndTeamLoadSimulation.kt` | T2, T1 | T2 owns the first, T1 the second |
| `features/inbox/InboxPage.tsx` | T5 owns; T6, T7, T8, T9 one import each (their tab); T13 the layout | Tabs mount through a map T5 writes (`tabs.tsx`); later tasks change their own entry |
| `features/inbox/inbox-params.ts` | T5 | Every parameter is defined in T5; later tasks only read |
| `features/inbox/InboxList.tsx`, `components/page/{FilterButton,SortButton,BulkBar}.tsx`, `DataTable.tsx` | T4 | Later tasks pass props; a missing prop is added additively, in its own commit. `DataTable` is shared with E05–E09: additive only, merge `master` often |
| `features/inbox/*-messages.ts` | each tab its own file (`my-tasks-messages.ts`, `watching-messages.ts`, `team-messages.ts`); T5 the frame's (`inbox-messages.ts`) | No shared messages file between tab tasks |
| `lib/preferences.ts`, `AppShell.test.tsx`, `search.test.tsx`, `e2e/smoke/security.spec.ts` | T5 | Both keys at once; E05 uses `nextTask` and adds nothing |
| `features/inbox/BoxTab.tsx` | T5, then T11 (Sent's filter) | — |
| `features/home/*` | T10, then T11 | T11 fills the cards T10 lays out with placeholders hidden |
| `features/meetings/MyMeetings.tsx` (`MyMeetingsCard`) | T10 (Home's card) | E09 owns the My meetings page; only the card's component changes here |
| `routes/_shell.tsx`, `components/shell/AppSidebar.tsx`, `ui/sidebar.tsx` (`SidebarMenuBadge`) | T11 | One prop and the label's hidden words |
| `main.tsx` (the query client's `mutationCache`) | T11 | One handler; T6 of E03 also edited this file, now merged |
| `lib/use-media-query.ts` | T13 (`WIDE_QUERY`) | Append |
| `i18n/catalogue-parts.json` | T10 (`home`), T5 (the `inbox` part's prefixes) | Union |
| `i18n/messages/*.json` | all | `ar.json` by unioning keys, then `pnpm --filter web i18n` |
| `e2e/smoke/inbox.spec.ts` | T5 creates; T6–T9, T12, T13 append | Append, don't reorder |
| `e2e/smoke/home.spec.ts` | T10 creates; T11 appends | Append |
| `e2e/__screenshots__/**` | T14 only | — |
| this folder's `log.md`, `components/README.md` | all | Append |

**Across epics:**
- **E05's NOTES 11** (`unread`) changes `MemoInbox.kt`, `MemoWatches.kt` and the task query. It should start from `master` after T1 and T2 have merged, or merge them first.
- **E05's memo migration** (last seen) is in the `memo` module. E04 adds no memo migration, so the version numbers do not collide; T2's one migration is in `workflow` (V19).
