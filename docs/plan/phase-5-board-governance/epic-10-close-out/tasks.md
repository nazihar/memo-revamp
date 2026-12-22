# E10 Close-out — tasks

**One lane on `phase5/close`, one PR at the end** (owner's working rules). There are six tasks in three builder sessions, run in sequence. Each builder leaves a handoff note in `log/TNN.md`. Each task adds its e2e tests in a spec file of its own. "C" numbers refer to `design.md §1`.

**Entry:** the book (#409), voting part 2 and director lanes are merged to `master`, deployed to dev, and merged into this branch. **Rooms (E09) and the close ship as one PR**: `phase5/rooms` is merged into this branch when its screens are done (lead, 2026-12-22, `log/plan.md`). T3 and T5 started early, before the entry condition (the lead's order); T1, T2, T4 and T6 wait for it.

| Session | Task | What | Size | Owner? |
|---|---|---|---|---|
| 1 | T1 | The exit journey `board-cycle.spec` (C1, C2) | M | no |
| 1 | T2 | Master-only runs, budgets and the journeys against dev (C3–C8) | M | no |
| 2 | T3 | Hardening from the reviews (C9, C11–C13, C25–C28); security note in design §6 | M | no (Q1 answered: (a)) |
| 2 | T4 | Visual fixture and baselines, P2 timing, nightly search timing, ARIA snapshots (C14, C16–C18) | M | no |
| 3 | T5 | Pen-test scope, ASVS, threat models, runbooks index (C10, C21, C22) | S | no |
| 3 | T6 | Demo script, the owner's two walks, PR, retrospective, close (C18–C20, C23) | M | **yes: the walks** |

In session 1, start T2's runs first: they take hours and run in the background while T1 is built.

---

### T1 — The exit journey (M)
- **Goal:** the full board cycle passes through the screens, on CI and against dev (design §2).
- **Files:**
  - `web/e2e/smoke/board-cycle.spec.ts` (new);
  - helpers in `web/e2e/` only where an existing helper does not fit (reuse the book, voting, director and sign helpers);
  - `.github/workflows/nightly.yml`, only if the documents legs do not already take every smoke spec.
- **Acceptance:**
  - Given a fresh seed on the local stack with the document server, when the spec runs, then every step 1–7 of design §2 passes by keyboard with axe clean at each state. The signed resolution's Details read "Valid, test certificate".
  - Given the PR stack (no document server), then steps 1–4 pass and steps 5–6 skip with the reason, as `sign-minutes.spec.ts` does.
  - Given dev (`E2E_BASE_URL`, the secrets read as in E07 `log/T07.md`), when the spec runs twice in a row, then it passes both times.
  - C2: the log records the BOD's seats and seed as found on dev, and which committee the spec uses.
- **Tests:** the spec itself. Record the run against dev in `log/T01.md`.

### T2 — Master-only runs, budgets and dev (M)
- **Goal:** each Phase 5 budget is measured where it counts, and each is either met or decided.
- **Steps:**
  - On `master`, after the merges, run by hand with `gh workflow run`: `nightly.yml` (`book-volume`, visual, pseudo-locale, fuzzing, browsers) and `load.yml` (`voting-volume`, `live-load`, the signing timing).
  - Record each run id and its figures in the owning epic's design §7: E01/E02 (C3), E05 (C4), E07 (C5), E06 (C6). Move the ASVS V13 proxy row to met when `live-load` passes.
  - Read the CI figures for C7. Run E08 Home on dev and record it.
  - Run the lanes' journeys against dev: `live/*`, `voting-*`, `director/*`, `book/*`, `sign-minutes` (C8).
- **Files:** the epics' `design.md §7` lines, `docs/security/asvs-checklist.md` (V13), and code only for a budget that misses.
- **Acceptance:**
  - Given each budget, when CI's figure is within it (or within the suite's 2× gate where that is the rule), then it is recorded as met.
  - When a budget misses on CI, then it is fixed in this task (batch or index, re-measured), or recorded with the reason and the lead's decision.
  - A journey that fails on dev is fixed the same day, in the spec or the seed (dev data drifts: seeders only fill gaps).
- **Tests:** the workflows themselves, plus any regression test with a fix (e.g. a statement count in `VotingReadsIT`).

### T3 — Hardening from the reviews (M)
- **Goal:** the review items recorded for E10 are closed (design §6).
- **Files:**
  - `book/api` (the whole-file GET audit and limit: L1);
  - `book/search` (the caps: L9);
  - a new `book/job/BookPurgeSweep` (L8, N3, C13);
  - storage idempotency keys on `version` (N4);
  - the web circulation form's default dates on `orgToday()` (voting N6);
  - `signature/internal/SignatureApplier.kt`, storing through `GeneratedFiles` (C12);
  - the `RenditionView` rename in its owning module, then `updateContract`, `generate:api`, and the allowlist entry removed from `ApiSchemaNamesTest`;
  - the watermark's names, by Q1 (`book/copy/CopyStamper.kt`, `ActorNames` use);
  - the runbook `board-books.md`; ADR-0080/0081 as-built lines.
- **Acceptance:**
  - L1: given a member under READ_ONLY, when they GET their copy with no Range, then `book.copy.fetched` is audited. When they do it past the limit, then the answer is 429. The viewer's own reads (ranges) are never limited or refused. The builder first checks that PDF.js always asks for ranges.
  - L9: given two searches in flight for a user, when a third starts, then the answer is 429 `BUSY`.
  - L8: given a copy with notes past expiry and an orphan generated version, when the sweep runs, then their objects are gone, their rows and hashes stay, and a live copy is untouched. The sweep runs per tenant with tenant context and fails closed without it.
  - N4: given a reset upload, when it is retried, then no `IdempotencyKeyReusedException` happens.
  - C12: given a signing job, when it stores, then no malware scan is asked for (the bytes are generated). The signing tests still pass.
  - C11 by Q1 (a): given a name with characters Noto Sans lacks, then the mark prints the person's Latin name or sign-in name, never "?". The copy code is unchanged.
- **Tests:**
  - `BookSearchPrintIT` and `MemberBookApiIT` additions;
  - `BookPurgeSweepIT` (with a cross-tenant case);
  - the `p5-*` matrix rows for the new 429s;
  - `CopyStamperTest` with an Arabic and a Bengali name;
  - Vitest for N6;
  - `ApiSchemaNamesTest` with the allowlist entry gone.

### T4 — Visual fixture and baselines, P2 and the search timing (M)
- **Goal:** the screens the visual suite could not reach get baselines; P2 gets its Playwright check.
- **Files:**
  - `web/e2e/visual/capture/` (a small capture script for the visual answers: a member's `mine`, a copy's detail, a committee type version with `book`, a meeting in progress with a vote open), checked in;
  - a range-serving PDF route and a `text/event-stream` stub in the visual mocks;
  - `visual/book-viewer.spec.ts`, `visual/voting.spec.ts`, `visual/live.spec.ts`;
  - `web/e2e/perf/book-first-page.spec.ts` (20 Mbit/s, 40 ms, under 2 s, in the nightly);
  - the nightly `book-volume` step that times a search over the 1,500-page volume copy (budget 500 ms p95);
  - ARIA snapshots (`toMatchAriaSnapshot`) of the viewer, the note dialog, the vote card, the sign dialog, the follow announcement and director Home (the automated stand-in for C18, by Q3).
- **Acceptance:**
  - Given the Linux Playwright container, when the visual project runs three times, then the new baselines pass every time (light, dark, RTL, phone, as the suite does).
  - P2: the first page shows in under 2 s on that profile.
  - The search timing is under budget on CI.
- **Tests:** the specs above. Render the baselines with `update-visual-baselines.sh changed`.

### T5 — Pen-test scope, ASVS, threat models, runbooks (S)
- **Goal:** the security review is ready to hand over, and Phase 5's security docs are true.
- **Files:**
  - `docs/security/pen-test-scope.md`: the Phase 5 section (design §4), with C10 under "Known and accepted";
  - `docs/security/asvs-checklist.md`: every Phase 5 row (E01–E09) checked to exist with its tests, and each one `met` or `partial` with its reason;
  - each Phase 5 `threat-model.md` with "Reviewed at phase close" and what changed;
  - `docs/runbooks/README.md` (new): one line per runbook, Phase 5's included (`board-books.md`, `voting.md`, `live-updates.md`, `signatures.md`, `director-mode.md`, rooms if merged).
- **Acceptance:** every test, matrix file and runbook a row cites exists (`git ls-files` check, written in the log). `node ci/check-adr-index.mjs` passes.
- **Tests:** docs only. The check script output goes in `log/T05.md`.

### T6 — Demo, the owner's two walks, the PR and the close (M) — needs the owner
- **Goal:** Phase 5 closes at M3, with the carried items stated.
- **Steps:**
  1. `phase-5-board-governance/demo.md`, from the epics' demo notes, in Phase 4's shape (Show / Who, where / What to point out).
  2. The agent's own pass over C18's flows, recorded in `ux-review.md`: by keyboard, plus the accessibility tree read from T4's ARIA snapshots. A pass with a screen reader by a person is carried (Q3 (b), the owner's answer).
  3. **The owner's walk 1 on dev** (about 40 minutes, design §5 steps 1–5): the book, voting and director mode (N5/N13, C20), once #410 and #411 are on dev. It can run before T1, T2 and T4 are done.
  4. **The owner's walk 2 on dev** (about 20 minutes, design §5 steps 6–9): review rooms and the close, with the reader check (C19), once rooms are merged into this branch and deployed to dev.
  5. Feedback from either walk is built on this branch until the owner says it is done (no PR before that).
  6. Open the lane's one PR (rooms and the close together); it gets a code and security review. Merge it when green.
  7. Run the master-only workflows by hand again, and run `board-cycle.spec` against dev.
  8. Write `retrospective.md`: the status of each exit criterion with evidence, what changed against the plan, what the gates caught, and what is carried.
  9. Record the exit in `overview.md §10`; update `STATUS.md`, MASTER_PLAN's M3 line and the phase log.
- **Acceptance:** each row of design §3 has its evidence or is marked carried with a reason. `master` is green on `ci`, nightly and `load` after the merge (run ids recorded).
- **Tests:** none new.
