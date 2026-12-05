# E07 Administration — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`.

E07 adds:
- one endpoint (the reassign check) and fields and filters on existing reads, all in T2;
- no table and no write path.

So the authorisation, contract and performance layers apply to T2; persistence and RLS apply only as cross-tenant checks of the new reads. T1 and T3–T11 are browser work. The authorisation tests come from the "Who may call" column of `design.md §5`. The state tests come from the kit's states (design §3) and each page's states (empty, narrowed, loading, failed, read-only).

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Unit (web) | `sectionLinksFor` (a section's page, a detail page, one visible page, `audience` over `menuAudience`); `matchesFilter` (case, accents); `versionEditable` | T1 | `ci` web |
| Component | `admin-kit.test.tsx`: section links with `aria-current` and axe; the admin list's tabs, counts, filter, "No … matches." and Clear the filter, the empty box, the row menu's order, phones; read-only; the changes table (table, first, none, phone cards); the versioned editor in every state (draft, sent back, dirty Submit, no permission, approve through step-up, send back's required remark, refusal in the dialog, own submission, published with and without an open version, 412, field problems, cancelled step-up) | T1 | `ci` web |
| Unit (backend) | The per-candidate guard over each reason; the label picker over payload shapes; `until` from an exclusive `valid_to` | T2 | `ci` backend |
| Integration | `MemoReassignIT` (the check's reasons equal the reassign's refusals; 404 for another tenant or a closed task); `MemoPerformanceIT` (open tasks: totals equal the lists, `sort=blocked` across pages); `DoaSimulationIT` and `DoaMembersIntegrationTest` (acting-for, SOD-3); `MemoCopiesIT` (list holders, Vacant, no N+1 by query count); `NumberingIT` (`countPer`, `reset`, `missingFormatted`); `AuditExportIT` (labels); `MailAdminIT` (status filter, total); the users' counts | T2 | `ci` backend |
| Persistence / RLS | A second tenant's session sees none of the new totals, counts, holders or labels (one case per read in the cross-tenant ITs above) | T2 | `ci` backend |
| Authorisation matrix | `authz/r-e07-admin.yaml`: the check (`workflow.tasks.reassign` 200, others 403), the counts (`identity.users.manage`), the filtered log (`notification.settings.manage`), holders with and without `directory.read` | T2 | `ci` backend |
| Contract | The OpenAPI drift check; the regenerated client compiles; new fields optional or additive (old clients parse the views) | T2 | `ci` |
| Migration | Only if T2 adds a partial index: on an empty and a seeded database, `CONCURRENTLY`, and the old app version against the new schema | T2 | `ci` backend |
| Performance | Design §6's budgets: open tasks' first page with totals; the check; the simulator; running counts; distribution lists. `EXPLAIN` of each new statement in the log | T2 | `ci` backend, `load` |
| Component | Each page's states and dialogs: validation, refusals in "Not done", focus to the first error, confirmations naming the thing, read-only notes, axe | T3–T11 | `ci` web |
| End-to-end + CSP | `shell.spec` (section links on Roles, Classification and Queues; none for the auditor) and `patterns.spec` (the kit's filter, no-match, row menu, read-only state and Send back's remark) | T1 | `ci` e2e |
| End-to-end + CSP | `admin-pages.spec.ts` (new, appended by each screen task): each page at 1280 and 390 px with axe and the CSP fixture; the existing journeys updated where labels move: `admin-console`, `access`, `memo` (Open tasks), `memo-types`, `templates`, `builder`, `workflow`, `authority`, `notifications`, `platform`, `legacy-import`, `access-and-copies` | T3–T11 | `ci` e2e |
| Accessibility | axe with every dialog, menu and sheet open; tabs by arrow keys; the sticky bars not covering the focused field (scroll padding); 44 px phone targets (`density.spec`); the keyboard and 400 % reflow pass at T12 | T1–T12 | `ci` e2e, nightly visual |
| Visual | Admin baselines re-rendered at T12 (mode `all`); the nightly visual job is expected to fail on admin pages until then | T12 | nightly visual |
| i18n | Every new string with Arabic; `pnpm i18n` verify; the `adminKit` part and core within 15 KiB gzip (core no larger than before E07 beyond the section names); the pseudo-locale run on the admin pages | T1–T12 | `ci` web, nightly pseudo |
| Security | The check's 404 and 403; holders absent without `directory.read`; no admin filter in a URL; the CSP fixture on every visit | T2, T3–T11 | `ci` |

## Seed data
- The demo tenant has memo types in every state, two workflows with versions, a DoA with a version in review, queues, substitutions, a calendar with holidays, an import batch, and blocked tasks after Phase 3's journeys. T3 checks there is at least one task waiting for reassignment and one failed email on dev, and adds what is missing to the demo seeders (seeders only fill gaps: re-run the journeys on dev after a seed change).
- The performance tests generate their volumes with SQL (`generate_series`), not through the API.
