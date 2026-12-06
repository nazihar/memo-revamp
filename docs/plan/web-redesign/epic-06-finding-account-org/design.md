# E06 Finding things, account and organisation — design

## 1. Goal
Bring ten screens to their boards on the Screens canvas page (`docs/design/web-ui/canvas/project/*.dc.html`, desktop and phone): Search, Saved searches (`Saved`), Notifications, the Approvals dashboard (`Dashboard`), My security (`Security`), Notification settings (`Prefs`), Sign in (`SignIn`, eleven screens), Platform status (`Status`), Organisation (`Org`) and `Position`. Rules: `Rules.dc.html` §1–8 (components, lists, forms, wording, accessibility); NOTES "Behaviour notes", "Home and Dashboard", items 6–7 and "Committees on the existing screens" (notifications and settings).

Four things hold for every page:
- **API first** (the owner's rule, 2026-12-05): every contract change is T2 (§5), landed before the screens that read it. No screen task changes `contracts/openapi.json` or `web/src/api/generated/**`.
- **Nothing is removed** (overview §1). What the boards leave out stays (§9).
- **Refusals stay where the action was** (Rules §6): in the dialog's "Not done" alert, under the field, or on the page; never only a toast.
- **The core catalogue shrinks, it does not grow** (§3.1): sign-in reads core, and the Arabic core is at 13.1 of 15 KiB.

## 2. What exists and what replaces it
| Today | After E06 |
|---|---|
| Search: a draft of filters with Apply, the filter panel only from 1024 px, 20 per batch, facets that collapse to the chosen value | The board's layout: "Search in" as pills in the query bar, the 240 px filter column from 1024 px (a bottom sheet below), filters that apply on change, facets that keep the other values with their counts (E06-c), 50 per batch on desktop and 25 on phones (§4.1) |
| Saved searches: "“q” · N filters" | Criteria as chips with the types' and units' names (E06-d), newest first, a ⋯ sheet on phones |
| Notifications: one flat list, 20 per batch, no filters, no second line | All / Unread and five categories, grouped by day, a second line from the server's context (E06-a, E06-b), Mark as read per row, Show more (§4.2) |
| Notification settings: checkboxes | Switches with each category's description, Security locked, the radios as the email control for Memos you follow (§4.2) |
| Approvals dashboard: Me first, figures stacked, the table added under each chart | First unit by default and Me last, four tiles, a two-column grid of figures, "Show as table" in place of the chart (§4.3) |
| Sign-in: the code step with a recovery toggle, strings in core | Eleven screens as drawn, the recovery code its own screen, Copy all and Download for recovery codes, the tenant's password minimum (E06-h), strings in a `signIn` part (§4.4) |
| My security: the password form inline, "New authenticator" leaves the shell | Change password in a dialog; a new authenticator in a dialog behind "Confirm it is you" (E06-i); devices with relative times (§4.5) |
| Platform status: `StatusBadge` Up / Degraded / Down | An overall banner in words, each service with what it does and what stops when it is down, Check again (§4.6) |
| Organisation: a button row per unit, the tree stacked over the panel on phones | Add position first, the rest in a ⋯ menu; sub-units; drill-down on phones; refusals under their fields (§4.7) |
| Position: holders and an object-only history | Code, unit path, "Vacant since", held-by phases, a history with holder and reporting-line changes and Show more (E06-e to E06-g) |

## 3. Shared parts (T1)
Landed first, so that no two screen tasks edit the same shared file.

### 3.1 Catalogue parts
Each Arabic part stays under 15 KiB gzip (`scripts/catalogue-size.mjs`). Measured on 2026-12-06: Arabic core 13.1 KiB, `notificationKinds` 3.2, `search` 1.8, `dashboard` 1.5, `mySecurity` 0.8.

| Part | Routes | Prefixes | Change |
|---|---|---|---|
| `signIn` (new) | `/login`, `/reset-password`, `/invitation`, `/me/security` | `login`, `reset`, `enrol`, `invitation`, `password`, `recoveryCodes`, and the new `signIn` | **Moved out of core** (3.8 KB raw in Arabic). `routes/_auth.tsx` gets a `CatalogueGate`, so the sign-in frame asks for core and `signIn` at once (no waterfall); `stepUp.*` stays in core (the step-up dialog opens anywhere). My security reads `password`, `recoveryCodes` and `enrol` for its dialogs, hence its route |
| `org` (new) | `/org` | `org` | **Moved out of core** (108 keys, 4.2 KB raw). `picker.*` stays in core (the picker is on many pages) |
| `status` (new) | `/status` | `health` | **Moved out of core.** `/status` is under `_shell`, whose gate already loads a route's parts; signed-out visitors get it too |
| `notificationSettings` (new) | `/me/notifications` | `notificationSettings` | The settings page's new words (descriptions, the email line, the radios' hints) |
| `notificationKinds` | `/notifications`; the bell and Home ask for it on demand (`useCataloguePart`) | adds `notificationsPage` | The page's new words: filters, day groups, the second lines |
| `search` | `/search` (Saved searches included) | `search` | Grows with the board's words (about 25 keys) |
| `dashboard` | `/dashboards` | `dashboard` | Grows (tiles, "Show as chart", "On time", P90) |
| `mySecurity` | `/me/security` | `security` | Grows (dialogs, relative times) |
| core | every page | the rest | **No E06 key is added to core.** After the moves the Arabic core is expected near 11 KiB; T1 records it, each task records the parts it grew, T10 records all |

A part that fails to load falls back to the default messages after one retry (today a gate waits for ever: `LocaleProvider` has no `catch`), so sign-in never hangs on a part (threat model). T1 checks that no page outside those routes uses a moved key (a grep of the ids plus the pseudo-locale run on the shell, Home and the memo page), and moves the keys between parts by the prefixes only: no message id changes, so `ar.json` needs no edit for the move.

### 3.2 Kit additions
- **`CopyButton`** (`components/ui/copy-button.tsx`): an icon or text button that writes a value to the clipboard and says "Copied" in a polite live region (and a toast where a page already toasts); for recovery codes (sign-in and My security) and the enrolment key. `FinalRecord`'s own copy button is left as it is (E05's file).
- **`downloadText(name, text)`** (`lib/download-text.ts`): a Blob, an `<a download>` click and `URL.revokeObjectURL` at once; nothing is stored. For "Download as text" (recovery codes).
- **Day groups** (`lib/day-groups.ts`): Today, Yesterday, Earlier this week, Older, in the person's time zone (`org-today` rules), for Notifications; the times use E04's `shortWhen` / `relativeWhen` (`features/inbox/when.ts`, imported, not moved).
- **`e2e/smoke/finding-account.spec.ts`** with its helpers in `e2e/finding-account.ts` (`as` for the head of a unit, an approver, the organisation administrator, a branch administrator; `WIDTHS`; `at(width)`), the way E09 T1 made `committee-pages.spec.ts`. One block per page, appended by each screen task. The close's pass uses `e2e/focus.ts` (E04 T14, #344).
- **Gallery:** a "Copy and download" row in the patterns page (the copy button and its live region, a recovery code list), so the visual job sees it once.

## 4. The pages
Every list uses `DataTable` (or `AdminList`) with Show more, 50 per batch on desktop and 25 on phones (NOTES "Behaviour notes"); every form is a `FormDialog form` with refusals inside; dialogs become bottom sheets below 640 px (`FormDialog`); phones follow the `*Phone` boards; back links are `staticData.back` or `BackLink` above the title.

### 4.1 Search and Saved searches (T3; E06-c, E06-d)
- **Search** (`search/SearchPage`): the title and its lead; the query bar with "Search in" (Details, Notes, Documents) as pills inside it; the filter column at 240 px from 1024 px (Status, Type and Unit facets with counts, Date, Amount, Origin), a bottom sheet with Clear and "Show results" below (E06-D2). Filters apply on change: a tick runs the search once, after a 300 ms pause (the same pause as typing), so rapid ticks make one request (decision 6). Facets keep every value with its count (E06-c). The count line reads "{n} results" ("2,000+ results" when `capped`). Rows: the subject as the link, the status and Imported badges, then the number (mono) · type · unit · Updated; snippets with their matches, clamped to two lines on phones; "Found in a note by …". The footnote "Only memos you are cleared to read are shown." Show more by cursor.
  - **Save this search** (`SaveSearchDialog`): the name with "n / 100" (the input's limit becomes 100, research Q8), "What is saved" as chips, the privacy hint; a refusal `SAVED_SEARCH_LIMIT` shows the board's `atLimit` alert with the link to Saved searches inside the dialog (decision 8). "Search saved." toast with "View saved searches".
  - **Phone:** the field fills the width with Save beside it; a scrolling chip row: Filters · n, the chosen values as removable chips, the sort (Relevance, Newest).
- **Saved searches** (`search/SavedSearchesPage`): New search (primary); one row per search with its name, the criteria as chips (words, status, types and units by name from E06-d, dates, amount, sources, origin, sort), "Saved {date} · changed {date}", Open, and Rename and Delete as icon buttons named "Rename {name}" and "Delete {name}"; newest first (in the browser). Rename is a dialog with "Only the name changes" and the counter; Delete confirms naming the search. Empty: "No saved searches yet" with Go to Search (also on phones, E06-D4). Phones: rows with a ⋯ `ResponsiveMenu` (Open, Rename, Delete), the delete confirmation in the same sheet.
- Kept: words in `#q=` only (the route drops `?q`); the POST; recent searches; the prompt, "Searching…", capped hint, rate-limited, timeout and invalid states; the field errors of `checkDraft`; stale results dimmed with `aria-busy`; the count in a live region; the chips for date, amount and Search in; the label cache; `from=search` on links; If-Match on rename and delete with the 412 sentence.

### 4.2 Notifications and Notification settings (T4; E06-a, E06-b)
- **Notifications** (`notifications/NotificationsPage`): the header with Mark all as read (disabled when the unread count is 0) and Settings; All and Unread ({n}) as tabs; category chips (All kinds, Memo approvals, Meeting invitations, Memos you follow, Security, Access and administration) that combine with the tab; both in the address (`?show=unread&category=…`, fixed words only). Groups by day (§3.2) with an Older group (E06-D6). Each row: the unread dot (red for the urgent kinds: overdue, edit not saved), the category's tile (Meeting invitations has its own, E06-D7), the text from `notificationText`, the second line (below), the time; "Mark as read" on unread rows; screen readers hear "Unread:" first. Opening a row marks it read and navigates with `from=notifications` where the target supports it. Show more by cursor (overview D7).
  - **The second line** (`notificationsPage.context.*`), from `NotificationView.context` (E06-b), by kind group: a task ("{subject} · {step}"), overdue or a reminder ("Due {when}"), a mention ("{author}: “{excerpt}”"), a meeting ("{meeting} · {starts}", "as a guest"), minutes ("{meeting}"), an action ("{title}"), a granted role ("For {unit}"), a sign-in ("{browser} on {system} · Check your devices", from `device` through `device-label.ts`; no place, decision 2). No context (old rows, a memo no longer readable, a recused reader) gives no second line, never a placeholder.
  - **Phone:** the tabs, then one scrolling row of category pills (all six, E06-D5), rows with the category and time as the meta line, Mark all read and the settings icon in the header.
  - Empty: "Nothing unread." on Unread, "Nothing here yet." on All, "No {category} notifications." with a chip on.
- **Notification settings** (`notifications/NotificationPreferencesPage`, `WatchSettings`): a table of the five categories with In the app and Email as switches, each category with its description; Security locked on with the lock and "Always on, to protect your account"; "Emails go to {email}. Changes save as you make them."; a switch saves at once and says "Notification settings saved." (a failure turns the switch back and says so in the row). **Memos you follow:** the email column's switch is replaced by the radios Daily digest / At once / Never with their hints (decision 9, E06-D8), and "Follow memos I create or act on" (the app's verb, E06-D9). Phones: one card per category.
- **Not changed:** the bell and its panel (E03), Home's card (E04), `MailSettingsPage` (E07). They keep reading `notificationText`; the second line is the page's only.
- Kept: loading, error and retry; unknown kinds' generic text; items without a link; the watch settings' failure toast; `mandatory` preferences locked.

### 4.3 The Approvals dashboard (T5)
- **Scope** (`dashboard/scope.ts`): with no `scope` in the address and a unit available, the page replaces the address with the first unit; Me is listed last (NOTES "Home and Dashboard"). `useScopeOptions` keeps its export and its first unit option, which Home's Your unit reads (E04).
- **Layout** (`ApprovalsDashboardPage`): the filter row with the scope (`ComboboxSelect`, E06-D10), the period as a segmented group on desktop and a Select on phones (12 weeks, 4 weeks, 26 weeks, in the app's order, E06-D11), and the "Showing: {unit}, {from} – {to}" line (also on phones). Four tiles: Pending now, Overdue (with View list), Decided, Created ("{n} more than decided"). Then a two-column grid: Pending by age, Pending by person (on time and overdue stacked, overdue in `--critical`, a legend; hidden for Me as today), Cycle time (median to "9 in 10 within" as a dot-and-range), Throughput (two lines with end labels). Captions become sub-lines ("Working days waiting · 38 tasks").
- **"Show as table"** replaces the chart and becomes "Show as chart"; each figure keeps its summary sentence as its description, so a screen reader never needs the chart (E06-D12 for the phone board, which has neither the button nor tooltips).
- **Phone:** stacked cards; person rows with the name over the bar; Overdue keeps View list.
- Kept: the 403 "You may not see the figures of this unit" with Show my figures; scope and weeks in the address; "Unit n" for unnamed units; View list to Inbox › Team or My tasks; empty figures' sentences; right-to-left charts; the CSP-safe Recharts setup; `periodStart` from the organisation's today. `Figure.tsx` is also committee analytics' (E09 T11): its props stay; the dashboard's new forms are in `charts.tsx`.

### 4.4 Sign-in (T6; E06-h, X14)
Eleven screens in `AuthLayout` (the card on desktop; no card, 44 px targets and 16 px inputs on phones; language and theme at the top):

| Screen | Route and state | What changes |
|---|---|---|
| signin | `/login` | "Forgot your password?" beside the Password label; the error alert as drawn; rate-limited alert kept |
| code | `/login`, `MFA_REQUIRED` | The six-box OTP; "Use a recovery code instead"; "Sign in as someone else"; the wrong-code and rate-limited alerts kept (E06-D13) |
| recovery | `/login`, `MFA_REQUIRED` | Its own screen (today a toggle): one field, placeholder `XXXXX-XXXXX` (E06-D14), Back to the code |
| reset | `/reset-password` | Email, "Email me a link", Back to sign in |
| sent | `/reset-password` | "If an account exists … expires in 30 minutes" |
| newpw | `/reset-password#token=` | One field, the hint with the tenant's minimum (E06-h); the expired link goes back to reset with its notice, as today |
| done | `/reset-password` | "You were signed out everywhere", Go to sign in |
| enrol | `/login/enrol-mfa` | The QR (`<img src="data:…">`, as today) beside the key grouped in fours with Copy; "Code from the app" |
| codes | `/login/enrol-mfa` | The ten codes, Copy all, Download as text, "I have saved them" gating Continue (to `/` or `next`) |
| invite | `/invitation#token=` | "Join {organisation}", "Invited as {name} ({masked email})" (E06-D15), the password with the hint |
| expired | `/invitation` | "This invitation is no longer valid" and what to do |

- **Single sign-on (X14):** nothing is built; the place of the button and "or with email" above the form is noted for Phase 1b E01.
- **The password hint** reads the tenant's minimum from `GET /auth/password-rules` (E06-h) and the server's `TOO_SHORT` names it; the hint is never hard-coded.
- Kept: the same answer for every wrong sign-in; rate-limit wording on every screen; the expired reset link's notice; enrol's loading and failure states and its single start; `next` with its guard; the redirect by session state; the enrolment gate; masked email; the branded logo; `dir="ltr"` on codes and keys; autocomplete `username`, `current-password`, `new-password`, `one-time-code`.
- **Shared with E08:** `AuthHeading`, `FormAlert`, the kit's `InputOTP` and `link-token.ts` keep their exports and props.

### 4.5 My security (T7; E06-i)
- **Password:** a summary row ("Last changed …" when known, else the row's words) with Change password opening a dialog: current and new password, the hint with the minimum, submit always enabled with "Enter your current password." and the minimum's message as field errors, the server's `INCORRECT`, `BREACHED`, `CONTAINS_IDENTITY` under their fields; step-up as today; on success the devices list refetches (research Q8) and says the other devices were signed out.
- **Two-step sign-in:** On (with New recovery codes and Set up a new authenticator) or Off (the app's text, kept). **New recovery codes** asks for step-up, then shows the codes in a dialog with Copy all, Download as text and "I have saved them". **Set up a new authenticator** opens a dialog in the page: step-up first (E06-i), then the QR and key, then the code, then the new recovery codes, with the warning that the old authenticator and codes stop working (decision 10). Cancelling before the code keeps the old authenticator.
- **Signed-in devices:** Device ("Chrome on Windows", "This device"), Address (`dir="ltr"`), Signed in, Last active (relative: "Now", "Yesterday, 21:40", E04's `relativeWhen` and `shortWhen`), Sign out (not for this device); phones as cards "Last active {when} · {address}". Signing out a device asks first and needs no step-up (it only removes access).
- Kept: the Off state, the step-up rules, the 404 on a session already gone, the sign-in alerts' link here.

### 4.6 Platform status (T9)
`health/HealthPage`: the title and lead; "Last checked {time}" with Check again (a refetch; the 15 s polling stays); the overall banner: "Everything is working" / "Some services are not working" / "The service is not working", each with its sentence; one row per service with what it does, what stops when it is not working, and its state in words: Working, Not working, Not set up on this server (E06-D16). Unknown component names show as sent. Signed-out visitors see the same page in the signed-out frame. `components/StatusBadge.tsx` is not changed (the meeting pages use it); the page stops importing it.
- Kept: loading, "could not be reached", the 503 body read as the answer, `<time dateTime>`, Arabic.

### 4.7 Organisation and Position (T8; E06-e to E06-g)
- **Organisation** (`org/OrgPage`): on desktop the tree (Find a unit, matches as "{name} ({code})", "No {unit} matches.") beside the unit's panel; with no unit in the address it opens the first top unit and replaces the address (decision 12). The panel: path, name, code, since; Add position (primary) and a ⋯ menu (Add sub-unit, Rename, Move, Close; Move hidden on a top unit) by `canManage`; Positions (title, Head badge, code, holder or Vacant, since) with a summary that does not count with terms (E06-D18: "Positions: 5 · Vacant: 1" is written as two labelled values); Sub-units; Change history with Show more (E06-f) when the reader may see it (`audit.read` or `org.manage` there), absent otherwise, as today (E06-D19). New top unit in the page header for an organisation-wide `org.manage`; Add legal entity kept.
  - **Dialogs:** New top unit, Add sub-unit and Rename (Name, Code); Move (the unit Combobox limited to the legal entity, E06-D20); Close (Closes on); Add position (Title, Code, Head of the unit). Refusals under their fields where they name one (`DUPLICATE_CODE` under Code, a taken head under Head), the rest in "Not done" (E06-D21); a 412 refetches and says so (research Q8).
  - **Phone:** no tree: the path as links, the sub-units as a list to drill into, Find a unit at the top; the unit's ⋯ as a bottom sheet; Add position beside the Positions heading; positions as rows.
- **Position** (`org/PositionPage`): Back to the unit; title, Head badge, code, Closed with its date or Since; Held by (the current holder and since, "Vacant since {date}" from the newest ended assignment, or Nobody when closed); Reports to with since, a link to that position (E06-D22); the unit with its path (E06-g); "Held by, over time" (person, from, until or Ongoing, Current / Upcoming / Past / Cancelled in words) with End and Cancel record per row by the app's rules; the history with holder and reporting-line changes and Show more (E06-e, E06-f).
  - **Dialogs:** Assign (person, from), Edit (title, code, head), Close, End (first day without the position), Change the reporting line (position, from; "The current line ends where the new one starts."), Cancel record (destructive, names the person). Refusals: `OVERLAP` under From, `DATES` under the date, `CYCLE` under Position, `DUPLICATE_CODE` under Code; `CANCELLED`, `NOT_EMPTY`, `USER_OVERLAP`, `USER_INACTIVE`, `CLOSED`, `OTHER_ENTITY` in "Not done".
  - **Phone:** a ⋯ sheet for Edit and Close, Assign person full width, a ⋯ sheet per holder row.
- **History entries in words:** "Moved from {old} to {new}" with the units' names from the tree the page holds (today's "parentId: uuid → uuid"), and the assignment and reporting-line entries by their `objectType` (E06-e).
- Kept: legal entities; the empty organisation's sentence; closed units without actions; the organisation's terms (`useTerms`) in every sentence; scoping by `canManage` per unit (a branch administrator changes their branch only); default dates from the organisation's today; the two calls of a reporting-line change; `PeoplePicker` as it is.

## 5. API changes (T2), all expand-only
| # | Change | Endpoint / view | Who may call | Audit |
|---|---|---|---|---|
| E06-a | Filters on the list | `GET /api/v1/me/notifications?unread=true&category=…` (`category` repeatable, one of `NotificationCategory`; unknown → 400), the same keyset cursor | The signed-in person, their own rows only (as today, on top of RLS) | None (a read) |
| E06-b | Context at read time (ADR-0074) | `NotificationView.context: NotificationContext?` `{subject, step, dueAt, excerpt, excerptBy, meeting, startsAt, timeZone, guest, actionTitle, unit}` (all optional). Filled per page by `NotificationContextSource` beans (a published SPI in `notification`, implemented by `memo`, `meeting`, `minutes`, `actions` and `authz`), batched per source, each checking the reader's access **now** with the rule of the page the link opens. Two ids join `params` at write time: `noteId` on `MEMO_MENTIONED`, `unitId` on `ROLE_GRANTED`. Nothing else is stored; emails and the outbox are unchanged | Same | None |
| E06-c | Facets that keep the other values | `SearchPageView.facets`: each facet counted with every filter but its own. When a status, type or unit filter is set, one more `search_find` call without those three; the facets are counted in memory from it. Shape unchanged | Same as `POST /search` (the reader's scope) | The search's one audit entry, as today |
| E06-d | Labels for saved searches | `SavedSearchView.labels: {types: [{id, name}], units: [{id, name}]}`, names as they are now; an id no longer known is left out (the chip says "A type no longer in use") | The owner, as today | None |
| E06-e, E06-f | Position history with holders and lines; a cursor | `GET /api/v1/org/history/{type}/{id}/page?cursor&limit` → `OrgHistoryPage{items, next}`; for a position the items join `org.position`, the position's `org.assignment` and its `org.reporting_line` entries, newest first; `OrgHistoryEntry.objectType` added. `getOrgHistory` stays, marked deprecated, until a later contract step | As `getOrgHistory`: `audit.read`, or `org.manage` on the object | None |
| E06-g | The unit's path on a position | `OrgPositionDetail.unitPath: OrgUnit[]` (top unit first) | `directory.read`, as the position | None |
| E06-h | The password's minimum | `GET /api/v1/auth/password-rules` → `{minLength, maxLength}`: public, the tenant by host, rate-limited per address with the invitation lookup's bucket; `TOO_SHORT` field errors carry `minLength` | Anyone (as the sign-in pages) | None |
| E06-i | "Confirm it is you" before replacing the authenticator | `POST /auth/mfa/enrolment` and `…/confirm` require a fresh step-up (`stepUp.require()`) when the account is already enrolled; the first enrolment (a partial session) is unchanged | The signed-in person | `identity.user.mfa_enrolled` as today; the step-up's own entry |

- **Tenancy and RLS:** no new table; every read runs in `readInTenant` with the reader's id. **Migrations:** none, unless decision 4's index is needed (then one non-transactional Flyway migration builds it per partition with `CONCURRENTLY` and attaches it).
- **Authorisation:** a new matrix `backend/src/test/resources/authz/r-e06-finding.yaml` (the filters and context for the owner only; a second person's notification never in the page; the position history page by `audit.read`, `org.manage` on the unit, a reader 403; password rules for anonymous; re-enrolment 403 `step-up-required` without a fresh step-up).
- **Contract:** regenerated with `./gradlew updateContract` and `pnpm --filter web generate:api`. T2 pushes this section's contract first on its branch, so screen tasks can build against it; none merges to `master` before T2.

## 6. Performance budget
| What | Budget | Volumes | How |
|---|---|---|---|
| `GET /me/notifications` with filters and context, 50 rows | p95 ≤ 80 ms | 20,000 notifications for the person over 13 months, 5 % unread | The user index and the cursor; one batched query per context source; `NotificationPerformanceIT` (the follow-up carried since Phase 1a, `STATUS.md`) |
| `POST /search` with a facet chosen | p95 ≤ 300 ms (the existing budget) | 1,000,000 memos, every reader profile | One extra candidate call only when a facet is chosen; `SearchPerformanceIT` gains the profile |
| `GET /saved-searches` | p95 ≤ 30 ms | 50 per person | Labels in one query per kind |
| Org history page | p95 ≤ 50 ms | 500 entries per position | The audit trail's object index, three object types, keyset |
| `GET /auth/password-rules` | p95 ≤ 10 ms | — | The cached security settings |
| The web | First route unchanged (NFR P5 ≤ 250 KB gzip); core shrinks (§3.1); each E06 route's chunk recorded at T10 | — | No new package; parts as §3.1 |

## 7. Background work
None. Notifications are still written in the business transaction; context is read, never stored.

## 8. Design defects (fixed in the boards or NOTES at the close, T10; recorded in the log)
Numbered for this epic. Overview D7 (Show more; five categories) applies to `Notifications` as written.

| # | Where | Problem | Fix |
|---|---|---|---|
| E06-D1 | `Search` | "Amount (BDT)": no currency in the contract | "Amount" |
| E06-D2 | `SearchPhone` | "Show 6 results" needs a search per tick | "Show results" (decision 6) |
| E06-D3 | `Search` | Clear filters on the empty state with no filter on | Only when filters are on (Rules) |
| E06-D4 | `SavedPhone` | No empty state | The desktop's, with Go to Search |
| E06-D5 | `NotificationsPhone` | No Access and administration pill; the pills cannot combine with Unread | The tabs, then six category pills |
| E06-D6 | `Notifications` | "Show older"; no group older than this week | Show more; an Older group (overview D7) |
| E06-D7 | `Notifications`, phone | Meeting invitations without a tile colour; "undefined" as its label on the phone | Its own tile; the label from the catalogue |
| E06-D8 | `Prefs` | An email switch for Memos you follow beside the radios that do the same | The radios only (decision 9) |
| E06-D9 | `Prefs` | "Watch memos …" where the app says follow; Access and administration's description names changes that are Security's | "Follow memos …"; the description fixed |
| E06-D10 | `Dashboard`, phone | The scope as a native select | `ComboboxSelect`, as the app |
| E06-D11 | `DashboardPhone` | Periods in the order 12, 4, 26 weeks; no "Showing" line; Overdue without View list | The desktop's order, line and link |
| E06-D12 | `DashboardPhone` | No "Show as table", no tooltips | As desktop (Rules: every chart has both) |
| E06-D13 | `SignIn` | No error on the code and recovery screens; no rate-limited, loading or failed states | The app's alerts and states |
| E06-D14 | `SignIn` | 8-character recovery codes | `XXXXX-XXXXX` (10 characters) |
| E06-D15 | `SignIn` (invite) | The invited address in full | Masked, as the lookup answers |
| E06-D16 | `Status` | "Not in use for your organisation" | "Not set up on this server" |
| E06-D17 | NOTES "Operator console" | Says the console uses `AuthLayout` | It uses `PlatformFrame` and shares `AuthHeading`, `FormAlert` |
| E06-D18 | `Org` | "5 positions, 1 vacant", "2 sub-units" count with terms (ADR-0032) | Labelled values without counted terms |
| E06-D19 | `Org`, `Position` | Change history shown to everyone | Only with `audit.read` or `org.manage` there |
| E06-D20 | `Org` (Move) | A native select of every unit | The Combobox, limited to the legal entity |
| E06-D21 | `Org` (Move), all | A 403 refusal under the field; "Not saved" as the alert's title | In "Not done" |
| E06-D22 | `Position` | Reports to links nowhere (`href="#"`); an unreachable `forbidden` alert; End offered on rows the app does not end | The position's page; the alert removed; the app's rule |
| E06-D23 | `Notifications` | A mention and a followed memo's update under Memos you follow; the sign-in's place | Under Memo approvals, as the server files them (decision 3); browser and system (decision 2) |

## 9. What the boards leave out, kept
- **Search:** words only in the fragment; recent searches; the prompt, Searching, capped, rate-limited, timeout and invalid states; field errors; stale dimming and the live count; date, amount and Search in chips; the label cache; `from=search`.
- **Saved searches:** loading and error; If-Match and the 412 sentence; the toasts; opening through `locationOf`.
- **Notifications and settings:** loading, error and retry; unknown kinds; items without a link; mandatory preferences; the watch settings' failure.
- **Dashboard:** the 403 state and Show my figures; the address; "Unit n"; View list targets; empty figures; right-to-left charts.
- **Sign-in:** rate-limit wording; the expired reset link; enrol's loading, failure and single start; `next`; the enrolment gate; the redirect by state; masked email; the logo; left-to-right codes.
- **My security:** the Off state; the step-up rules; the 404 of a session already gone.
- **Platform status:** loading, unreachable, the 503 body, signed-out visitors, polling.
- **Organisation and Position:** legal entities; the empty organisation; the closed unit; the organisation's terms; per-unit scoping; the refusals the boards do not draw; the organisation's today; Find a unit's matches.

## 10. Tests and guards
- **Component:** each page's states (empty, loading, failed, refused, by role) and dialogs (validation, refusals inside, focus to the first error), axe on each; the kit additions (§3.2).
- **Backend:** `NotificationFiltersIT`, `NotificationContextIT` (each source; access lost after the notice; a recused reader; an action title only to who may read the action; the outbox unchanged), `NotificationPerformanceIT`, `SearchFacetsIT`, `SavedSearchLabelsIT`, `OrgHistoryPageIT`, `PasswordRulesIT`, `MfaReenrolStepUpIT`; `RecusalLeakIT` extended to `context`; `authz/r-e06-finding.yaml`; `OpenApiContractTest`.
- **E2E:** `finding-account.spec.ts` (new, T1; each page at 1280 and 390 px with axe and the CSP fixture, by role); the journeys updated where labels or structure move: `search`, `notifications`, `dashboard`, `auth`, `security`, `health`, `org`, `shell` (the bell and the account menu), `home` (Your unit, saved searches), `platform` (the sessions table), `legacy-import` (lands on Search), `pseudo-locale`.
- **Visual:** `e2e/visual/{search,org,shell}.spec.ts` re-rendered and a new `e2e/visual/account.spec.ts` (Notifications, Notification settings, the dashboard for a unit, sign-in's signin, code, codes and invite screens, My security) at T10 (mode `all`); the dashboard shots move from `inbox.spec.ts` into it. The nightly visual job fails on these pages until then.

## 11. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `i18n/catalogue-parts.json`, `routes/_auth.tsx` (the gate) | **T1 only** | Screen tasks add keys under their prefixes, never parts |
| `components/ui/copy-button.tsx`, `lib/download-text.ts`, `lib/day-groups.ts` | T1 owns; T4, T6, T7 use | A change a screen needs goes in that task's PR with a kit test |
| `features/auth/{AuthLayout,RecoveryCodeList,password-messages,link-token}.ts(x)` | T6 owns; T7 uses `RecoveryCodeList` and `password-messages` | Keep exports (E08 uses `AuthHeading`, `FormAlert`, `link-token`) |
| `features/auth/EnrolMfaPage.tsx` | T6 | T7's dialog reuses its steps through an exported part (`EnrolSteps`), made by T6; if T7 merges first, T7 makes it and T6 adapts |
| `features/me/device-label.ts` | T7 owns; T4 uses | Keep the export |
| `features/notifications/notification-messages.ts` | T4 | Keep `notificationText`, `nmv.unreadItem`, `templateLabel`, `statusLabel` (Home, the bell, E07's Email page) |
| `features/notifications/{NotificationBell,BellPanel,MailSettingsPage}.tsx` | none | Not changed |
| `features/search/{search-params,SearchButton,SearchPalette}.ts(x)`, `recent-searches.ts` | T3 | Keep `locationOf`, `listSavedSearchesOptions` use, the palette (Home, the shell) |
| `features/dashboard/{scope.ts,Figure.tsx}` | T5 | Keep `useScopeOptions` (Home's Your unit) and `Figure`'s props (committee analytics) |
| `features/org/PeoplePicker.tsx` | none | Not changed |
| `components/StatusBadge.tsx` | none | Not changed |
| `contracts/openapi.json`, `web/src/api/generated/**` | **T2 only** | Never hand-merged: after merging `master`, regenerate |
| `backend/src/test/resources/authz/r-e06-finding.yaml` | T2 | — |
| `e2e/smoke/finding-account.spec.ts` | T1 creates; T3–T9 append | Append, don't reorder |
| `e2e/smoke/shell.spec.ts`, `home.spec.ts` | the task whose page a step reads | Edit only that step |
| `i18n/messages/en.json`, `ar.json` (and the pseudo-locales) | all web tasks | `pnpm --filter web i18n` after merging; `ar.json` by unioning keys |
| `e2e/visual/*` and baselines, `docs/design/web-ui/**` | T10 only | — |
| This folder's `log/` | all | One file per task (`log/TNN.md`) |
