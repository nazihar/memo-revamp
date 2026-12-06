## 2026-12-06 — Plan

- **Where things stood:**
  - E01–E05 and E07 were closed.
  - E06's, E08's and E09's closes were being built in parallel (E09's is #370).
  - #368, which shards the nightly's cross-browser smoke and fixes most of its failures, was open.
  - Two Firefox tests still failed on retry in the nightly on #368's branch (run 47629146757), and so did the Lighthouse job. #368 sets the Lighthouse budget to 310,000 bytes (overview Q8), and the visual job's stale shots belong to E06's and E09's closes.
- **The owner's rules for this plan (2026-12-06):**
  - `tasks.md` and a short `design.md` only. The test plan is in the acceptance criteria, and no threat model is needed (`design.md §1`).
  - Two or three PRs, three builders at most.
  - No new API: anything that needs one goes to E11 or later.
- **Read for the plan:**
  - the overview (§2 E10 row, §4, §8, §10–§11, and Q8 on #368's branch);
  - the closes of E01–E05 and E07 (`log.md`, E04 `log/T14.md`, E05 `log/T20.md`, E07 `log/T12.md`);
  - the task logs of E06, E08 and E09, with E09 T13 (#370) and `nightly-green.md` (#368) from their branches;
  - `nfr.md`, Phase 4's `retrospective.md`, and the walkthroughs in its E08 `ux-review.md`;
  - `web/e2e/README.md` ("Against dev"), `web/e2e/choose.ts`, the route files, and the specs that use the gallery or Mailpit.
- **Tasks:** T1 the nightly (PR 1); T2 the sweep and T3 the baselines (PR 2); T4 the docs and T5 the close (PR 3). The open items, each with where it goes, are in `design.md §3`.

## 2026-12-06 — Decisions

Each comes with a recommendation. Under the owner's delegation, each is taken as recommended unless the coordinator says otherwise.

1. **The specs that cannot run against dev** (the gallery's and the Mailpit journeys).
   - **A (recommended):** tag those tests `@local-stack`. "Every journey green on dev" means the smoke project with `--grep-invert @local-stack`. The tagged tests count as green from CI: the PR stage in Chromium, the nightly in Firefox and WebKit. The README lists them.
   - B: serve the gallery on dev. That ships a page that exists only for tests to a deployed host.
   - C: put Mailpit on dev. Dev's mail would stop reaching real inboxes, and it is one more service on the VM.
2. **The backend gaps** (`design.md §3`, items 13–19).
   - **Recommended:** all seven go to **E11**, as one backend PR at its start, before its screens. Each is a small, expand-only change to a page the boards already draw.
   - The closing remark (13) comes first, with who closed (14), in one migration: today the Close dialog takes words it does not keep.
   - None goes to Phase 1b, which is about identity, organisation and keys.
   - None is "won't do": each fills a gap in a designed page.
3. **One walkthrough instead of three.**
   - **Recommended:** one sitting on dev of about 70 minutes, after E10 (`design.md §5`). Part 1 is Phase 4's committee-cycle walk on the redesigned screens; it signs off Phase 4's exit criterion 3. Part 2 is four redesign tasks, including the memo page look of overview Q2.
   - It replaces Phase 4's separate 60-minute session (U1–U13). Under A3 the owner is the participant there too, and Part 1 covers its committee tasks.
   - Alternative: keep three sessions (the Phase 4 walk, its U1–U13 session, and the redesign's), about 2½ hours.
4. **The pages with no visual baseline.**
   - **Recommended:** add shots for the meeting's Attendance and Invitations tabs and four administration pages (Overview, Users, Security, Open tasks), about 30 shots (T3). They are the busiest pages without a pixel check.
   - Alternative: rely on the layout checks of `committee-pages` and `admin-pages`, which catch overflow but not looks.
5. **The full matrix** (`E2E_FULL_MATRIX=1`).
   - **Recommended:** run it once by hand in T2 as the evidence for exit criterion 3, and keep it opt-in. The PR stage keeps its three combinations.
   - Alternative: a nightly shard, about 40 more runner minutes a night.
6. **When the redesign counts as closed.**
   - **Recommended:** "built" when PR 3 merges with CI and dev green, as Phase 4 was, with the exit waiting on the owner's walkthrough. E11 starts without waiting for it, and the walkthrough's findings are triaged into E11 or the backlog.
   - Alternative: hold E11 until the walkthrough is done.
