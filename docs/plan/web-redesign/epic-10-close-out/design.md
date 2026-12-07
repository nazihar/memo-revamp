# E10 Close-out — design

## 1. Goal
Close the web redesign against its exit criteria (`../overview.md §8`). The overview's E10 row lists the work:
- every journey green on dev;
- visual baselines on the new design;
- the keyboard, axe and reflow pass, with Arabic and right-to-left;
- the bundle budget;
- the moderated usability walkthrough;
- the design docs corrected (§4), the demo script and the retrospective.

E10 builds no feature and needs **no new API**. Anything that needs the backend goes to E11 or Phase 1b (§3). A defect found by E10's passes is fixed in the page's own files, in the PR that finds it.

**Starts when** E06's close (T10), E08's close (T5), E09's close (T13, #370) and the nightly fix (#368) have merged. If #368 is still open then, T1 takes it over and merges it first. T4's docs work can start before that.

**Threat model:** none needed. E10 adds tests, docs and page-level fixes, with no new data flow, endpoint, permission or stored data. The dev run reads the demo secrets as `web/e2e/README.md` says: never printed or written to disk.

## 2. Three PRs, three builders

| PR | Tasks | Builder | Starts | Merges |
|---|---|---|---|---|
| 1 | T1 the nightly fully green | A | at once | first |
| 2 | T2 the app sweep (keyboard, axe, reflow, Arabic, every route); T3 the visual baselines | B | at once | after PR 1, or with `master` merged in |
| 3 | T4 the design docs, runbooks, demo script and walkthrough prep; T5 the close (journeys on dev, master-only workflows, retrospective) | C | T4 at once; T5 after PRs 1 and 2 have merged and deployed | last |

- **The local stack:** only one worktree runs the local stack at a time, with the lock at `/e/tmp/memo-stack.lock`. T1 needs it for the Firefox and WebKit repeats, and T2 for the sweep, so they take turns. T3's visual specs mock the API and run in the Playwright image without the stack.
- **Branches:** `redesign/e10-t1-nightly`, `redesign/e10-t2-sweep`, `redesign/e10-t4-close`, each from `master` after this plan has merged.
- **Shared files:** `e2e/focus.ts` (T1 and T2: T2 only adds to it), `e2e/choose.ts` (T1 owns it), `en.json` and `ar.json` (union, then `pnpm --filter web i18n`), `STATUS.md` (T5 writes the epic's entry; T1 and T2 add nothing there).

## 3. What E01–E09 left open, and where each goes
Rules: an item that needs **no backend** and is a test, page or doc fix is **E10**. An item that needs an **API or data change** goes to **E11**, the redesign's API epic. An item that belongs to **identity, keys or the console's next features** goes to **Phase 1b**. An item that is an idea or a measurement artefact is **won't do**, with the reason. T4 reads the close logs of E06, E08 and E09 once they have merged, and routes any new leftover by the same rules in `log/T04.md`.

| # | Item | From | Goes to | Why |
|---|---|---|---|---|
| 1 | Firefox nightly: `primitives.spec.ts:210` "choosing works under the CSP": the Select picks "Low" when "High" was asked for, through `e2e/choose.ts` `chooseOption` (flaky in Firefox and WebKit) | nightly, #368 | **E10 T1** | A test helper fault, or a page race the helper exposes. No API |
| 2 | Firefox nightly: `builder.spec.ts:28`, the workflow builder journey (also on `chooseOption`) | nightly, #368 | **E10 T1** | As 1 |
| 3 | `memo-page.spec.ts:285` at 1280 px dark: failed once, passed on retry | nightly | **E10 T1** | A flaky test is a failure (`TESTING_STRATEGY.md`) |
| 4 | The rest of the nightly: cross-browser shards, `TableScroll`, the drawer at 400 %, WebKit's late scroll, `UploadIT` | #368 | **#368**, then E10 T1 | T1 takes #368 over if it is still open |
| 5 | The first page's script over NFR P5 (about 302 KB by Lighthouse) | #368, overview Q8 | **E11** | Owner decision Q8. E10 only checks that the nightly's holding budget of 310,000 bytes holds (T1, T5). **Built** in E11 T4 and T5 (#381): about 226 KB on `/`, 204 KB on `/login` and 238 KB on Home signed in, by Lighthouse's count; the nightly's budget back to 256,000 and a PR-stage check (`e2e/budget/first-page.spec.ts`); Home with the secretary's card at 241,082 bytes after E11 T7 (#387) |
| 6 | Specs that cannot run against dev: the gallery (`/patterns`: `patterns`, `primitives`, `list-kit`, the gallery blocks of `shell`, `committee-pages` and `finding-account`) and the Mailpit journeys (`auth.spec` "invite a user, who accepts by email…", `platform.spec` "an operator creates an organisation…") | E09 T13 | **E10 T5**, decision 1 | Tagged and run in CI only. Dev serves no gallery and has no Mailpit |
| 7 | No visual baseline for the meeting's Attendance and Invitations tabs | E09 T6, T13 | **E10 T3**, decision 4 | Test only |
| 8 | No visual baseline for most administration pages | E07 T12 | **E10 T3**, decision 4 | Test only |
| 9 | The full matrix of `admin-pages` and `committee-pages` (behind `E2E_FULL_MATRIX=1`) has never run in CI | E07 T12, E09 T13 | **E10 T2**, decision 5 | Run once as the evidence for exit criterion 3 |
| 10 | The operator's sign-in on E06's frame, if E06 landed after E08's close | E08 tasks | **E10 T2** | In the sweep (the `platform/*` routes) |
| 11 | Pages still on their own not-found or refused empties, or `ErrorState` without a reference | E03 carry | **E10 T2** | A page fix, if any are left |
| 12 | `.memo-chart` grid lines use `--border` where Rules §2 says `--hover` | E06 T5 | **E10 T2**, if E06 T10 leaves it | A style fix |
| 13 | The closing remark is not stored: the Close dialog takes one, and only its presence is audited | E05 T12 | **E11**, decision 2 | Needs a column and a field. The person's words are lost today, so it is E11's first backend item. **Built** in E11 T1 (#380): `memo.closing_remark`, 1–2,000 characters, kept for every reader, and the close makes a record version with it (T1b); on screen in E11 T6 (#387), the Closing remark card |
| 14 | Who closed a memo is not recorded on the memo; the closed bar names the approver | E05 T12 | **E11**, decision 2 | The same migration as 13. **Built** in E11 T1 (#380): `memo.closed_by` and `MemoView.closing` (`by`, `automatic`, `at`); on screen in E11 T6 (#387), "Closed by {name}" or "Closed automatically" on the outcome bar |
| 15 | No exact `changedSinceReturn` on `MemoView`; the returned page infers it from `updatedAt` | E05 T11 | **E11**, decision 2 | A read from the history. **Built** in E11 T1 (#380): `MemoView.changedSinceReturn`, from the details and the route only; on screen in E11 T6 (#387), "Details and approvers (changed)" or "(not changed)" |
| 16 | The search index lacks a correction's reason (a field since the T16 follow-up, so no longer searchable at all) | E05 T16 | **E11**, decision 2 | A search index change. **Built** in E11 T1 (#380): the reason is indexed with the note, found by its readers only |
| 17 | Declared interests have no time, "stood aside" or reason on `MemoView.interests` | E05 T15 | **E11**, decision 2 | A read field. **Built** in E11 T1 (#380): `MemoView.interestDetails` with the time, `stoodAside` and the reason (for full readers); on screen in E11 T6 (#387) |
| 18 | Co-authors have no position | E05 T15 | **E11**, decision 2 | A read field. **Built** in E11 T1 (#380): `coauthors[].position`; on screen in E11 T6 (#387) |
| 19 | E09-b: a published or in-review committee type's template cannot be previewed; an approver with only `forum.types.approve` cannot preview | E09 T12 | **E11**, decision 2 | A small backend change (`MinutesTemplateService.preview`). **Built** in E11 T3 (#380): the preview on any version, for `forum.types.manage` or `forum.types.approve`, 429 past the upload limit; on screen in E11 T6 (#387), Preview on every version with Try again after a 429 |
| 20 | No failed email in the demo seed | E07 T12 | **Won't do** | It would need a new published API into the notification outbox, only for the demo. The journeys accept either state, and the demo script shows Email without a failure |
| 21 | axe's `target-size` counts a field partly under the sticky top bar as small | E07 T12 | **Won't do** | It is how axe measures. The bar never covers the focused field. Recorded in `components/README.md` |
| 22 | The web unit suite times out on a machine at 100 % CPU | E04 T14, E06 T1 | **Won't do in E10** | CI runs are green. It stays in STATUS's follow-ups |
| 23 | X13 co-editor avatars; X11 audit sentences (IMPROVEMENTS 13, 37, 43) | overview §5 | **Won't do** in the redesign | Ideas, kept out by overview §1 and Q5 |
| 24 | IMPROVEMENTS ideas: 4, 6, 7 beyond J/K, 24 (remembering the Inbox's tab, sort and filters), 31, 49–51, 60 | overview §1, E04 | **Won't do** | Marked "Idea"; overview §1 keeps them out |
| 25 | NOTES 14–15: "Your committee work", the committee type's impact, the Committees column (IMPROVEMENTS 33, 56, 58) | overview §2 | **E11** | Already E11's scope |
| 26 | X14 single sign-on and passkeys on the sign-in screens | E06 | **Phase 1b** E01, E02 | No backend yet. The button's place is in E06 `design.md §4.4` |
| 27 | Break-glass, export and offboarding, and the rest of the console | E08 | **Phase 1b** E07–E09 | Built in the kit E08 leaves |
| 28 | The owner's look at one memo page (overview Q2) | E05 T20 | **E10 walkthrough**, decision 3 | Task W2 |
| 29 | Phase 4's committee-cycle walk (exit 3) and its moderated session (U1–U13) | Phase 4 E08 | **E10 walkthrough**, decision 3 | One sitting |
| 30 | The screen-reader passes by a person (Phases 1a–4) and E05 T9's run in real calendar clients | Phase 4 retrospective | **Stays carried** for the owner | They need a screen-reader user and mailboxes. Not part of E10's walkthrough, to keep it short |
| 31 | Dev's demo data older than a fresh seed (for example, a stack without the head of credit's seat) | E04 T14, Phase 4 | **E10 T5** | Checked and corrected before the dev run |

## 4. How each exit criterion is shown (`../overview.md §8`)

| # | Criterion | Shown by |
|---|---|---|
| 1 | Every board has its page | T4: a board → route → epic table (`log/boards.md`), from `canvas/project/*.dc.html`. A board without a page is a defect for T2, or a recorded exception (D10) |
| 2 | Every control is a kit component | T2: the ESLint guards (native selects, forms without `noValidate`) pass with no exceptions; a check that no list pages with Previous / Next; item 11 above |
| 3 | The CSP and accessibility hold | T2: the sweep over every route (axe in light and dark, Arabic right-to-left, 400 %, the keyboard where no epic's pass covered the page) and the full matrix run once. The gallery's every-modal CSP page stays green in CI |
| 4 | API 1–13 and X1–X12 built | T4: NOTES' items marked built with their PRs. X11 is limited and X13 waits (overview Q5) |
| 5 | CI and dev are green | T1 (the nightly), T3 (baselines), T5 (`load`, `deploy-dev`, every journey on dev). **NFR P5 is not met:** under Q8 the nightly holds at 310,000 bytes and E11 brings the page back under 250 KB. The retrospective says so |
| 6 | The design is checked with people | T4 prepares the walkthrough and T5 writes the docs. The owner's part is §5 |

## 5. The walkthrough (the owner's part, at the end)
One sitting on dev, after PR 3 has merged and `deploy-dev` has run. About 70 minutes. T4 writes the checklist in `ux-review.md` (this folder), and the agent prepares dev first (T5).

**What the owner does:**
1. **Part 1, about 40 minutes:** the committee cycle, the fifteen legs of `../../phase-4-forums-meetings/demo.md §9`, now on the redesigned screens. Tick each leg, note anything unclear, and sign off Phase 4's exit criterion 3.
2. **Part 2, about 30 minutes:** four tasks, each read as a goal, with someone the owner chooses reading them out if possible (A3):
   - **W1:** as `head.credit@`, from Home, find what needs your decision, approve it, and go straight on to the next one;
   - **W2:** the same memo page in Arabic, in dark mode and on a phone (overview Q2);
   - **W3:** as `admin@`, change a setting that needs review; as `reviewer@`, approve it;
   - **W4:** as `director@` on a phone, open your next meeting and one of its papers.
3. For each task, mark done unaided, with help or not done, and give an ease score from 1 to 7 with a line of notes. Then sign the two sign-off lines.

**Afterwards:** the agent triages each finding as fix in E11, backlog with an issue, or no change, and records the results in the retrospective and in Phase 4's `ux-review.md`.
