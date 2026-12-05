# E07 Administration — tasks

Each task is one PR. Sizes: S up to 2 days, M up to a week, L up to two weeks. Main files are under `web/src/` or `backend/src/main/kotlin/com/memo/` unless the path says otherwise; tests sit beside them. The files several tasks touch, and how to merge them, are in `design.md §10`.

**API first** (the owner's rule, 2026-12-05): every backend and contract change of E07 is in **T2**, landed as one PR before the screens that read it. No screen task changes `contracts/openapi.json` or `web/src/api/generated/**`; a screen that finds it needs one more field asks the T2 owner (or, after T2 has merged, a follow-up backend PR) instead of adding it.

**The plan rides in T1's PR** (the owner's rule, 2026-11-29). Every E07 worktree branches from `master` after T1 has merged.

| # | Task | Size | Group | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **The admin kit, and this plan.**<br>• Section links (`sectionLinksFor`, `SectionLinksNav`, mounted in `_shell.tsx`).<br>• `AdminList` (tabs with counts, live filter, empty box, "No … matches." with Clear the filter), `RowMenu`, `AdminEmpty`, `matchesFilter`.<br>• `VersionedEditor` (picker, state line, bar by state, Approve and Send back dialogs, refusals, conflicts, unsaved guard), `VersionStateBadge`, `VersionPicker`, `versionEditable`.<br>• Read-only mode (`ReadOnlyFieldset`, `useEditable`, `EditOnly`, `ReadOnlyNote`); `ChangesTable`.<br>• The `adminKit` catalogue part; the gallery section; `shell.spec` and `patterns.spec` journeys | M | A | — | new `components/admin/*`, `routes/_shell.tsx`, `features/patterns/{AdminKitSection,PatternsPage}.tsx`, `i18n/{catalogue-parts.json,catalogue-parts.ts,locales.ts}`, `styles/index.css`, `components/README.md`, `e2e/smoke/{shell,patterns}.spec.ts`; this folder |
| T2 | **All of E07's API** (backend; X1, X2, X3, X6 simulator, X8, X9, X10, X11, E07-a to E07-d; design §5).<br>• Open tasks: totals, type name, `sort=blocked`, the reassign check with the guard shared with reassign.<br>• Simulator acting-for; list and queue holders and job titles (N+1 fixed); running memos per workflow version; `countPer` and `reset`; formatted missing numbers; DoA position holders; the audit object label; the mail log's status filter and total; the users' total and counts.<br>• Partial indexes only where `EXPLAIN` asks; `authz/r-e07-admin.yaml`; contract and client regenerated; web fixtures gain the fields | L | A | — | `workflow/internal/{WorkflowAdminController,AdminSubjects,TaskQueryStore,DoaAdminController,DoaMatcher,DoaVersions,QueuesAdminController,DefinitionsAdminController}.kt`, `workflow/engine/Guards.kt`, `memo/internal/{MemoListStore,DistributionLists,MemoNumberingAdmin}.kt`, `audit/internal/AuditQueryController.kt`, `notification/internal/MailAdmin.kt`, `identity/{UserDirectory.kt,admin/AdminUsersController.kt}`; tests `MemoReassignIT`, `MemoPerformanceIT`, `DoaSimulationIT`, `DoaMembersIntegrationTest`, `MemoCopiesIT`, `NumberingIT`, `AuditExportIT`, `MailAdminIT`, `MigrationIT`; `test/resources/authz/r-e07-admin.yaml`; `contracts/openapi.json`, `web/src/api/generated/**` |
| T3 | **Overview and Open tasks** (design §4.1).<br>• "Waiting for you" from X1, E07-c, E07-d and the version lists; the 19 entries by section with their sentences (D1, D2).<br>• Open tasks on `AdminList`: tabs with counts, type, blocked first, approver filter, row menu.<br>• Reassign with eligibility per candidate (X3); Release.<br>• Its part of `e2e/smoke/admin-pages.spec.ts` | M | C | T1, T2 | `features/admin/AdminHomePage.tsx`, new `features/admin/overview-messages.ts`, `features/memo/WorkflowTasksPage.tsx` → new `features/admin/tasks/{OpenTasksPage,ReassignDialog,tasks-messages}.tsx`, `routes/_shell/_signedIn/admin.{index,workflow.tasks}.tsx`; e2e `memo.spec` (Open tasks), `admin-console.spec`, `admin-pages.spec` (appended) |
| T4 | **People and access** (design §4.2).<br>• Users with status tabs (counts once T2 is in), the filter, the row menu, Invite in a dialog; actions in `user-actions.tsx`.<br>• User detail's header actions, Clearance, Give a role with Where, Revoke.<br>• Roles' permission dialog in five groups with tags and the missing labels; built-in roles read-only.<br>• Classification with the arrows fixed (D3), refusals in dialogs, the reorder alert | L | B | T1; T2 before its PR merges (the counts) | `features/admin/UsersPage.tsx`, new `features/admin/{user-actions.tsx,users-messages.ts}`, `features/access/{UserDetailPage,RolesPage,ClassificationsPage}.tsx`, `features/access/access-messages.ts` (keep keys others read), `admin.test.tsx` → `users.test.tsx`, `access.test.tsx`; e2e `access.spec`, `admin-console.spec`, `admin-pages.spec` (appended) |
| T5 | **Memo types and the editor** (design §4.3).<br>• The list on `AdminList`: tabs, filter, row menu, Switch off confirmed.<br>• The editor on `VersionedEditor`: Settings, Form (fields and template), Numbering, Changes on `ChangesTable`; "Example" for the sample (D5) | L | B | T1 | `features/memo-types/{MemoTypesPage,MemoTypePage,SettingsTab,FieldsTab,NumberingTab,TemplateBlock,messages,settings}.tsx`, new `features/memo-types/{FormTab,ChangesTab,changes}.tsx`, `memo-types.test.tsx`; e2e `memo-types.spec`, `templates.spec`, `admin-pages.spec` (appended) |
| T6 | **Numbering and distribution lists** (design §4.4).<br>• Numbering: register on load, rows linked, formatted missing numbers, unit picker by `countPer`.<br>• Distribution lists: holders or Vacant, job titles, switch off confirmed, `NAME_TAKEN` under Name | M | C | T1, T2 | `features/memo-types/NumberingPage.tsx`, `features/memo/DistributionListsPage.tsx` → `features/admin/lists/*`, `features/memo/access.test.tsx` (its list tests move); e2e `memo-types.spec` (numbering steps), `access-and-copies.spec` (list steps), `admin-pages.spec` (appended) |
| T7 | **Workflows and the builder** (design §4.5).<br>• The list on `AdminList` (D10: no Import in its footer).<br>• The builder on `VersionedEditor` with `conflict="keep"`: picker and notes (running memos from X9), view tabs, check banner, badged nodes, Step and Simulate panel, Check / Import / Export / Retire in the bar | L | B | T1; T2 before its PR merges (X9) | `features/workflows/{WorkflowDefinitionsPage,WorkflowDefinitionPage,DefinitionMigration}.tsx`, `features/workflows/builder/*`, `workflow-messages.ts` (append), `workflows.test.tsx`; e2e `builder.spec`, `workflow.spec` (version heading), `admin-pages.spec` (appended) |
| T8 | **Delegation of authority** (design §4.6).<br>• Versions on the shell; rule summaries; groups with holders (E07-b); the simulator with acting-for (X6) | M | C | T1, T2 | `features/workflows/{DoaPage,DoaRulesEditor,doa-messages,doa-names}.ts(x)`, new `features/workflows/doa/*`, `doa.test.tsx`; e2e `authority.spec`, `admin-pages.spec` (appended) |
| T9 | **Queues, Substitutions, Business calendar** (design §4.7).<br>• Queues with holder chips (X8); Substitutions' tabs, Cancel it, Move open tasks; the calendar's month grid, day dialog and example line | M | C | T1, T2 | `features/workflows/{QueuesPage,SubstitutionsPage,CalendarPage}.tsx`, new `features/workflows/calendar/*`, `calendar.test.tsx`, new `queues.test.tsx`; e2e `workflow.spec` (calendar steps), `admin-pages.spec` (appended) |
| T10 | **Settings and the Save bar** (design §3.6, §4.8).<br>• `SaveBar` in the kit.<br>• Security (cards, aside, impact warning), Email (summary, Change dialog, platform server, log tabs from E07-c, D4), Branding (three contrast checks, D9; preview), Language and terms (two Save bars, D6; time-zone combobox) | L | B | T1; T2 before its PR merges (Email's Failed tab) | new `components/admin/SaveBar.tsx`, `features/admin/{SecuritySettingsPage,BrandingPage,LanguagePage}.tsx`, new `features/admin/settings-messages.ts`, `features/notifications/MailSettingsPage.tsx`, new `lib/time-zones.ts`; e2e `platform.spec`, `notifications.spec` (`Mail server` label), `admin-pages.spec` (appended) |
| T11 | **Audit and imports** (design §4.9).<br>• Audit with labels (X11), the diff, the export dialog; `audit-messages.ts`.<br>• Imports list and the batch page (step pills, rows, read-only once closed) | M | C | T1, T2; T10 (`lib/time-zones.ts`) for the batch's time zone | `features/admin/AuditPage.tsx`, new `features/admin/audit-messages.ts`, `features/imports/{ImportsPage,BatchPage,ReasonDialog,messages}.tsx`, `imports.test.tsx`; e2e `legacy-import.spec`, `shell.spec` (auditor), `admin-pages.spec` (appended) |
| T12 | **Close.**<br>• Visual baselines re-rendered (mode `all`); the full e2e suite green in CI and against dev; the nightly green on `master`; the bundle within P5.<br>• `admin-pages.spec` at 390, 800 and 1280 px in light, dark and Arabic; the keyboard and 400 % reflow pass.<br>• D1–D10 fixed in the boards, NOTES and Rules; unused admin messages removed; `components/README.md`; ASVS rows; the log; STATUS | M | D | T1–T11 | `web/e2e/__screenshots__/`, `e2e/visual/{memo-types,imports,org}.spec.ts`, `docs/design/web-ui/canvas/project/*.dc.html`, `docs/design/web-ui/NOTES.md`, `components/README.md`, `docs/security/asvs-checklist.md`, `docs/plan/STATUS.md` |

## Parallel
- **Group A, now:** T1 (this PR) and **T2**. T2 starts at once from `master` in its own worktree; it touches no web file but the generated client and the fixtures of the views it extends.
- **Group B, once T1 has merged, beside T2:** T4, T5, T7 and T10. They need only the kit. T5 needs no API at all. T4, T7 and T10 each read one T2 field (Users' counts, running memos, Email's Failed tab): they build against `master` and **merge after T2**, pulling the regenerated client in; nothing of theirs waits on T2 until that last step.
- **Group C, once T2 has merged:** T3, T6, T8, T9 and T11, each in its own worktree. T11 also takes `lib/time-zones.ts` from T10 (or creates it, if T10 has not merged; the second to merge keeps one copy).
- **With 3–4 builders:** start **T2, T5, T7, T4** (the API and the two largest editors); then T10; then Group C as T2 lands, T3 first (the Overview needs the most of T2).
- **Group D:** T12 after all of them.
- **Where they meet:** `en.json` and `ar.json` (union, then `pnpm --filter web i18n`); `admin-pages.spec.ts` (append); `admin-messages.ts` and `admin.test.tsx` (each moves its own page out); `workflow-messages.ts` (append). No two tasks own the same page.
- **The local stack.** Only one worktree runs the local Compose stack at a time (overview §2), with the lock at `/e/tmp/memo-stack.lock`. T2 runs on Testcontainers and needs the stack only for the journeys.
- **Cross-epic:** E09's committee type editor uses `VersionedEditor` and `ChangesTable` (its `aside` for "Who this affects"). E04 and E05 touch none of these files; `features/memo/WorkflowTasksPage.tsx` and `DistributionListsPage.tsx` are admin pages that only live in the memo folder.

## Acceptance criteria
- **T1:**
  - **Given** an administrator on Roles, **then** a "People and access" nav lists Users, Roles and Classification with Roles current; on a user's page there is none.
  - **Given** an auditor, **then** no section links show (one page per section at most).
  - **Given** a list filtered to nothing, **then** "No {thing} matches." with Clear the filter; **given** no rows at all, **then** the dashed box with its action.
  - **Given** a draft with unsaved changes, **when** Submit is pressed, **then** "Save the changes before submitting." and nothing is sent.
  - **Given** a version in review submitted by someone else, **when** Send back is pressed with no remark, **then** "Say what needs to change." and the focus is in the remark.
  - **Given** a refusal (`SAME_PERSON`) on Approve, **then** it shows in the dialog as "Not done", and the dialog stays open.
  - **Given** a 412 on Save, **then** the conflict alert shows and the page reloads the version.
  - **Given** a published version, **then** its fields are greyed and disabled, add and remove buttons are gone, and the note says why.
  - First route unchanged (P5); the `adminKit` part ≤ 15 KiB gzip.
- **T2:**
  - **Given** 10,000 open tasks, **then** the first page of Open tasks carries `total`, `blocked` and `overdue` equal to the counts of the full lists, and its p95 is ≤ 150 ms; with `sort=blocked` the blocked tasks come first across pages.
  - **Given** a restricted subject, **then** `typeName` is null.
  - **Given** candidates already on the route, inactive, not cleared, the initiator and the current assignee, **then** the check gives each its reason, and a reassign to any of them is refused with the same reason.
  - **Given** a holder with a substitute in force on the simulated date, **then** the member carries the substitute and the last day; never for the initiator's own approval.
  - **Given** a caller without `directory.read`, **then** holders are absent; with it, a vacant position has no holder.
  - **Given** a workflow with memos on versions 6 and 7, **then** each `VersionSummary.running` counts RUNNING and RETURNED instances on it.
  - **Given** an audit entry whose payload has a name, **then** `objectLabel` is that name; otherwise null.
  - **Given** tenant B's session, **then** none of the new reads return tenant A's data.
  - Old clients parse every changed view (expand-only); the contract drift check passes.
- **T3:**
  - **Given** two tasks waiting for reassignment and one failed email, **then** "Waiting for you" shows both lines with their counts and links; with nothing waiting, the box says so.
  - **Given** the Reassign dialog, **when** a candidate on the route is chosen, **then** the reason shows and the dialog will not submit.
- **T4:**
  - **Given** a built-in role, **then** its dialog is read-only with the note.
  - **Given** a refusal on Deactivate, **then** it shows in the dialog.
  - **Given** Classification, **then** Move up moves the level up.
- **T5:**
  - **Given** a published memo type, **when** New draft is pressed, **then** a draft opens editable and Changes says "No changes."
  - **Given** a draft that renames a field, **then** Changes lists it with before and after.
  - **Given** the last active type, **when** it is switched off, **then** the refusal shows in the confirmation.
- **T6:**
  - **Given** a list with a vacant position, **then** the member reads "Vacant".
  - **Given** a series counted per unit, **then** the unit picker shows; otherwise it does not.
- **T7:**
  - **Given** a conflict on Save, **then** the local work stays with Reload and Copy JSON.
  - **Given** a built-in workflow, **then** it is read-only with its reason.
  - **Given** 14 memos on version 7, **then** the notes say so.
- **T8:**
  - **Given** a holder away with a substitute, **then** the simulator names the substitute and the last day.
- **T9:**
  - **Given** a planned substitution, **then** "Cancel it" ends it after a confirmation; an ended one has no actions.
  - **Given** the calendar, **then** the example line's date skips weekends and holidays.
- **T10:**
  - **Given** unsaved changes on Security, **when** leaving the page, **then** the guard asks; **when** Save asks for step-up and it is cancelled, **then** nothing changes and no alert shows.
  - **Given** a failed email, **then** the Failed tab lists it with its count.
- **T11:**
  - **Given** an audit entry about a user, **then** the row shows the user's name beside "User".
  - **Given** a closed batch, **then** its page is read-only with its note.
- **T12:** the overview's §10 exit criteria for E07: every admin page matches its boards at the three widths, in light, dark and Arabic; axe clean; CSP fixture clean; the visual baselines re-rendered; the bundle within P5.
