# E06 — fixes from the review of PR #404 (2026-12-21)

Lane **signatures**, branch `phase5/signatures`. Every finding of the review is fixed on this branch, with a test. No API
change (the contract and the web client are unchanged), no migration, no new dependency.

## Should-fix

### 1. A slot could stay APPLYING forever
- **Changed:** `SignatureApplier.apply` now wraps the whole try: the lock, the first reads (`prepare`), the steps and the
  end. Any `Throwable` is thrown back to the scheduler unless the try is the last (or the failure is final); then the slot
  is FAILED best effort (`failOrRethrow`): the step's code for an `ApplyFailure`, `SIGNING_ERROR` for anything else. If
  that cannot be recorded either, the original failure is thrown with the second one suppressed and an error logged; an
  `Error` is always thrown again after the attempt.
- **The sweep:** `StaleSigning` (in `SignatureJobs.kt`) fails slots still APPLYING an hour after their authorisation
  (`STALE_AFTER`; the job's three tries end within minutes). A platform task `signature-stale-sweep` fans out every 15
  minutes to one `signature-stale` task per active tenant (instance id = tenant id, as `docedit-expire-sweep`). A slot
  whose request's lock is held (a try still running) is left for the next sweep; `SignatureCompletion.failed` takes a
  `staleBefore` guard, so a slot re-authorised meanwhile is not touched. Audited `signature.failed` with `"stale": true`.
  The query is `SigningStore.applyingBefore`.
- **Tests:** `SignatureApplyIT` "a failure outside the steps is tried again and FAILED on the last try, and one never
  recorded is swept": the lock's connection times out (`SQLTransientConnectionException`, a checked exception) → thrown,
  then FAILED `SIGNING_ERROR` on the last try; the job's first reads fail → FAILED; neither the lock nor the failure can be
  had → thrown, the slot stays APPLYING; the sweep leaves it while fresh and while its lock is held, fails it an hour on
  (audited as stale), and a late try then does nothing.

### 2. The advisory lock tied up a pool connection for the whole job
- **Changed:** `SigningLocks.holding` (blocking `pg_advisory_lock`) is now `tryHolding` with `pg_try_advisory_lock`: a try
  that finds the lock taken returns false at once, having done nothing. A per-node semaphore (`AT_ONCE = 3`) caps the
  signings that run at once, so at most 3 pooled connections per node are held for the locks (pool 10, scheduler threads
  10); a fourth try is busy too.
- **Busy rescheduling:** `signature-apply` is now a `Jobs.tenantStepTask` (a `CustomTask`): `apply` answers false when busy
  and the task reschedules the same instance `SigningLocks.BUSY_RETRY` (5 s) later. A busy turn is not a failure; as
  db-scheduler counts, the tries start again after it (a completed turn resets `consecutive_failures`), so a request under
  contention may get more than three tries in all, which is harmless. A step task also revives a dead execution. The instance
  id (`<slot>:<version>`) and the data are unchanged, so executions already in the table still run.
- **Sign outside the transaction:** the job reads the credential in a short read transaction and calls DSS outside any.
  `SoftwareCredentials` now takes `TenantTransactions`: `sign` checks the tenant context is the credential's and reads
  the wrapped key in a short `readInTenant` of its own (it joins the caller's transaction when there is one), then unwraps
  and signs outside it.
- **Tests:** `SignatureConcurrencyIT`'s two tests are kept (both signers land, in order; the same job twice writes one
  revision), their tries run again while busy as the scheduler does; new: "a try that finds the request's lock taken, or
  the node's signings all running, is busy and changes nothing". The lock holder for the tests is
  `SigningFlowFixture.holding`.
- **Not done:** the lease column (the review's alternative). It would need a `V2` migration, a rewrite of the request's
  guard trigger (a lease must not move the request's `version`, which the sign call's `If-Match` uses) and new jOOQ
  classes, for no gain over the try-lock with the cap.

### 3. The stored revision's hash was never compared with the bytes validated
- **Changed:** `signAndCheck` returns a `SignedOutput` (field, file, SHA-256, DSS's verdict); the output is hashed after
  the checks. `SignatureCompletion.signed` requires the stored version's SHA-256 to equal it, else logs the version as an
  orphan ("it is not the output validated") and throws `ApplyFailure(STORAGE, final = false)`: tried again, FAILED
  `STORAGE` on the last try. Nothing is written in that transaction.
- **Test:** `SignatureApplyIT` "a stored revision that is not the output validated is never the head, it is tried again
  and FAILED", with uploads that store altered bytes.

## Nits

### 4. Check jobs were not de-duplicated
`SignatureJobs.check(requestId, headRevision, requestedBy)` schedules instance `<request>:<revision>` with
`scheduleIfNotExists`: asks while a check of that head waits join it (the first asker is the one recorded). Test:
`SignatureApplyIT` "asks for a check of one head join one job, and a new head is a new one" (a recording `SchedulerClient`:
two asks on revision 0 give the same instance id, an ask after a signature a new one).

### 5. Certificate refusals came after the step-up
The sign call now refuses `NO_CERTIFICATE` / `CERTIFICATE_NOT_VALID` before asking for the step-up. The rule is one
component, `SigningCertificateCheck` (in `SignatureSigning.kt`: valid now, nonRepudiation, a chain to an active anchor),
used by `SignatureSigning` and by `SignatureViews.mine`, so `canSign` is false with `CERTIFICATE_NOT_VALID` for a
certificate whose anchor was retired (it used to say true). Test: `SignatureApplyIT`'s refusals test now runs with a
day-old step-up: both refusals come back as 409, the view says `NO_CERTIFICATE` and then `CERTIFICATE_NOT_VALID`, and a
good certificate then gets 401 until the step-up.

### 6. The web sign dialog did not refresh on 403
`dialogs.tsx`: the sign and cancel dialogs refresh the card on 403 as well as 409 and 412 (`STALE`). Vitest: "a refusal
for access lost since the view was read (403) reads the signatures again" (it fails without the change).

### 7. `SignatureLeakIT` did not probe sign and name-a-signer
Both are probed for the recused secretary and the recused member on the record and the extract: 404.

### 8. Two smaller points
- `SignatureViews.build` returns `cancelReason` only when the viewer reads the document. Test: `SignatureReadingIT` "a
  signer who can no longer read the document still sees its signatures cancelled, but not why".
- "Zeroed after use" corrected in `SigningKeys`, `SoftwareCredentials`, `SignatureApplier`, design §1.3, threat model I2,
  the runbook and the ASVS row: the decrypted PKCS#8 bytes are zeroed; the parsed `PrivateKey` cannot be wiped and lives
  until garbage collection.

## Docs
Design §1.3 (the order of the sign call's checks, the try-lock and cap, signing outside a transaction, the hash check, the
failure on the last try and the sweep, the key bytes), §3 (the view's `cancelReason`, the check job's instance), §7 (the
jobs); threat model I2; runbook; ASVS V11 row.

## PR #404's first CI run (run 50675370824, on `17f86c7f`, before these fixes)

### `backend build`: `:backend:spotbugsMain` failed (exit code 3)
Exit code 3 is "bugs found" (1) plus "classes missing" (2); only the first fails the task. 20 medium findings, all in the
signature module, all fixed or filtered with a reason:
- **17 × `RCN_REDUNDANT_NULLCHECK_OF_NONNULL_VALUE`** in `SignatureRequestStore` (`toRequestRow`, `toSlotRow`,
  `latestCheck`): `checkNotNull` on jOOQ record properties that the generated Kotlin types as non-null (NOT NULL columns
  without a default). Real, if harmless: the checks are gone; the ones on nullable-typed properties (columns with a
  default: `level`, `state`, `head_revision`, `version`) stay.
- **2 × `OBL_UNSATISFIED_OBLIGATION`** in `SigningLocks` (`prepareStatement(…).use { }`, `executeQuery().use { }`) and
  **1** in `OfflineValidationPolicy.create` (`getResourceAsStream(…).use { }`): Kotlin's `use` closes in
  `kotlin.io.closeFinally`, which SpotBugs does not model. `SigningLocks` joins the existing raw-JDBC entry of
  `config/spotbugs/exclude.xml`; `OfflineValidationPolicy` gets its own entry with the reason.
- **The missing `org.jetbrains.annotations.*` classes** (`Blocking`, `ApiStatus*`, referenced by a dependency's
  bytecode) are a warning only: with the findings gone `spotbugsMain` passes while still printing them. The repo has no
  precedent for adding annotation jars to the SpotBugs classpath, so none is added.
- `spotbugsMain` passes locally now.

### `web`: `pnpm --filter web lint` ran out of memory
- **Plain growth, no single cause.** Nothing new is linted that should not be: the generated client and the routes tree are
  ignored, the message catalogues are JSON (not linted, and no TypeScript imports the pseudo-locale files), and the lane's
  files are all in the app or e2e tsconfig (none falls to the slow default project). The type-aware lint of the whole app
  sits at about 2 GB: run here with `--max-old-space-size=2048`, **master itself runs out of memory too** (a temporary
  master checkout, the same `node_modules`), and so does this branch. CI's default heap is about 2 GB (the GC log in the
  failure), so master passes there just under the limit and the lane's ~2,400 lines of TypeScript tip it over.
- **Changed:** `web/package.json`'s `lint` runs ESLint with `node --max-old-space-size=4096 node_modules/eslint/bin/eslint.js`
  (cross-platform, unlike `NODE_OPTIONS=` in a script; the repo had no heap setting anywhere). The pre-commit hook lints
  staged files only and is unchanged. The full lint passes locally with it.

### `backend tests (4)`: `ObjectStoreIT`, two tests
- **Not reproduced and not the lane's.** Both failures are SeaweedFS answering HTTP 500 "We encountered an internal
  error" (after the SDK's four attempts) to the first `PUT` into the `work` bucket; the record-bucket tests of the class
  passed in the same run. The lane changes nothing in `files` or `common.storage`, nor the storage container
  (`TestObjectStorage`, `deploy/seaweedfs`), and no signature test ran before it in that shard (shard 4 ran workflow,
  docedit, identity and the matrix first). `ObjectStoreIT` passes locally (7 of 7) on this branch.
- A likely cause, not proven: the test server runs `weed server -volume.max=0 -master.volumeSizeLimitMB=1024`, so it sizes
  its volume count from the runner's free disk, and a new collection (`work`) cannot grow a volume when the disk is low.
  If it recurs on master or another branch, that is the place to look (a fixed `-volume.max` in the test container).
  Left for the re-run of CI to confirm.

## Tests run
- `./gradlew :backend:test --tests 'com.memo.signature.*'`: 119 tests, all pass after one fix (`SigningProviderStartupTest`
  builds the provider bean, which now takes `TenantTransactions`: a mock added). Again after the SpotBugs fixes:
  `SignatureApplyIT` (7), `SignatureConcurrencyIT` (3), `SignatureRequestsIT`, `ObjectStoreIT` (7): pass.
- `ArchitectureRulesTest` (21), `ModularityTest` (2), `AuthorizationMatrixTest` (2,949), `PaperLeakIT` (2),
  `SigningProviderStartupTest` (3): pass.
- `detekt`, `ktlintCheck`, `spotbugsMain`: pass.
- Web: `tsc -b` clean; `vitest run src/features/signatures` 14 passed (the new case fails without the change); `pnpm lint`
  (the whole web, the new heap) and `prettier --check` on the feature clean.

## CI run 50685257336 (fd8e9902): causes and fixes
The runner of a private repository has 2 CPUs, 8 GB of memory and 14 GB of disk (GitHub's runner reference).
- **SeaweedFS out of volumes (master too, since 2026-12-20).** `-volume.max=0` gives about one volume slot per GiB free,
  and the master grows 7 volumes at once for a bucket's first write; on the runner's small disk the first bucket took
  the slots and the other got none, so its PUTs answered S3 500 ("No writable volumes and no free volumes left",
  reproduced on a 3 GiB disk). Behind master's and this PR's e2e failures (minutes template preview 500, legacy import's
  metadata step, templates, minutes approval, committee cycle, search) and the backend's `ObjectStoreIT`, `DocEditIT`
  (no file from the upload) and `DefinitionLifecycleIT:162` (submit 422: the document upload had failed). Fixed in
  `deploy/seaweedfs/start.sh`: one volume per growth (`WEED_MASTER_VOLUME_GROWTH_COPY_1=1`, overridable).
- **`sign-minutes.spec.ts:58` never passed on a fresh stack.** `DemoSigningSeedOnStartup` signed at start-up, before the
  demo meetings (seeded on the demo memos' thread) and the record and extract jobs; "the next start signs it" never came
  on CI. Now the signers are seeded at start-up and the documents on a `demo-signing` thread, asked again every 10 s
  (up to 15 min) until both exist.
- **Runner shutdowns in backend shards (both runs of #404, not master's).** No OOM or disk message before them; most
  likely memory: the test JVM (3 GiB heap, ~2.8 GB resident here), the Gradle daemon and the Kotlin daemon (~1 GB kept
  after compiling) beside PostgreSQL, SeaweedFS and clamd on 8 GB. The job now compiles, stops both daemons, then tests;
  `ci/resource-trace.sh` logs memory and disk once a minute in the backend and e2e test steps, so a next shutdown shows
  which one ran out.
- **`AccessAdminIT` (two admins revoking each other): a flake, fixed.** When the two revokes do not overlap, the second
  actor is no longer an administrator and gets Forbidden rather than LAST_ADMIN; both leave one administrator. The test
  now accepts either refusal and checks that one administrator's grant is left.
- **`list-kit.spec.ts:23`: a false positive of axe's, fixed in the fixture.** Base UI's focus guards (aria-hidden,
  tabindex 0, passing focus on) are accepted by axe only when it finds a modal open, which it does by sampling five
  viewport points for a large fixed element; the menu's backdrop has a hole around its trigger, and when the scroll put
  the sort trigger on the top-right sample point (1120, 90 of 1280 × 720, seen in the failure's screenshot) axe saw no
  modal. Failed once in each of the two runs (light Arabic, then light English). `e2e/fixtures.ts` leaves
  `[data-base-ui-focus-guard]` out of axe (`FOCUS_GUARDS`); the page behind a modal is still checked (`primitives.spec`).

## CI run 50691421647 (14182f94)
- Backend: all four shards green; the trace showed 7.9 GB in all and down to 0.8 GB available at the shards' start.
- SeaweedFS: no S3 500 left; memo-gaps and legacy-import passed.
- `sign-minutes` still failed: the minutes page said "The record could not be made". The record is the minutes' Word
  document converted by the document server (`NO_CONVERTER` otherwise), and the PR stage's smoke stack has none (as
  `minutes-approval.spec` already allows). The three tests that need the record now skip when it is FAILED and run in
  the nightly (ONLYOFFICE, `E2E_DOCUMENTS=1`) and on the local stack.
- The same log showed "Demo notes, access and templates not seeded: definitionKey:unknown": the demo memos' thread was
  started by a runner of the same order as the workflow seeder and raced it; issuing the test certificates on the main
  thread (7 s) made it lose. `DemoMemoSeedOnStartup` now starts on `ApplicationReadyEvent` (after every runner), and
  `DemoSigningSeedOnStartup` issues the certificates on its own thread too.

## CI run 50697007493 (87529358)
- `EventPayloadRulesTest`: `@EventListener(ApplicationReadyEvent)` broke the rule that `@EventListener` takes the app's own
  events; `DemoMemoSeedOnStartup` is an `ApplicationListener<ApplicationReadyEvent>` instead (8efb6e8c).
- `sign-minutes` skipped as intended on the smoke stack; the demo's templates were seeded again.
- `meeting-agenda.spec.ts:38` (focus after removing a paper): a race in the app, not the lane's. The server answered the
  removal in 60 ms, before the confirmation had finished closing; `focusWhenGone` found the row gone while focus was still
  in the closing confirmation (not "lost"), gave up, and the confirmation then left focus on the page (its opener had
  gone). It now waits while focus is in an alert dialog or a closing surface (`agenda/focus.ts`, `focus.test.ts`: the
  first case fails without the change).
