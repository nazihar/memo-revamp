# PR #409 — review fixes

Lane `book`, branch `phase5/book`. There were two reviews of the PR at 066ca997:
- the code review: 0 blockers, 13 should-fix, 7 nits;
- the security review: 6 medium, 9 low.

The lead decided how each finding is handled. Each finding was checked against the code first, and all of them held. Each entry below gives the finding, then what was done (or why it was recorded rather than fixed) and the test. Backend paths start at `backend/src/main/kotlin/com/memo/`; test paths at `backend/src/test/kotlin/com/memo/`.

## Code review: backend

- **B-S1. A book planned while a paper's rendition was pending got a key that readers never computed again** (0 pages, then the real count).
  - **Fix, the key:** a paper's page count is still stored in the plan, but it is no longer part of the content key (`BookPlan.contentKey`, `BookPlanJson.tree(pages = false)`). The pinned file version decides the pages. The sanitiser takes 0 as "take what the rendition has", and checks the count only when it is known.
  - **Fix, the listener:** `BookPlanScheduler.onRendition` listens to `files.RenditionDone` (PDF). It asks for a debounced plan of every meeting with a PENDING, WAITING or COMPILING book whose plan pins that version (`BookStore.meetingsPinning`, a jsonb containment query).
  - **Tests:** `BookPlanCanonicalTest` (0 and 12 pages give one key, and both canonical forms keep their pages). `BookCompileIT` "a rendition done for a paper that a book on its way pins…": the meeting is found while its books are on their way and not once they are READY; one PDF rendition asks for one plan; a TEXT rendition asks for none.
- **B-S2. A lost compile or copy job left books COMPILING or PENDING for good, and Compile again answered 409.**
  - **Fix, the sweep:** a recurring platform task, `book-sweep-tenants`, runs every 10 minutes. For each tenant it schedules `book-sweep`, which asks for:
    - the plans of published meetings without one;
    - the runs of meetings with PENDING or WAITING books, or with COMPILING books whose lease is gone or expired (`BookBuilds.waitingMeetings`);
    - the copy runs of meetings with PENDING copies, or with MAKING copies past their lease (`BookCopies.waitingMeetings`).
    The start-up backfill does the same through one shared `kick`.
  - **Fix, Compile again:** Compile again now also counts books and copies that are still waiting, and asks for their runs again. It answers 409 `NOTHING_TO_COMPILE` only when nothing failed, nothing waits and the plan did not change.
  - **Tests:** `BookCompileIT` "the sweep finds books left COMPILING once their run's lease has run out…". `BookApiIT`'s Compile again test: 202 while the reset book waits, then 409 once all are READY, then 429 at the 11th call.
- **B-S3. SPOOL_FULL failed the book or copy for good, though the run's two workers share the spool.**
  - **Fix:** `SpoolFull.alone` is true only when the item's own files are over its share of the cap (the cap over the two workers). In that case it is FAILED `SPOOL_FULL` as before. Otherwise the other worker filled the spool, so the item is retried with backoff (`BookBuilder`, `CopyBuilder`); after the retries it is FAILED `SPOOL_FULL`, not `GAVE_UP`.
  - **Tests:** `BookSpoolTest` (alone true and false).
- **B-S4. The plan and the copy issue read the revision before taking the meeting lock.**
  - **Fix:** `BookPlanner.plan` and `CopyPlanner.issue` take `lockMeeting` first, then read the revision, the books and the copies. Under READ COMMITTED, the reads after the lock see the later revision. A meeting never planned and without a revision still returns `Nothing` without a lock.
  - **No new test.** The race needs a pause between the read and the lock, which the code no longer has. The existing serialisation tests (`BookCompileIT` "of two runs at once…", the plan tests) run on the new order.
- **B-S5. The sanitiser dropped `/OCProperties`, so layers hidden by default showed in books and copies.**
  - **Fix:** `OptionalContent.clean` keeps the optional-content groups as inert data: at most 1,000 groups, `Type` OCG only, each trimmed to `Type`, `Name` and `Intent`. It also keeps a default configuration whose `OFF` lists the hidden groups (it resolves `BaseState` OFF and the ON and OFF lists by identity). `BookBinder` merges each paper's groups and OFF lists into the book (`OptionalContent.merge`), and the copy keeps the book's catalog.
  - **Tests:** `BookSanitiserTest` "a layer the paper hides by default stays hidden in its book…" (hidden in the sanitised paper and in the book, and the groups keep only Type and Name).
- **B-S6 (= security M2). A CREATE and a SHARE of one annotation in one batch lost the named recipients, and the share was not audited or announced.**
  - **Fix:** the batch's end-of-batch writes compare each touched annotation with its row before the batch (none, for a CREATE). They run over every annotation that changed, so the recipient rows, `book.annotation.shared` and the notices all follow.
  - **Tests:** `AnnotationShareIT` "a note made and shared in one batch…": one recipient row, the recipient sees it, one audit entry with `added`, and each recipient told once.
- **B-S7. The feed's cursor skipped the operations of hidden annotations, so a client never got them when access returned.**
  - **Fix:** each meeting has a view epoch (`book_meeting.view_epoch`, `views_sha256`, migration `book/V5__review_409.sql`). A plan raises it when the hash of every reader's key changes, that is, when any reader's view changes. The feed answers `epoch`, and takes the client's last one as `epoch=`. It answers `resync: true` when the two differ; the client then reads from `after=0` again.
  - The epoch is per meeting, so a reader may be told to resync for someone else's change. That costs one read and never loses an operation; ADR-0081 and E04 design §3 say so.
  - **Tests:** `AnnotationApiIT`'s declaration test (no resync before; resync and a higher epoch after a recusal; resync again after the withdrawal).

## Code review: web

- **W-S1. Escape and the shortcut keys acted on the viewer under the Share and Download-with-notes dialogs.**
  - **Fix:** `covers()` (`annotate/Annotate.tsx`) tells whether a dialog is over the viewer. `BookViewer` and `useZoomKeys` ignore keys while one is.
  - **Tests:** `book-share.test.tsx`, `book-notes-export.test.tsx`.
- **W-S2. "Try again" never reloaded the PDF.**
  - **Fix:** an attempt counter in `BookViewer` is part of the document's key.
  - **Tests:** `book-annotate.test.tsx`.
- **W-S3. Earlier versions offered Edit, Delete and moving one's own marks.**
  - **Fix:** `NoteCard` takes `readOnly`; marks move and nudge only on the current copy.
  - **Tests:** `book-annotate.test.tsx`.
- **W-S4. A late search answer was applied after the copy changed or the book closed.**
  - **Fix:** `SearchPanel` is keyed by copy. Each answer checks the question it belongs to, which an unmount moves on. The query has `gcTime: 0`.
  - **Tests:** `book-search-print.test.tsx`.
- **W-S5. The `mine` poll kept the session alive on the "no longer available" screen.**
  - **Fix:** MyBook stops polling there.
  - **Tests:** `my-book.test.tsx`.
- **W-S6. Ctrl+P before the PDF loaded recorded a print that never happened.**
  - **Fix:** Print is offered only once the PDF has opened. Nothing is recorded without a drawn page, and no toast shows once the print is aborted.
  - **Tests:** `book-search-print.test.tsx`.

## Code review: nits

- **N1. With a session idle under 15 minutes, every committee-type save failed on the book's 15 minutes.**
  - **Fix:** a new type's preset idle minutes are min(15, the organisation's session idle) (`ForumTypeChecks.withinSessionIdle`, used by `ForumTypes.create`). An existing version keeps its check: it names its field, and the editor shows it.
  - **Tests:** `ForumTypeBookPolicyIT` (session idle 10 gives a new type 10).
- **N5. Under StrictMode the annotation queue stopped for good.**
  - **Fix:** `OpQueue.resume()` is called in the effect's setup.
  - **Tests:** `annotate/queue.test.ts`.
- **N6. Download with notes could bring back the Download band.**
  - **Fix:** the immediate invalidate is gone; the local DELETED stands.
  - **Tests:** `book-notes-export.test.tsx`.
- **Recorded, not fixed (for E10):**
  - **N2:** one share notice per author, recipient and meeting an hour, against share/unshare spam. The rate limit (120 batches a minute) bounds it today.
  - **N3:** a file stored just before a crash, whose row then went STALE, is not purged. This is the same as L8 and is answered there.
  - **N4:** the storage idempotency keys restart with `attempts` after a reset. A new `a0` upload then burns one attempt with `IdempotencyKeyReusedException`, and the retry goes through. The fix is to key on `version`.
  - **N7:** the same finding as security L3.

## Security review: medium

- **M1. A SHARE probe told any reader who sees an item in full, revealing others' declarations of interest.**
  - **Fix:** any reader of the meeting may be named. There is no per-recipient `NOT_A_READER` beyond "not a reader of the meeting". A recipient who does not see the item is never shown the mark, nor told of it (placement and view rules, ADR-0081).
  - **Tests:** `AnnotationShareIT` "any reader of the meeting may be named…" (the recused presenter is APPLIED with one row, sees nothing and is not told).
- **M2:** the same finding as B-S6.
- **M3. The recipients list named every reader to every reader, guests and item attendees included.**
  - **Fix:** a non-officer's list holds the committee's members and alternates, plus the secretary option (`BookSources.committeeReaders`). Officers keep the full list.
  - **Tests:** `AnnotationShareIT` (a member's list has no presenter and has the secretary; the secretary's list has the presenter).
- **M4. Officers could fetch the unwatermarked book at any time.**
  - **Fix:** every request for `getBookContent` needs a fresh step-up (`StepUpCheck.require`, the tenant's window, 5 minutes by default). Each fetch from the start of the file (no range, or `bytes=0-`) is audited as `book.officer.opened` with who and as whom. Ranges within an open are not audited.
  - **Fix, web:** the officers' panel runs a one-byte probe through the step-up before it opens the viewer. A cancelled step-up leaves the panel as it was.
  - The residual (an officer who steps up can still save the file, and the file names no one) is stated in E02 threat model I7.
  - **Tests:** `BookApiIT` (2 entries for a full GET and `bytes=0-`, none for ranges; 401 `step-up-required` once the session's factors are old); `book-panel.test.tsx` (cancel, then confirm).
- **M5. Hostile PDFs could exhaust CPU, heap or disk.**
  - **Per-page time limit:** the text pass checks a per-page deadline of 10 s (and the paper's) every 1,024 operators, inside the page (`BookText.OnePageStripper.processOperator`). The stamper copies each content stream in 64 KiB chunks against a per-page 10 s deadline. Tests: `BookTextReuseTest` (operators checked within the page; `TIME_LIMIT`), `CopyStamperTest` (`TIME_LIMIT` on a long page).
  - **PDFBox scratch counted:** every file-backed PDFBox document keeps its scratch file beside its output, inside the run's spool (`Scratch.beside`, `MemoryUsageSetting.setupTempFileOnly(2 GiB)`), so the spool check counts it and the run's deletion removes it. Test: `BookSanitiserTest` (the scratch file beside the file; a 4 KiB cap throws).
  - **Annotation cap per page:** the sanitiser reads only the first 500 entries of `/Annots` as a `COSArray`, without building the rest, and logs the count dropped (counts only). `StackOverflowError` reading a paper makes it UNREADABLE. `OutOfMemoryError` is not caught: the JVM may not recover from it. Test: `BookSanitiserTest`.
  - **The `/tmp` size limit:** Compose cannot cap a named volume portably, and a tmpfs would take the cap from RAM. So the cap is enforced by the application, node-wide: `memo.book.spool-max-bytes` (`MEMO_BOOK_SPOOL_MAX_BYTES`, 4 GiB, set in `compose.yaml`). Runs past it are retried later (`SpoolFull(alone = false)`). The runbook asks for a dedicated, encrypted filesystem of at least that size. Test: `BookSpoolTest` (the node cap).
  - **Not done (for E10):** stamping once per book by wrapping the content streams by reference, instead of re-encoding them per copy. The per-page deadline bounds each copy today.
- **M6. Annotations allowed unbounded storage per member.**
  - **Fix:** the stored operation payloads are counted per author and meeting (`book_annotation_log.payload_bytes`). A batch that adds bytes past 5 MB is refused 422 `QUOTA`; DELETEs clear payloads and are always taken.
  - The cap is per member and meeting, across their copies, not per copy, because the log row is per author and meeting. ADR-0081 and the runbook say so.
  - **Tests:** `AnnotationApiIT`'s limits test (an UPDATE past the quota is 422 `QUOTA`; a DELETE is applied and the bytes drop).

## Security review: low

- **L4. The two downloads were state-changing GETs open to cross-site navigation.**
  - **Fix:** both refuse a request whose `Sec-Fetch-Site` is present and not `same-origin`, with 403 `CROSS_SITE` (`SameOrigin`, `book/api/BookProblems.kt`). A browser that sends no such header is let through.
  - **Tests:** `BookSearchPrintIT`'s download test (cross-site, same-site and none are refused and not recorded; same-origin downloads). The copy-with-notes download shares the same one-line guard.
- **L5. The book policy fell back to PRINT when it could not be read.**
  - **Fix:** a version without `book` still has the defaults (PRINT). A meeting or version that cannot be read fails closed to READ_ONLY.
  - **Tests:** `MemberBookApiIT` "a meeting whose policy cannot be read is read only…".
- **L6. The spool's start-up sweep deleted everything in its directory.**
  - **Fix:** it deletes only the `run-*` directories that the spool made, without following links.
  - **Tests:** `BookSpoolTest` (a stray file and directory stay).
- **Recorded for E10** (threat models E02/E03/E04, as noted there):
  - **L1:** READ_ONLY and PRINT do not protect the bytes; a whole-file GET is audited like a view. Accepted as E03 I5. The distinct audit and rate limit of whole-file GETs go to E10.
  - **L2:** an officer's look at someone's copy carries that member's name. The runbook's step to list every opener of a leaked copy is now marked mandatory.
  - **L3:** the watermark is a separable last text block, and non-Latin names print "?". Interleaving the marks and drawing them as outlines goes to E10. **The font for non-Latin names waits for the owner.**
  - **L7:** plaintext papers and scratch outliving a run on Compose. PDFBox scratch now lives in the run's spool, which the start-up sweep clears (M5). A dedicated, encrypted filesystem is now *required* in the runbook.
  - **L8:** a prepared copy with notes left unpurged after a crash or a lost purge job. A periodic purge sweep of rows that are not live goes to E10.
  - **L9:** search has no concurrency cap. A per-user cap of 1–2 and a node-wide semaphore go to E10.

## Also in this round

- **gitleaks:** `.gitleaks.toml`'s allowlist takes `^bytes=\d+-\d*$`, the Range values in tests. gitleaks v8.30.1 (docker) on a fresh `git archive HEAD`:
  - with the regex: no leaks;
  - without it: 2 findings.
- **AnnotationExportIT flake** (export FAILED instead of READY, 3 of 8 runs). There were two causes:
  - **The shared scheduler table.** Test contexts share `system_scheduled_task`, and another context, with its jobs off, could take the run. The prepare task now puts the run back (2 s) on a node whose `jobs` switch is off (`AnnotatedCopyJobs`).
  - **The spool directory.** The director lane traced one failure to the spool's directory under the system temp vanishing mid-run. `BookSpool.open` now makes the directory again when it is missing (test: `BookSpoolTest`). The test JVM's spools now live under `backend/build/tmp/test-spools` (`TestSpools`, `memo.test.spool-root`), not the system temp.
- **Step-up in the book tests:** the officers' tests sign in per test, within the 5-minute window.

## Tests run (locally)
- **Backend:**
  - the book, forum and meeting packages, with the leak, arch, module, contract and upload suites: 650 tests;
  - five failures on the first run, then fixed and run again:
    - three tests still expected the old rules (the policy's fail-open default, PaperLeakIT's `NOT_A_READER` share, the RecusalLeakIT chair's book read without a fresh step-up);
    - one limits test needed its live-annotation count reset;
    - the module metadata needed regenerating;
  - the eight affected classes then passed: 46 tests;
  - ktlint, detekt and spotbugsMain are clean.
- **Web:**
  - Vitest over `components/doc-viewer`, `features/meetings/page` and `features/forums`: 14 files, 179 tests;
  - `tsc -b`, ESLint, Prettier and `pnpm i18n` are clean.
- **e2e:** the eight book journeys ran on the lane's own stack (backend 8085, preview 4175, database `memo_book`).
  - 7 passed. `e04-t6-share` failed: it still expected a recused reader to be refused.
  - After the spec was updated to name that reader and check that they never see the note, it passed.
