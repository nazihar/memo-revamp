# E07 Administration — design

## 1. Goal
Bring the 20 administration pages (Overview, Open tasks, Users, User detail, Roles, Classification, Memo types and editor, Numbering, Distribution lists, Workflows and builder, Delegation of authority, Queues, Substitutions, Business calendar, Security, Email, Branding, Language and terms, Audit, Import and batch) to the boards (`docs/design/web-ui/canvas/project/*.dc.html`, desktop and phone) and to the Rules' §9 admin patterns. The committee types and their editor are **E09**; they use T1's shell.

Three things hold for every page:
- **One admin kit** (T1): section links, the admin list, the empty box, the row menu, the versioned-editor shell, read-only mode and the changes table. T10 adds the Save bar.
- **Refusals stay where the action was** (Rules §6): in the dialog's "Not done" alert, or in the bar. No page toasts a refusal.
- **API first** (the owner's rule, 2026-12-05): every contract change is in one backend task, T2, landed as one PR before the screens that need it. No screen task changes `contracts/openapi.json` or the generated client.

## 2. What exists and what replaces it
| Today | After E07 |
|---|---|
| Each admin page links back to the Overview; no section links | Section links under the top bar on a section's pages (T1, mounted once in `_shell.tsx`) |
| Lists as tables with a "Load more", filters as Selects, row actions as buttons | `AdminList`: tabs with counts, a live filter, `DataTable` rows, a row menu (⋯), the dashed empty box and "No … matches." with Clear the filter |
| Four `VersionPanel`s (memo type, workflow, DoA, committee type), each with its own version line, buttons and refusals | `VersionedEditor`: version picker, state line, the sticky bar by state, Approve and Send back dialogs with a remark, refusals in the bar or the dialog, the unsaved-changes guard |
| Read-only versions draw the same controls enabled and refuse on save | `ReadOnlyFieldset` greys and disables; `EditOnly` hides add and remove; a note says why |
| Changes shown as a list of field names (memo types) or not at all | `ChangesTable`: What, Change, Before (version N), After; cards on phones |
| Settings pages each with their own Save button and toasts | `SaveBar` (T10): sticky at the bottom with the unsaved note, Discard and Save; step-up and conflicts inside it |
| Admin dialogs toast refusals | `FormDialog form` with "Not done" |

## 3. The admin kit (T1, built in this PR)
Code: `web/src/components/admin/`. Gallery: `/patterns` → "Admin kit". Strings: the `adminKit` catalogue part, except the section names (`section-messages.ts`, in core, because the row is on every admin page).

### 3.1 Section links (Rules §9 "Section links")
- `sectionLinksFor(viewer, pathname)` finds the section whose page has the current address, lists its pages the viewer may open (`visibleTo(viewer, audience)`; `audience`, not `menuAudience`, so an auditor who may open Numbering sees it), and returns nothing with fewer than two.
- Detail pages (a user, a memo type, a workflow, a batch) have no row; they keep their `BackLink`.
- `SectionLinksNav` is a `nav` named after the section ("People and access"), one underlined link per page, `aria-current="page"` on the current one, scrolling sideways on phones (44 px targets).
- Mounted once, in `routes/_shell.tsx` inside `PageAccessGate` above the `Outlet`. Pages do nothing.

### 3.2 Admin list (Rules §9 "Admin lists", "Empty states")
- `AdminList<T>`: `DataTable`'s props plus `tabs` (label, items with `count`, controlled value), `filter` (label, placeholder, value), `toolbar`, `empty` and `noMatch`.
  - Tabs: segmented on desktop, pills on phones; the count is a chip, and the tab's name reads "In use 2".
  - Filter: a search field that filters as one types (`matchesFilter`: case and accents folded). Filtering is client-side over the loaded rows for lists of up to a few hundred rows (memo types, workflows, roles, lists, queues). Long lists (users, open tasks, audit, imports) pass the text to the server's `q` and keep "Show more".
  - Empty: the dashed box with a title, a sentence and the primary action (`AdminEmpty`). When narrowed: "No {thing} matches." with **Clear the filter** when there is filter text.
- `RowMenu` (⋯, `ResponsiveMenu`): the row's actions in order, the destructive one last after a separator. Named "Actions for {name}".

### 3.3 Versioned-editor shell (Rules §9 "Versions and review")
`VersionedEditor` wraps an editor's body. The page owns its query, its form and its mutations; the shell owns everything around them.
- **Top:** the version picker ("Version {n} · {state}"), and the state's line: who started the draft, who submitted it and when, who published it and when, the reviewer's remark when sent back (amber alert).
- **Bar** (`data-slot="version-action-bar"`, sticky at the bottom; the page scroll keeps the last field above it):
  - DRAFT, editable: "Unsaved changes" or the draft note, the page's `draftActions` (Check, Import), **Save**, **Submit for review**. Submit with unsaved changes says "Save the changes before submitting." and does not submit.
  - IN_REVIEW, the viewer may approve and did not submit it: the review note, **Send back** and **Approve and publish**, each a dialog with a remark (required for Send back). Approve goes through step-up.
  - IN_REVIEW otherwise: "Waiting for review" or "You submitted it; someone else reviews it."
  - PUBLISHED: "Version {n} is open" with **Open version {n}** when a draft or review exists, else **New draft**; the page's `publishedActions` (Export, Retire).
  - RETIRED: the note only.
- **Refusals:** `SAME_PERSON`, `DRAFT_EXISTS` and `WRONG_STATE` have shared words; the page adds its own `reasons`. Field errors (`errors[]`) are listed under "Fix these before saving:" with the page's labels, and given to the fields through `useVersionProblems()`. A 412 or a conflict problem shows the conflict alert and either reloads (`conflict="reload"`, the default) or keeps the local work with the page's `conflictActions` (`"keep"`, the builder's Reload / Copy JSON). A cancelled step-up says nothing.
- **Read-only:** the shell sets `ReadOnlyProvider` from `versionEditable(state, canManage, locked)` and shows why: in review, published, retired, no permission, or the page's `locked` reason (a built-in workflow).
- **Unsaved changes:** `UnsavedChangesGuard` while dirty and not saving.

### 3.4 Read-only mode (Rules §9 "Read-only")
`ReadOnlyFieldset` (disables and greys native controls), `useEditable()` (for Base UI controls, which ignore a fieldset), `EditOnly` (add, remove and move buttons are hidden, not disabled), `ReadOnlyNote`. Built-in roles (T4) and closed batches (T11) use it without the shell.

### 3.5 Changes table
`ChangesTable{changes, against, first, aside}`: each editor works out its own changes against the published version (or the one before); the table shows them. No `against` → "The first version: everything in it is new."; none → "No changes."; `aside` holds a committee type's "Who this affects" (E09).

### 3.6 Save bar (T10)
`components/admin/SaveBar.tsx`, for the settings pages and any page that saves a whole form at once (Security, Email's server, Branding, Language's two parts):
- Sticky at the bottom of the section it saves (pinned on phones), shown while dirty, with the note ("Unsaved changes", or the page's warning such as "37 people will have to set up two-step sign-in"), **Discard** and **Save**.
- Save runs through `useWithStepUp` when the setting needs it; a cancelled step-up leaves the form as it was with no alert.
- A refusal is a "Not done" alert in the bar; field errors go to their fields. A conflict (412) keeps the form mounted, says the settings changed, and offers Reload.
- One `UnsavedChangesGuard` per page even with two bars (Language).

## 4. The pages
Each task owns its pages' files (§10). Every list is an `AdminList`, every dialog a `FormDialog form` with refusals inside, every confirmation of a destructive act says what happens and names the thing. Phones follow the `*Phone` boards: rows with title, meta and badge; actions in the row menu; the bar pinned.

### 4.1 Overview and Open tasks (T3; X1, X2, X3, E07-c, E07-d)
- **Overview** (`AdminOverview`): "Waiting for you" first, only lines with a count: tasks waiting for reassignment (X1 blocked), versions to review (memo types, workflows, DoA, committee types in review that the viewer did not submit; read from their lists), failed emails (E07-c), locked accounts (E07-d), imports in progress. Then the 19 entries grouped by `adminSections` with a sentence each (D1, D2), filtered by `visibleTo`.
- **Open tasks** (`Tasks`): tabs All / Waiting for reassignment / Overdue with counts (X1); columns Memo (reference, title, type name from X2), Step, Approver, Waiting since, Due; blocked tasks first (`sort=blocked`); a filter by approver (`assignee`); the row menu Reassign, Release.
- **Reassign** dialog: a person picker and, under it, each candidate's eligibility from X3 ("Already on the route", "Not cleared for Confidential", "Inactive", "The memo's initiator"); ineligible people cannot be chosen; the reason is said, not just greyed. Action-item tasks keep their subject's title.

### 4.2 People and access (T4)
- **Users:** status tabs (Active, Invited, Locked, Deactivated, All) with counts (E07-d), the filter through `q`, rows with name, username, unit, roles, status; the row menu in the board's order (Open, Reset password, Unlock or Lock, Deactivate last). Invite as a `FormDialog form`. The actions move to `features/admin/user-actions.tsx` so User detail shares them.
- **User detail:** the header holds the account actions (two buttons at most, the rest in ⋯); Clearance in a dialog; Give a role with its Where (unit scope); Revoke with a confirmation naming the role and unit.
- **Roles:** a 560 px dialog with the permissions in five groups, each tagged Admin or Per unit; the committee permissions and `tenant.settings.manage` get their missing labels; built-in roles read-only (`ReadOnlyFieldset`, the note "Built-in roles cannot change. Copy it to make your own.").
- **Classification:** levels in order with Move up and Move down (D3), in-dialog refusals, and a reorder failure as an inline alert above the list.

### 4.3 Memo types and editor (T5)
- **List** (`MemoTypes`): tabs All / In use / Switched off; the filter; rows with name, code, published version, a "Changes in progress" badge; the row menu (Open, Switch off with a confirmation, `LAST_ACTIVE` refused in the dialog).
- **Editor** (`MemoTypeEditor`) on `VersionedEditor`: tabs Settings (four cards), Form (the fields and the template, moved from Settings), Numbering, Changes (`ChangesTable`). The template's states, the field dialog's extras and the financial-year settings are kept. The numbering sample says "Example", not that it continues the counter (D5).
- `e2e/smoke/memo-types.spec.ts` and `templates.spec.ts` read the version heading and find the template on Settings; T5 moves their selectors.

### 4.4 Numbering and distribution lists (T6; X8, X10, E07-a)
- **Numbering** (`MemoNumbering`): the series with their counters; the register loads with the page; register rows link to their memos; missing numbers in their formatted form (E07-a); the unit picker only for a series that counts per unit (X10 `countPer`), with when it resets.
- **Distribution lists** (`DistributionLists`): the list with members; a position member shows its holder or "Vacant" (X8) and a person their job title; switch off with a confirmation; `NAME_TAKEN` under Name.

### 4.5 Workflows and builder (T7; X9)
- **List** (`Workflows`): tabs All / Published / Changes in progress; the filter; "Built-in" badge; the row menu.
- **Builder** (`WorkflowBuilder`): split frame with the canvas and a panel (Step, Simulate); version picker and notes ("14 memos run on it", X9); view tabs Diagram / Steps / JSON / Changes; the check banner; changed nodes badged on the diagram (`DefinitionDiagram changes`); the bar by state from the shell, with Check and Import as `draftActions`, Export and Retire as `publishedActions`; `conflict="keep"` with Reload and Copy JSON; built-in workflows `locked`. Live validation, the Problems list, its live region and the migration panel are kept.
- `builder.spec` ("Versions" toolbar) and `workflow.spec` (the version heading) move their selectors in T7.

### 4.6 Delegation of authority (T8; X6, E07-b)
- Versions: a table on desktop, the picker on phones; the shell's bar and review.
- Rules: each rule's summary sentence; the groups with their positions and who holds them (E07-b).
- Simulator: the members with holder, onRoute and **acting-for** ("Nusrat Jahan, acting for Arif Rahman until 25 Nov", X6); the date taken only for an approval.

### 4.7 Queues, Substitutions, Business calendar (T9; X8)
- **Queues:** members as chips with holder or "Vacant" (X8) and job title; Name and Key validated separately.
- **Substitutions:** tabs Now / Planned / Ended; status per row; "Cancel it" for a planned one; Move open tasks through step-up.
- **Business calendar:** a month grid with a legend (working day, holiday, weekend), a day's dialog, and an example line computed from the calendar ("A task due in 3 working days from today is due on …").

### 4.8 Settings (T10; E07-c)
- **Security:** cards with the limits from `view.limits`, a "What people will notice" aside, the Save bar with the impact warning; Discard kept. `platform.spec` uses "A confirmation lasts (minutes)" and "Save".
- **Email:** a summary card and a Change dialog for the server; "Use the platform's server" with a confirmation; the retry line says 8 attempts (D4); the log with tabs All / Failed (E07-c).
- **Branding:** logo and colours with the Save bar; three contrast checks (D9); a preview in light and dark. No step-up (research Q7).
- **Language and terms:** Defaults and Your terms, each with its own Save bar (D6); the time-zone combobox (`lib/time-zones.ts`, shared with imports); leaving a tab with unsaved edits asks.

### 4.9 Records (T11; X11)
- **Audit:** filters, rows with the object's label (X11) beside its type, a per-field diff in the row's detail; Export as a dialog that warns when filters apply; messages moved to `audit-messages.ts`. `shell.spec`'s auditor test still passes.
- **Imports:** the list (S); the batch page with step pills, the Problems filters kept, the rows table, read-only once closed, abandon with an optional reason.

## 5. API changes (T2), all expand-only
| # | Change | Endpoint / view | Who may call | Audit |
|---|---|---|---|---|
| X1 | Totals | `AdminTaskPage.total`, `.blocked`, `.overdue` on the first page (no cursor) of `GET /admin/workflow/tasks`, from `TaskQueryStore.countOpen` generalised with the filter | `workflow.tasks.reassign` (unchanged) | — |
| X2 | Type name; blocked first | `AdminTaskSubject.typeName?` (null when restricted) from the memo summaries; `sort=blocked\|newest` (default `newest`, today's order) with a two-phase cursor | unchanged | — |
| X3 | Eligibility | `POST /admin/workflow/tasks/{taskId}/reassign-check` `{candidateIds: uuid[1..20]}` → `{candidates: [{userId, eligible, reason?: SAME_ASSIGNEE\|INITIATOR_AS_APPROVER\|ASSIGNEE_IN_ROUND\|INACTIVE\|NO_CLEARANCE}]}`, in the order asked; the per-candidate guard (`Guards.reassignCandidate`) extracted from `engine/Guards.kt` and used by both the check and the reassign | `workflow.tasks.reassign`; refused as the reassign is: 404 for a task not found (or another tenant's), `TASK_NOT_OPEN`, `WRONG_STATE` | None (a read) |
| X6 | Acting-for in the simulator | `DoaSimulationMember.substitute?: {person: Person, until?: date}` via one batched `SubstitutesInForce.inForce(people)` (today); `until` is the substitution's last day (`valid_to` exclusive minus one, null when open-ended); a substitute who is the initiator is left out (SOD-3) | `workflow.doa.manage` / `.approve` (unchanged) | — |
| X8 | Holders | `ListMemberView.holder?: Named` and `.jobTitle?`; `QueueMemberView.holder?: Person` and `.jobTitle?` (a person's job title is the title of the position they hold today); one query each for holders and titles per response (fixes the N+1 in `DistributionListsController.all()`); filled only when the caller holds `directory.read` | unchanged; holder and title need `directory.read` | — |
| X9 | Running memos | `VersionSummary.running?: Int` on `GET /admin/workflow-definitions/{key}` (RUNNING and RETURNED instances grouped by version) | `workflow.definitions.manage` / `.approve` (unchanged) | — |
| X10 | Per unit | `NumberSeriesView.countPer?: TENANT\|UNIT`, `.reset?: NEVER\|YEARLY\|FINANCIAL_YEAR`, from the published types using the series (null when none does) | `memo.types.manage` / `.approve`, `audit.read` (unchanged) | — |
| X11 | Labels | `AuditEventResponse.objectLabel?` from the entry's payload (`after`, then `before`: the first of `name`, `displayName`, `title`, `subject`, `code`, `reference`, `key`; at most 200 characters). The signed export is unchanged | unchanged | — |
| E07-a | Missing numbers formatted | `NumberRegisterView.missingFormatted: string[]` beside `missing`; empty when ambiguous (the series' types differ in the code the number shows, or it shows a unit the counter does not keep) | unchanged | — |
| E07-b | Position holders | `DoaVersionResponse.holders: {positionId: Person}` for the positions in the version's rules; a vacant one is absent; empty in the list of versions | `workflow.doa.manage` / `.approve`; holders need `directory.read` | — |
| E07-c | Failed emails | `GET /admin/mail-log?status=FAILED\|SENT\|PENDING`; `MailLogPage.total` on a status's first page (the whole log is not counted) | `notification.settings.manage` | — |
| E07-d | Account counts | `GET /admin/users/counts` → `{invited, active, locked, deactivated}`, one grouped count; the Users tabs and the Overview read it | `identity.users.manage` | — |

- **Tenancy and RLS:** no new table; every read runs in `readInTenant`. **Migrations:** at most partial indexes where `EXPLAIN` asks for them (`workflow_task (tenant_id, created_at) WHERE blocked`, `workflow_instance (tenant_id, definition_id, version) WHERE status IN ('RUNNING','RETURNED')`), in the workflow module's next free version, created `CONCURRENTLY`.
- **Authorisation:** a new matrix `backend/src/test/resources/authz/r-e07-admin.yaml` for the check endpoint, the counts and the filtered log.
- **Contract:** regenerated with `./gradlew updateContract` and `pnpm --filter web generate:api`; web fixtures of the changed views gain the new fields (nothing renders them until the screen tasks).

## 6. Performance budget
| What | Budget | Volumes | How |
|---|---|---|---|
| `GET /admin/workflow/tasks`, first page with totals, `sort=blocked` | p95 ≤ 150 ms | 10,000 open tasks, 500 blocked | `countOpen` with FILTER clauses in one statement; the partial index if the plan needs it. `MemoPerformanceIT` (open tasks) |
| `POST …/reassign-check` | p95 ≤ 100 ms | 20 candidates, a 40-step route | One read of the route and the candidates; the guard per candidate in memory |
| `POST /admin/workflow/doa/simulate` | within 20 ms of today's | 100 members, 30 substitutions in force | One batched substitutes query |
| `GET /admin/workflow-definitions/{key}` | p95 ≤ 100 ms | 50,000 instances over 10 versions | One group-by on the partial index |
| `GET /distribution-lists` | p95 ≤ 100 ms | 200 lists × 50 members | One holders query per page, no N+1 |
| `GET /admin/audit` | unchanged | — | The label is read from the payload the row already has |
| The admin pages | First route unchanged (NFR P5 ≤ 250 KB gzip); each admin route's chunk recorded in the log | — | The builder canvas, the calendar grid and the diff viewer stay lazy; `adminKit` strings in their own part |

## 7. What the boards leave out, kept
- The builder's live validation, Problems list and its live region; the migration of running memos to a new version; Copy JSON on a conflict.
- The memo type's template states (none, draft, published), the field dialog's extras (help text, options, required-when), the financial-year settings.
- The Security page's Discard.
- The import batch's Problems filters and its per-row detail.
- Release on Open tasks (beside Reassign); action-item tasks on that list.
- Substitutions' Move open tasks.

## 8. Design defects (fixed in the boards or NOTES at the close, T12; recorded in the log)
| # | Where | Problem | Fix |
|---|---|---|---|
| D1 | `AdminOverview` | 18 entries; Records › Audit missing | 19, from `adminSections` |
| D2 | `AdminOverview` | Import under Memos | Under Records, as `adminSections` |
| D3 | `Classifications` vs the app | The app's Move up and Move down show each other's arrow | The app fixed (T4) |
| D4 | `OrgEmail` | "The server checks the settings when you save" | Saving checks the format; "Send a test email" reaches the server; retries say 8 attempts |
| D5 | `MemoTypeEditor` Numbering | The sample "continues the counter", but the preview does not read it | "Example" |
| D6 | `OrgLanguage` | One Save for Defaults and Your terms | Each its own Save bar |
| D7 | Several boards | Toasts say "Saved", "Changes saved", "Published", "Done" | The kit's words: "Saved." for a save, "Done." otherwise; "Submitted for review." |
| D8 | `CommitteeType` vs `MemoTypeEditor` | Version actions in the panel and "v4 · Draft" on one, the bar and "Version 4 · Draft" on the other | The memo type board's form for all four editors |
| D9 | `OrgBranding` | Two contrast checks | Three: text on the primary colour, links on the page, text on the sidebar |
| D10 | `Workflows` | "Import a file" in the list's footer does nothing defined | Removed from the list; Import stays in the builder's draft bar |

## 9. Tests and guards
- **Component:** the kit (`components/admin/admin-kit.test.tsx`, T1, 27 cases); each page's states (empty, narrowed, loading, failed, read-only), its dialogs' validation and refusals, focus to the first error, axe on each.
- **Backend:** `MemoReassignIT` (X3, each reason), `MemoPerformanceIT` (open tasks), `DoaSimulationIT` and `DoaMembersIntegrationTest` (acting-for), `MemoCopiesIT` (holders), `MigrationIT`, `NumberingIT` (X10, E07-a), `AuditExportIT` (labels), `MailAdminIT` (status filter), the users counts; `authz/r-e07-admin.yaml`.
- **E2E:** `shell.spec` (section links, T1), `patterns.spec` (the kit, T1), `admin-console.spec`, `access.spec`, `memo-types.spec`, `templates.spec`, `builder.spec`, `workflow.spec`, `authority.spec`, `notifications.spec`, `platform.spec`, `legacy-import.spec`; a new `admin-pages.spec.ts`, created by the first screen task to merge and appended by the others: each page at 1280 and 390 px, axe and the CSP fixture.
- **Visual:** the admin baselines (`e2e/visual/memo-types.spec.ts`, `imports.spec.ts`, `org.spec.ts`) re-rendered at T12 (mode `all`); the nightly visual job fails on admin pages until then.

## 10. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `components/admin/*` | T1 owns; T10 adds `SaveBar.tsx`; screen tasks import | A change a screen needs goes in that task's PR with a kit test; no restructuring |
| `routes/_shell.tsx` | T1 (the section links) | Nobody else |
| `app/navigation.ts` | T3 (the Overview's sentences, if they move there) | Section membership is fixed by T1; no task reorders `adminSections` |
| `i18n/catalogue-parts.json` | T1 adds `adminKit`; T3 adds `admin` (routes `/admin`, prefixes of the moved pages' messages) if core grows | Each screen task moves its pages' strings into the part when it rewrites them |
| `i18n/messages/en.json`, `ar.json` | all web tasks | `pnpm --filter web i18n` after merging; `ar.json` by unioning keys |
| `features/admin/admin-messages.ts` | T3 (Overview), T4 (Users), T10 (Security, Branding, Language), T11 (Audit) | Each moves its page's ids to a page file (`users-messages.ts`, `audit-messages.ts`, …) and leaves the rest |
| `features/admin/admin.test.tsx` | T3, T4, T10, T11 | Each moves its page's `describe` to a page test file; deleted when empty |
| `features/access/access-messages.ts` | T4 | Also read by the memo aside and Home: keep the keys they use |
| `features/memo/WorkflowTasksPage.tsx`, `DistributionListsPage.tsx` | T3, T6 | In the memo folder but admin pages; no E04 or E05 task touches them |
| `features/workflows/workflow-messages.ts` | T7, T8, T9 | Append; each page's new ids under its own prefix |
| `lib/time-zones.ts` | T10 (new), T11 (imports) | T10 creates it; T11 imports it |
| `contracts/openapi.json`, `web/src/api/generated/**` | **T2 only** | Never hand-merged: after merging `master`, regenerate |
| `backend/src/test/resources/authz/r-e07-admin.yaml` | T2 | — |
| `e2e/smoke/admin-pages.spec.ts` | The first of T3–T11 to merge creates it; the others append | Append, don't reorder |
| `e2e/visual/*` and baselines | T12 only | — |
| This folder's `log/` | all | One file per task |
