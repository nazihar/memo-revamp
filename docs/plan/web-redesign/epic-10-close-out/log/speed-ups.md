## 2026-12-06 — Speed-ups (owner-approved, 2026-12-06)

Four changes, one PR (`ci/speed-ups`). None removes or weakens a check: CI runs every test it ran before, and the full `ktlintCheck` stays in the backend build.

### 1. Four e2e smoke shards instead of two

- `ci.yml` `e2e-shard`: matrix `[1, 2, 3, 4]`, `--shard=N/4`. The required aggregate check keeps its name, "e2e smoke (Playwright + axe on the real stack)".
- **How Playwright splits:** `fullyParallel: true`, and no spec uses serial mode, so `--shard` splits by **test**, not by file: equal counts of non-skipped tests, in file order (Playwright 1.64 `filterForShard`). The `E2E_FULL_MATRIX` tests are skipped and not counted.
- **Before** (two shards): run 47633864340 (`master`) took 11.4 and 16.4 min per job; #370's run 47635729453 took 13.8 and 15.5 min of Playwright alone. About 1¾ minutes of each job is set-up (stack, browsers).
- **Expected with four**, from the per-test times in those runs applied to today's 350 active tests (`/e/tmp` script, not committed):

  | Shard | Tests | Test time | Playwright on 2 workers |
  |---|---|---|---|
  | 1 | 88 | 887 s | about 8 min |
  | 2 | 88 | 651 s | about 6 min |
  | 3 | 87 | 819 s | about 7½ min |
  | 4 | 87 | 931 s | about 8½ min |

  So about 8–10 min a job with set-up, down from 14–17. The counts are equal by construction; by test time the slowest shard is 13 % over the mean and the quickest 21 % under.
- **Measured on #374** (run 47642545111): the four jobs took **10.8, 8.5, 9.4 and 8.9 min** (Playwright 6.8 min in shard 4), against 14–17 min for two.
- **Short of the 6-minute aim:** the suite has grown since the aim was set (two shards were 11 min then, 14–16 now). Each shard runs 2 workers (the 4-vCPU runner's default). Reaching 6 needs more shards (about 6) or 3–4 workers a shard; left to the coordinator.
- **The operator's codes (found by that run):** shard 4 failed `platform.spec.ts` "Organisations: the tabs…" and "the platform audit…" with `no TOTP code was accepted`. The traces show why: four operator sign-ins on two workers within a minute. One test's codes for the current and next step were refused (401, already used by the journey and the operator-bar test), and its third code got 429; the audit test got 401, then 429, then 200 after its 30 s were gone. The server takes only a step later than the person's last, within ±1 step, and 5 codes a minute (`OTP_PER_USER`). `master` had failed the same two tests the same way with two shards (run 47635140747), so the split by test made it likelier, not new. #372, merged meanwhile, shared one operator session per worker slot, which still left one sign-in per slot plus the journey's, racing.
- **Fix, for any shard count and spec layout:** `e2e/auth.ts` gets `withLock` (an exclusive `mkdir` in the git-ignored `e2e/.auth/locks/`), and `enterCode(…, person)` types that person's codes one worker at a time, each of a step later than the last one typed (recorded beside the lock), so each code is taken first time. `operatorPage` shares one session per project (not per slot), checked or signed in under a lock, so the other workers take the session it saves. A sign-in may wait for the next code step, as the old helper did; `operatorPage` gives its test 60 s more for that. No retries, no added sleeps, no server limit changed. Checked: six processes taking the lock at once ran one at a time.

### 2. The commit hook lints only the staged Kotlin files

- **Was:** any staged `.kt`/`.kts` ran `./gradlew ktlintCheck` over every project.
- **Now:** `ci/hooks/ktlint-staged.sh {staged_files}` runs the ktlint CLI on the staged files in `backend/`, `shared/` and `perf/` (the projects `ktlintCheck` covers), without build output or the generated jOOQ classes (the same excludes).
- **Same ktlint:** `com.pinterest.ktlint:ktlint-cli` at `libs.versions.ktlint` (1.8.0, the version the plugin runs), in a new `ktlintCli` configuration in `backend/build.gradle.kts`, its graph locked in `backend/gradle.lockfile` (55 entries added, none changed). Gradle fetches it from Maven Central like every other dependency; nothing else is downloaded. The plugin's own `ktlint` configuration could not be reused: it lacks the CLI's runtime (clikt-core, mordant). `printKtlintCliClasspath` hands the classpath to the hook, which caches it in the git-ignored `build/` and asks again only when `libs.versions.toml` or the backend lock changes. Same rules: ktlint's defaults; there is no `.editorconfig`, and one would apply to both.
- **Checked:** the CLI over every file `ktlintCheck` covers finds nothing (as `ktlintCheck` does), and a staged file with bad spacing fails the hook with the rule names.
- **Tried first:** the plugin's git filter (`-PinternalKtlintGitFilter`, what its own hook passes). A new file list each commit misses the configuration cache, so it took 170 s: not worth it.
- **Measured** (one staged `.kt` file, Gradle daemon warm, the dev Windows machine):

  | | Time |
  |---|---|
  | Before: `./gradlew ktlintCheck --quiet` | 199 s |
  | After: the hook, classpath cached | 4.5–8.6 s (three runs) |
  | After: the first commit after a ktlint version or lock change | 101 s, once |

- CI keeps the full `ktlintCheck` (unchanged).

### 3. One e2e spec file per task

Not done in this PR. #372 (E08 close, `platform.spec.ts`) was still open, and E06's close (`redesign/e06-t10-close`, `finding-account.spec.ts`) had no PR yet. Splitting the shared specs before they merge would cause the conflicts the split removes. Before the split: `playwright test --list --project=smoke` lists 446 tests in 47 files.

**Done in its own PR (`ci/split-specs`), after #374 and #375 (the E06 close) merged:**

- The five shared specs are now folders of one spec file per task or area:
  - `finding-account/`: 9 files;
  - `committee-pages/`: 11;
  - `admin-pages/`: 10;
  - `platform/`: 5;
  - `shell/`: 6.
- Every test moved unchanged, each with its comment. The only edits are imports, the files' doc comments (they said "append, don't reorder") and the paths one folder deeper (`../../src/i18n`).
- Helpers used by more than one new file moved to the area's helper module:
  - `expectLongForm`, `heldMeetingOfMcc` and `bigPdf` to `e2e/committee-pages.ts`;
  - the console's host, sign-in and `operatorPage` to a new `e2e/platform.ts`;
  - `nav` to a new `e2e/shell.ts`.
- The operator's lock and shared session (#374) work across the new files: `operatorPage` and the code lock live in modules, and the session file is still `e2e/.auth/<project>/operator.json`.
- **Count:** `playwright test --list --project=smoke` on `master` (with #375) gives 515 tests in 46 files. After the split it gives 515 tests in 82 files, with the same titles (sorted lists compared), and the same count per area (74, 126, 80, 27, 30).
- A check that every old line is in a new file found only imports, doc comments, `export`s and the adjusted paths.
- Not run against a local stack: E10 T1 held the stack lock. The PR's CI runs every file.

### 4. The rules, written down

- `AGENTS.md` §5 Step 5: **Lanes** (an epic has at most 3 PRs; a lane's tasks run one after another on one branch as one PR, with a handoff note in the lane's log) and **E2E tests** (a spec file per task). §4 Git and CI: **Flaky tests** are fixed the same day with a small PR, not rerun around.
- `web/e2e/README.md`: a Rules section with the three, and a line on the four shards and how `--shard` splits.
- `TESTING_STRATEGY.md` §10: the flaky-test rule updated to match (it said quarantine within 24 hours, fix within the next iteration).
