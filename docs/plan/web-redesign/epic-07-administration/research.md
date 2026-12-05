# E07 Administration — research

> The overview gives E07 no research question of its own (`../overview.md §6`) and no ADR. What follows came up while reading the 54 administration boards (desktop and phone) against the code, on 2026-12-05. Versions are the repository's; nothing is taken from memory.

## Versions
- No package is added. The admin pages use the kit E02 built (`web/src/components/README.md`), the frame E03 built and the admin kit T1 builds (`components/admin/`). `@base-ui/react` stays on the lockfile's version.
- Backend: no new library. The new reads follow the patterns E04 T1 (first-page totals) and E05 T6 (DoA members) used.
- No `docs/dependencies.md` row is needed.

## What exists (read for this plan)
- **Web.** 21 admin routes under `routes/_shell/_signedIn/admin.*`, with their pages in eight feature folders:
  - `features/admin/` (Overview, Users, Security, Branding, Language, Audit; `admin-messages.ts`, `admin.test.tsx`);
  - `features/access/` (User detail, Roles, Classification; `access-messages.ts`, also read by the memo aside and Home);
  - `features/memo-types/` (list, editor with Settings / Fields / Numbering tabs, Numbering page);
  - `features/workflows/` (list, builder, DoA, Queues, Substitutions, Calendar);
  - `features/memo/WorkflowTasksPage.tsx` (Open tasks) and `features/memo/DistributionListsPage.tsx`;
  - `features/notifications/MailSettingsPage.tsx` (Email); `features/imports/` (list and batch);
  - `features/forum-types/` (committee types: **E09**, which reuses T1's shell).
- **Four `VersionPanel`s** (`MemoTypePage`, `WorkflowDefinitionPage`, `DoaPage`, `ForumTypePage`) each draw their own version picker, state line, Submit / Approve / Send back / New draft and refusal handling. The overview asks for one shell first (§3 "E07"). They differ in small ways, all kept as props of the shell: DoA and workflows have no "Save" (they save with Submit or have their own Check); a workflow conflict keeps the local work (Reload / Copy JSON); retire takes no remark.
- **Refusals.** Most admin dialogs toast their refusals (`onProblem`), against Rules §6. The kit's `FormDialog form` keeps them inside ("Not done").
- **Navigation.** `app/navigation.ts` has `adminSections` (People and access, Memos, Workflows, Settings, Records, Overview, Open tasks) with each page's `audience`. Nothing draws section links today; each page links back to the Overview.
- **API.** Every admin page has its endpoints. What the boards show and the API does not answer is the X list of the overview (§5) plus four reads found here (below).

## The reads the boards need (API first, all in T2)
| # | Board | Need | Today |
|---|---|---|---|
| X1 | Tasks, AdminOverview | Totals on Open tasks: all, waiting for reassignment (blocked), overdue | `AdminTaskPage{items, nextCursor}`, no total. E04 T1 generalised `TaskQueryStore.countOpen` for Team |
| X2 | Tasks | The memo type's name on each row; blocked tasks first | `AdminTaskSubject{id, reference, restricted, title, type}` (`type` is the subject kind) |
| X3 | Tasks (Reassign) | Eligibility per candidate before submit | `POST …/reassign` refuses after submit (`engine/Guards.kt`) |
| X6 | Doa (simulator) | Acting-for: who stands in for a holder, until when | `DoaSimulationMember{kind, id, title, holder, onRoute}` (E05 T6); substitutes not read |
| X8 | DistributionLists, Queues | The current holder of a position member, or "Vacant"; the person's job title | `ListMemberView{id, kind, name}`, `QueueMemberView{positionId, positionTitle, user}` |
| X9 | WorkflowBuilder | "14 memos run on it" per version | `VersionSummary` has no count |
| X10 | MemoNumbering | Whether a series counts per unit (the unit picker) and when it resets | `NumberSeriesView{counters, series, types}` |
| X11 | Audit, OpAudit | A label for the object ("Credit proposal", "Arif Rahman") | `AuditEventResponse` carries type and id only |
| E07-a | MemoNumbering | Missing numbers in their formatted form ("CR/2026/0139") | `NumberRegisterView.missing: long[]` |
| E07-b | Doa (rules) | Who holds each position in a rule's groups | `DoaVersionResponse.positions` maps id → title only |
| E07-c | OrgEmail, AdminOverview | The log's Failed tab and its count | `GET /admin/mail-log` takes `cursor`, `limit` only |
| E07-d | AdminOverview, Users | The count of locked accounts; counts on the status tabs | `GET /admin/users` filters by `status`, with no total |

E07-a to E07-d are small reads of the same kind as the X list (first-page totals, a field derived from data the endpoint already loads). Building them keeps the boards whole; leaving them out would cut a tab or a badge. They ride in T2 with the X list so that no screen task touches the contract (the owner's rule, 2026-12-05).

## Questions answered while planning
- **Q1. Where do section links come from?** From `adminSections` in `navigation.ts`: a page shows its section's links when its address is one of the section's pages, and only those the viewer may open (`visibleTo`). A detail page (a user, a memo type, a workflow) shows its back link instead. With one visible link the row is hidden. No route needs a new `staticData`. (Built in T1.)
- **Q2. Can the versioned-editor shell cover all four editors?** Yes, with props for the differences above (`conflict: 'reload' | 'keep'`, `draftActions`, `publishedActions`, `reasons`, `locked`). The page owns its query, form and mutations; the shell owns the state line, the bar, the review dialogs, refusals and the unsaved-changes guard. (Built in T1, used by T5, T7, T8 and E09.)
- **Q3. Read-only mode with Base UI controls.** A disabled `<fieldset>` disables native inputs, textareas and buttons but not Base UI's Checkbox, Switch, RadioGroup, Select or Combobox (they render buttons with their own state). `useEditable()` gives each its `disabled`. (`components/README.md`, T1.)
- **Q4. Bundle.** The section links mount in `_shell.tsx` above every page, so their strings are in a small `sectionMessages` file and the labels reuse navigation's messages; the rest of the kit's strings are in the new `adminKit` catalogue part (routes `/admin`, `/patterns`). First route unchanged (NFR P5).
- **Q5. Overview's "Versions to review".** Read from the lists the page can already call (memo types, workflows, DoA versions, committee types), filtered to IN_REVIEW and not submitted by the viewer. No new endpoint; the lists are small (tens of rows).
- **Q6. D4, Email retries.** `MailDelivery.MAX_ATTEMPTS = 8` (`notification/internal/MailDelivery.kt`); saving checks the format only; only "Send a test email" reaches the server. The board's "the server checks the settings when you save" is not used (overview §3).
- **Q7. D3, Branding and step-up.** Updating branding does not ask for step-up today and the boards do not either. Kept.
