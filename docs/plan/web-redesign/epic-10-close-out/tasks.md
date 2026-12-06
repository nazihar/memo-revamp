# E10 Close-out — tasks

Five tasks in **three PRs** (`design.md §2`), with three builders at most. Sizes: S up to 2 days, M up to a week, L up to two weeks. Paths are under `web/` unless they say otherwise. The test plan is in the acceptance criteria below. No task changes `contracts/openapi.json`, `web/src/api/generated/**` or the backend; one that finds it needs to records the item for E11 (`design.md §3`) instead.

**The plan is its own docs PR** (this one). Every E10 worktree branches from `master` after it has merged and after E06's, E08's and E09's closes and #368 have merged (`design.md §1`). T4 may start earlier.

| # | Task | PR | Size | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **The nightly fully green.**<br>• Take #368 over if it is still open, and merge it first.<br>• `chooseOption`: find why Firefox and WebKit click an option other than the one asked for (`primitives.spec.ts:210`, `builder.spec.ts:28`), and fix the helper, or the page if the page is at fault.<br>• `memo-page.spec.ts:285` at 1280 px dark: reproduce with repeats and fix the cause.<br>• Any other nightly job still red on `master`: fix it here, or route it (`design.md §3`).<br>• Run the nightly on `master` after the merge, by hand, and record the run | 1 | M | #368 | `e2e/choose.ts`, `e2e/smoke/{primitives,builder,memo-page}.spec.ts`, the page or kit file at fault if any (`components/ui/select.tsx`, `combobox.tsx`), `.github/workflows/nightly.yml` only if a job needs it; `docs/plan/web-redesign/epic-10-close-out/log/T01.md` |
| T2 | **The app sweep: every route, keyboard, axe, reflow, Arabic.**<br>• A route list (`e2e/routes.ts`) naming every page route with a role, a seeded example address and the epic's pass that covers it. A unit test fails when a route file under `src/routes/` is not on the list.<br>• `e2e/smoke/app-sweep.spec.ts`: every route at 390 px light English and 1440 px dark Arabic, through `app.visit` (axe and the CSP fixture), with the direction, the theme, one `h1` and no sideways scroll.<br>• The keyboard and 400 % pass (`e2e/focus.ts`) over the routes no epic's pass covered, in English and Arabic.<br>• The full matrix (`E2E_FULL_MATRIX=1`) of `admin-pages` and `committee-pages` run once (decision 5).<br>• Exit criterion 2: the ESLint guards pass with no exceptions; no Previous / Next paging left; pages still on their own empties move to `page/States`.<br>• Items 10–12 of `design.md §3`, and every defect the sweep finds, fixed in the page's files | 2 | L | — (merges after T1, or with `master` merged in) | new `e2e/routes.ts`, `e2e/routes.test.ts`, `e2e/smoke/app-sweep.spec.ts`; `e2e/focus.ts` (additions only); page files of any defect; `log/T02.md` |
| T3 | **Visual baselines.**<br>• Compare every visual spec on `master` (after E06, E08 and E09's closes) in the Playwright image, and re-render any that is stale on purpose.<br>• New shots (decision 4): the meeting's Attendance and Invitations and replies tabs (the secretary, the held MCC meeting), and Administration's Overview, Users, Security and Open tasks, in four looks and on a phone, with answers captured from the local stack as `committees.json` does.<br>• `pseudo` green | 2 | M | E06 T10, E08 T5, E09 T13 | `e2e/visual/{committees,admin}.spec.ts` (`admin` new), `e2e/visual/*.json`, `e2e/__screenshots__/`; `log/T03.md` |
| T4 | **Design docs, runbooks, demo script and the walkthrough.**<br>• Overview §4: D1–D12, each with the epic and PR that fixed it, and any still open fixed now in the boards or NOTES.<br>• NOTES: API 1–13 and X1–X12 marked built with their PRs; IMPROVEMENTS statuses checked.<br>• `log/boards.md`: every board → its route → the epic that built it (exit criterion 1).<br>• The runbooks whose screens changed: menu paths, page names, tab and button words.<br>• `demo.md` (this folder): a tour of the redesign on dev, by role.<br>• `ux-review.md` (this folder): the walkthrough of `design.md §5`, with result tables and sign-off lines. Phase 4's `ux-review.md` points to it.<br>• The close logs of E06, E08 and E09: each leftover routed in `log/T04.md` | 3 | M | — (the logs once those closes merge) | `docs/plan/web-redesign/overview.md` §4, `docs/design/web-ui/{NOTES,IMPROVEMENTS}.md`, boards only where a D item is still open, `docs/runbooks/*.md`, new `docs/plan/web-redesign/epic-10-close-out/{demo,ux-review}.md`, `log/{T04,boards}.md`, `docs/plan/phase-4-forums-meetings/epic-08-register-analytics-close/ux-review.md` (a pointer) |
| T5 | **The close.**<br>• After PRs 1 and 2 have merged: `deploy-dev`, a check of dev's demo data (item 31), then the smoke suite against dev without the `@local-stack` tests (decision 1).<br>• `load` and the nightly on `master`, by hand, after PRs 1 and 2 have merged.<br>• The first route's gzip size and the Lighthouse figure recorded.<br>• `retrospective.md` (this folder) in the form of Phase 4's; overview §8 exit status; STATUS | 3 | M | T1–T4 | `e2e/smoke/*.spec.ts` (the `@local-stack` tags), `web/e2e/README.md` ("Against dev"), new `docs/plan/web-redesign/retrospective.md`, `overview.md` §8 and §11, `docs/plan/STATUS.md`, `log/T05.md` |

## Parallel
- **At once, one builder each:** T1 (builder A), T2 then T3 (builder B), T4 (builder C).
- **T5** is builder C's after T4, once PRs 1 and 2 have merged.
- **The local stack:** T1 and T2 take turns, with the lock at `/e/tmp/memo-stack.lock`. T3 and T4 do not need the stack, except T3 when it captures the answers for the new shots.
- **Critical path:** T2 → T5, about 1½–2 weeks.

## Acceptance criteria and tests

### T1
- **Given** `primitives.spec.ts` "choosing works under the CSP", **when** it runs 20 times in Firefox and 20 times in WebKit against the local stack (`--repeat-each=20`, one worker), **then** every run passes and the Select reads the option asked for.
- **Given** `builder.spec.ts` and `memo-page.spec.ts`, **when** each runs 10 times in Firefox (and `memo-page` at 1280 px dark), **then** every run passes.
- **Given** the cause, **then** `log/T01.md` names it. A sleep or a retry inside the helper is not a fix. If the fault is Base UI's, the helper works around it in a way the log explains, and the upstream issue is linked.
- **Given** the nightly on `master` after PR 1 merges, **then** every job is green, the Playwright reports list no test as flaky in Firefox or WebKit, and Lighthouse passes at 310,000 bytes. The run id is in the log.
- **Tests:** the three specs; `chooseOption`'s callers in Chromium (`admin-pages`, `committee-pages`, `builder`), so the change does not break them.

### T2
- **Given** a route file added under `src/routes/` without an entry in `e2e/routes.ts`, **then** `routes.test.ts` fails and names it.
- **Given** every page route (about 70: signed in, signed out, the operator console on its host), **when** `app-sweep.spec.ts` visits it at 390 px light English and 1440 px dark Arabic, **then** axe reports no serious or critical violation, the CSP fixture sees none, `dir` is `rtl` in Arabic, the theme is applied, the page has one `h1`, and nothing scrolls sideways.
- **Given** a route no epic's keyboard pass covered, **when** tabbed through at 1280 px and at 400 % (320 × 256 px), in English and Arabic, **then** each stop has a name and its 2 px outline, is on screen and not covered, and nothing scrolls sideways.
- **Given** `E2E_FULL_MATRIX=1`, **then** `admin-pages` and `committee-pages` pass in every look and width. The log records the run, and the PR stage keeps its three combinations.
- **Given** the source, **then** ESLint passes with no inline exceptions to the kit guards, and no list renders Previous / Next.
- **Given** a defect found, **then** it is fixed in the page's files with a unit or e2e test, and listed in the log.
- **Tests:** `routes.test.ts`; `app-sweep.spec.ts` in the PR stage at its two looks (sharded if it passes six minutes); the gap pages' keyboard tests.

### T3
- **Given** every visual spec on `master`, **when** compared in `mcr.microsoft.com/playwright` (the version CI pins) against `vite preview` of the e2e build, **then** each passes, or its new render is committed with the reason in the log. A render that differs only by anti-aliasing is left as it is.
- **Given** the new shots, **then** the Attendance tab shows the register with quorum, the Invitations and replies tab shows each answer, and the four admin pages match their boards, in light, dark, Arabic and dark Arabic, and at 390 px. The answers are the demo's, captured per role; any other call answers 404.
- **Given** the nightly's visual and pseudo job after PR 2 merges, **then** it is green.

### T4
- **Given** overview §4, **then** every D item names the epic and PR that fixed it, and none is open.
- **Given** `log/boards.md`, **then** each of the 166 boards maps to a route (or a part of one, such as a dialog or tweak) and the epic that built it. The exceptions (D10's personas) say why.
- **Given** a runbook that names a screen, **then** its menu path and words match the redesigned app (for example, "Administration → Import").
- **Given** `demo.md`, **then** someone who has not seen the redesign can follow it on dev with the demo accounts, about 20 minutes, without the secrets written in it.
- **Given** `ux-review.md`, **then** it lists the owner's steps exactly as `design.md §5` does, with a result table per part, the two sign-off lines, and a findings table with severity and decision.
- **Tests:** `tools/smoke.py` on any board changed; the docs' links resolve.

### T5
- **Given** dev after `deploy-dev` with PRs 1 and 2, **when** the smoke project runs against it with `--grep-invert @local-stack` (as `web/e2e/README.md` "Against dev" says), **then** every test passes. A failure from dev's data is fixed on dev and recorded, as Phase 4 did.
- **Given** the `@local-stack` tests, **then** each is green in the last PR-stage run and in the nightly, and the README lists them with the reason.
- **Given** `master` after PRs 1 and 2, **then** `ci`, `deploy-dev`, the nightly and `load` are green, run by hand where they are master-only, with their run ids in the retrospective. PR 3 changes only test tags and docs, so its own `ci` run is the last check.
- **Given** the first route, **then** its gzip size and Lighthouse's figure are recorded against P5 and the 310,000 holding budget.
- **Given** `retrospective.md`, **then** it has Phase 4's sections: exit status per §8 criterion with evidence, the generic exit items, the master-only workflows, dev, what changed against the plan, what the gates caught, and what is carried (E11, Phase 1b, the owner).
- **Given** STATUS, **then** the redesign reads "E01–E10 built; the walkthrough waits for the owner; next E11".
