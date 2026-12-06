# E11 Improvements that need new API — tasks

There are nine tasks in **three lanes**, one PR each (`design.md §2`), with three builders at most.
- **Sizes:** S is up to 2 days, M up to a week, L up to two weeks.
- **Paths** are under `web/` or `backend/src/main/kotlin/com/memo/` unless they say otherwise.
- **The test plan** is in the acceptance criteria below.
- **E2E:** each screen task adds its journeys in a spec file of its own (`e2e/smoke/improvements/<task>.spec.ts`). Lane A has no screens, so its tests are integration, matrix and contract tests.

**The plan is its own docs PR** (this one). Lanes A and B branch from `master` after it merges. Lane C branches after PR 1 merges.

| # | Task | Lane | Size | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **The memo gaps** (E10 §3 items 13–18; `design.md §3.1`):<br>• `memo/V23`;<br>• the closing remark and who closed, kept and in the final record;<br>• `changedSinceReturn`;<br>• `interestDetails`;<br>• co-authors' position;<br>• the correction's reason in the search index | A | M | — | `memo/internal/{MemoClosing,MemoViews,MemoInterests,Memos,MemoRoutes}.kt`, `memo/internal/rendition/RecordPlanner.kt`, the search source for notes, `db/migration/memo/V23__closing_and_edits.sql`; `log/T01.md` |
| T2 | **My committee work** (NOTES 14; `design.md §3.2`): `GET /api/v1/me/committee-work`, eight counts per committee the caller runs, one set-based query each, and the next meeting | A | M | T1 (same branch) | new `forum/internal/CommitteeWork*.kt` (or the module that owns the most counts, through published APIs of `meeting`, `minutes`, `actions`, `notification`); `log/T02.md` |
| T3 | **Type impact, the Committees count and E09-b** (NOTES 15; `design.md §3.3`): `…/versions/{number}/impact`, `…/forum-types/{typeId}/committees`, `ForumTypeResponse.committees`, the preview on any version for managers and approvers. Then the contract and the client, regenerated once for the lane | A | M | T2 | `forum/internal/{ForumTypesController,ForumTypeResponses,ForumTypes,MinutesTemplateService,MinutesTemplatesController}.kt`, new `ForumTypeImpact.kt`; `contracts/openapi.json`, `web/src/api/generated/**`; `log/T03.md` |
| T4 | **The first page measured in the PR stage** (`design.md §4.1`, §4.4): what Lighthouse counts, on `/` with no backend, on `/login`, and on Home signed in with mocked answers. A per-script table of what is on each page goes in the log | B | S | — | new `e2e/budget/first-page.spec.ts`, `playwright.config.ts` (a `budget` project on the production build), `.github/workflows/ci.yml` (the PR stage); `log/T04.md` |
| T5 | **Off the first page, and the budget back at 256,000** (`design.md §4.3`) | B | M | T4 | `vite.config.ts`, `components/shell/*`, `features/notifications/*`, `features/home/*`, `i18n/locales.ts`, the route files' search validators, `lighthouserc.json`; `docs/plan/nfr.md` P5, `../overview.md` Q8; `log/T05.md` |
| T6 | **The memo gaps and E09-b on screen** (`design.md §5`): the Closing remark card, Closed by, Back with you from `changedSinceReturn`, interests in full, co-authors' positions, the preview on every version | C | M | PR 1 | `features/memo/overview/{LeadCard,OutcomeBar,FinalDecision}.tsx`, `features/memo/aside/{BackWithYouCard,steps}.ts(x)`, the interests and co-authors parts, `features/forum-types/template-preview.ts`, `MinutesTab.tsx`; `e2e/smoke/improvements/memo-gaps.spec.ts`; `log/T06.md` |
| T7 | **Your committee work on Home** (IMPROVEMENTS 58) | C | M | T6 (same branch), PR 1 | new `features/home/CommitteeWork.tsx`, `HomePage.tsx`, `home-messages.ts`; `e2e/smoke/improvements/committee-work.spec.ts`; `log/T07.md` |
| T8 | **Who this affects, the Committees column and Used by** (IMPROVEMENTS 33, 56) | C | M | T7 | `features/forum-types/{ChangesTab,ForumTypePage,ForumTypesPage,changes,messages}.ts(x)`, the version panel in the admin kit's `VersionedEditor` (a slot, not a fork); `e2e/smoke/improvements/type-impact.spec.ts`; `log/T08.md` |
| T9 | **The close** | C | M | T6–T8, PR 2 merged | the visual specs (`home`, `committees` or a new `committee-types`, `memo`), `docs/design/web-ui/{NOTES,IMPROVEMENTS}.md`, `../retrospective.md` (an E11 section), `../overview.md` §8 and §11, the runbooks that name these screens, `../epic-10-close-out/demo.md` (two stops), `docs/plan/STATUS.md`; `log/T09.md` |

## Parallel
- **At once:** builder A on lane A (T1 → T2 → T3), and builder B on lane B (T4 → T5).
- **Lane C** is builder C's once PR 1 has merged: T6 → T7 → T8, then T9 after PR 2 has merged too. Lane A's builder may hand on to lane C.
- **The local stack:** lane C, and lane A only if a check needs it. They take turns with the lock at `/e/tmp/memo-stack.lock`.
- **Critical path:** lane A → lane C, about 3–4 weeks. Lane B, about a week, runs beside it.
- **The owner's walkthrough (E10):** a finding E10 routes here joins lane C as a task after T8, or as its own small fix in the lane's PR.

## Acceptance criteria and tests

### T1
- **Closing**
  - **Given** an approved memo, **when** its initiator closes it with a remark, **then**:
    - `MemoView.closing` has the initiator, the time, `automatic: false` and the trimmed remark;
    - the final record prints "Closed by {name} on {date}" and the remark;
    - the `memo.closed` audit entry still has only `remark: true`.
  - **Given** a blank remark, **then** none is stored. **Given** more than 2,000 characters, **then** 422 `remark: TOO_LONG`, and nothing changes.
  - **Given** the auto-close, **then** `closing.by` is absent and `automatic` is true.
  - **Given** a closed memo, **then** no write path changes the remark: each update path on a closed memo is tried and refused. Two closes at once give one 200 and one 409. The same idempotency key replays the first answer.
- **Changed since the return**
  - **Given** a returned memo, **when** the initiator edits its details, or adds or moves an approver, **then** `changedSinceReturn` is true.
  - **When** they only change copies or upload, **then** it stays false.
  - It is absent when the memo is not RETURNED.
- **Interests**
  - **Given** an approver who stood aside, and a beneficiary listed by the initiator, **then** `interestDetails` gives each with its time. `stoodAside` is true for the first only.
  - The reason goes to a full reader, not to a forum-only reader. `interests` (`Named[]`) is unchanged.
- **Co-authors:** **given** a co-author holding a position, **then** `coauthors[].position` is its title. It is absent for a co-author without one.
- **Search:** **given** a correction with the reason "wrong limit", **when** a reader of the memo searches "wrong limit", **then** the note is found, with the snippet from the reason. A non-reader finds nothing.
- **Tests:**
  - `MemoLifecycleIT` (extended: the close), a new `MemoReturnEditsIT`, `MemoInterestsIT` (extended), the co-authors' test (extended), `NoteReasonIT` (the search case);
  - `RecordPlannerTest`;
  - a second tenant reads none of it;
  - `authz/r-e11-improvements.yaml` rows through `AuthorizationMatrixTest`;
  - the migrate job on an empty and a seeded database (`MigrateModeIT`, CI's migrate stage).

### T2
- **Given** the demo MCC secretary, **then** the answer lists MCC with its next meeting and each count as the committee's pages show it. The test seeds one item of each kind (a queued paper, a dirty agenda, an open suggestion, a FAILED invitation, an action awaiting this person's verification, a late paper, a draft action, minutes ready to circulate).
- **Given** a chair, a member, a `forums.manage` holder with no seat, or a secretary whose term has ended, **then** the list is empty, or has only their seated committees.
- **Given** a queued paper above the secretary's clearance, **then** it is not counted. **Given** an action the secretary may not verify, **then** it is not counted.
- **Given** a secretary by position, **when** the position changes holder, **then** the new holder gets the committee and the old one does not.
- **Given** 10 committees at the analytics seed volumes, **then** p95 ≤ 150 ms with at most 10 statements (`CommitteeWorkPerformanceIT`, the CI assertion at twice the budget). `EXPLAIN` of each count is in the log, with any index added.
- **Tests:** `CommitteeWorkIT` (each count, each role, clearance, the term, a second tenant), `CommitteeWorkPerformanceIT`, the matrix rows, `ModularityTest` (published APIs only).

### T3
- **Impact**
  - **Given** a draft of the credit committees' type that raises the quorum, **when** a manager or approver asks for its impact, **then**:
    - each cleared committee of the type is listed with its next meeting;
    - a meeting already scheduled is `pinned`;
    - each shows the deadline in working days with the old value and the date for the next meeting;
    - each shows `quorate`;
    - `warnings` counts the committees that are not quorate.
  - **Given** a draft that changes the actions policy, **then** each committee's `openActions` counts its OPEN, IN_PROGRESS and DONE_PENDING actions. **Given** a draft that does not, **then** `openActions` is absent.
  - **Given** a committee the caller is not cleared for, **then** it is only in `restricted`.
  - A published or retired version answers 409 `WRONG_STATE`. A caller with neither permission gets 403. Another tenant's type is 404.
- **Committees:** **given** the list of types, **then** each has `committees` from one grouped count. `…/committees` names the cleared ones.
- **Preview (E09-b)**
  - **Given** a published version and an in-review version, **when** a manager or an approver-only holder previews it, **then** they get a sample of that version's template.
  - A template with problems is still refused. Past the upload rate limit, the endpoint answers 429.
- **Contract and client:** `contracts/openapi.json` and the client are regenerated. The web fixtures gain the new required fields. `tsc -b` and the existing tests pass.
- **Tests:** `ForumTypeImpactIT`, `ForumTypesIT` (the count), `MinutesTemplatePreviewIT` (states, approver, rate limit), matrix rows, `OpenApiContractTest`.

### T4
- **Given** the production build served as the nightly serves it, **when** `first-page.spec.ts` loads `/` (no backend), `/login`, and Home signed in (the mocked answers, the secretary's committee work included), **then** it sums each script's transferred gzip bytes plus its response headers. It fails over 256,000 on any page, naming each script and its size.
- **Given** a fresh measure, **then** it is within 2 % of the nightly's Lighthouse figure for `/`. The log records both.
- **Given** the PR stage, **then** the check runs on every PR that touches `web/`, in under 2 minutes.
- **Until T5 lands,** the threshold is the holding number, 310,000. T5 lowers it.

### T5
- **Given** the changes of `design.md §4.3`, **then** each measured page is at most 240,000 by the T4 count. The log gives each step's saving, by the build's measure and by the count.
- **Given** a page that now loads a text, menu or dialog lazily, **then** it works the first time it is opened, with no flash of missing text. The live region exists before the first toast or notice. The signed-out notice still shows after a `SESSION_ENDED` 401 (`shell` journeys).
- **Given** `lighthouserc.json`, **then** `resource-summary:script:size` is 256,000, and `/login` is a second URL.
- **Given** the nightly on the branch (dispatched by hand), **then** Lighthouse passes, with the run id in the log.
- **Given** `nfr.md` P5 and overview Q8, **then** they record the new figures and that Lighthouse's count judges P5.
- **Tests:** `first-page.spec.ts` at 256,000; the shell, Home, notifications and step-up unit tests; the `shell` and `finding-account/notifications` journeys; the CSP fixture on a page that opens each lazy dialog.

### T6
- **Given** a memo closed by its initiator with a remark, **then** the Closed page shows "Closed by {name}" and the Closing remark card. **Given** an auto-closed memo, **then** the page says "Closed automatically" and shows no remark card.
- **Given** a returned memo whose details changed, **then** Back with you ticks "Changed since it was returned", and it does not after an upload only.
- **Given** a memo with interests, **then** each line shows the name, time, "Stood aside" where true, and the reason to a full reader.
- **Given** co-authors, **then** each line shows the position.
- **Given** a published committee type, **then** a manager and an approver-only holder can open the preview from the Minutes tab. The "made from a draft" sentence is gone.
- **E2E:** `memo-gaps.spec.ts` covers the close with a remark through to the Closed page, the returned memo's tick, and the preview on a published version. Each is checked with axe and the CSP fixture, at 390 px and 1440 px, in English and Arabic.

### T7
- **Given** the MCC secretary, **then** Home shows "Your committee work" under Needs your decision. It has a line per non-zero count, each linking to its page. "Nothing waiting" is never shown: a committee with no work is left out, and the card hides when all are empty.
- **Given** a member or chair, **then** no card is shown. The secretary sees no Your unit and no Dashboard, as now.
- **Given** the card, **then** it loads lazily, and the T4 check on Home signed in stays under 256,000.
- **E2E:** `committee-work.spec.ts`. The demo secretary follows "1 paper waiting for triage" to the committee's Submissions tab, and the count drops after triage. Checked with axe, the keyboard and 400 %.

### T8
- **Given** a draft of a type, **then**:
  - the version panel says "Impact: {n} committees from their next meeting · {w} warning(s)", with "See the impact";
  - the Changes tab opens with Who this affects: each committee, its next meeting ("keeps the current rules" when already scheduled), the deadline and quorum lines, the warnings, the open actions where given, and "and {r} committees you are not cleared to see".
- **Given** the list of types, **then** it has a Committees column, and a type's page says "Used by {n} committees" with their names.
- **E2E:** `type-impact.spec.ts`. The admin makes a draft raising the MCC type's quorum, sees the warning, and the reviewer sees the same impact before approving with step-up. Checked with axe, the keyboard, 400 %, and in Arabic.

### T9
- **Given** the visual specs, **then** new or re-rendered shots exist for:
  - Home as the secretary, in four looks and on a phone;
  - the type's Changes tab with Who this affects, and the list with Committees;
  - the Closed memo with its remark.
- **Given** NOTES 14–15, IMPROVEMENTS 33 (committee types), 56 and 58, and E10 `design.md §3` items 5 and 13–19, **then** each says Built, with its PR.
- **Given** `master` after PRs 1–3, **then** `ci`, `deploy-dev`, the nightly (Lighthouse at 256,000) and `load` are green, run by hand where they are master-only. The smoke suite against dev passes without `@local-stack`. The run ids are in the retrospective.
- **Given** dev's demo data, **then** the MCC secretary has work to show (seed gaps filled, as the dev-data rule says), and the seeders are re-run before the dev journeys.
- **Given** overview §8, **then** criterion 5 (P5 met) is marked with the figures, and STATUS reads "the redesign E01–E11 built; next Phase 1b", with the walkthrough's status as it stands.
