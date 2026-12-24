# E01 Book compiler — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over the new flows; ASVS 5.0 chapter IDs as in the Phase 4 threat models.

## Data flows
1. A revision is published or a view changes (declaration, membership, guests). `book-plan` reads the views through `BookSources` and inserts PENDING books.
2. `book-compile` reads the pinned renditions from storage into a local spool, sanitises them, assembles each book, and stores it and its text as generated files.
3. An officer reads the status, previews "as", opens a book (ranges through `FileServing`), and asks for a compile again.
4. Logs, audit entries and task payloads about all of the above.

## Threats
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | Someone calls the book endpoints as an officer (a stolen session, CSRF on "Compile again") | 3 | Existing sessions and CSRF; officer status checked per request by `MeetingViewers`; matrix `p5-e01-book.yaml` | V7, V8 |
| T1 | A hostile paper (JavaScript, launch actions, forms, embedded files) carries active content into a book many directors open | 2 | Papers are scanned at upload (ADR-0029); the sanitiser strips actions, scripts, forms, attachments and media (design §3.3); PDF.js runs without scripting (ADR-0045); `BookSanitiserTest` over a hostile corpus | V5 |
| T2 | A stored book is swapped or altered | 2, 3 | Random object keys, per-tenant encryption, SHA-256 on the book row and file version; READY rows immutable by trigger; E02 adds fixity over copies | V14, V16 |
| T3 | A plan drifts from what was compiled (a retried run reads changed state) | 2 | The plan is stored on the book row and compiled from it alone; key = SHA-256 of the plan; idempotency key `book:{id}` on storage | V2, V16 |
| R1 | A secretary denies having previewed a member's book, or a compile is not traceable | 3 | `book.opened` (with the as-user), `book.compile.requested`, `book.compiled` and `book.compile.failed` in the hash-chained audit | V16 |
| I1 | **A book carries an item or paper its reader may not see** (restriction, clearance, members only, recusal) | 1, 2 | Plans are made only from `PaperAccess` views (the one rule, invariant 1); a property test shows a plan never exceeds its view, and that recusal never widens one; canaries in titles, papers and their text checked in every other view's PDF text, outline and metadata (as built: the BOOK surface of `PaperLeakIT` and `RecusalLeakIT`) | V8 |
| I2 | **A reader gets a stale book after a declaration or a membership change** | 1, 3 | The book is chosen from the reader's view at request time; the earlier key is never served to them; the plan after `DeclarationChanged` is debounced by 30 s and they have no book until theirs is ready (fail-closed) | V8 |
| I3 | Officers learn from the status who is recused (who shares which book) beyond what they may know | 3 | Officers already see declarations (ADR-0062). An officer recused from any item sees counts only, cannot preview "as", and opens only books within their own view | V8 |
| I4 | A placeholder or the contents disclose a hidden title or an invisible line's existence | 2 | Placeholders only for lines the reader sees; "Restricted item" for HIDDEN; lines they do not see leave no trace; restricted papers are not listed; the same words for every reason | V8 |
| I5 | Plaintext papers and books left on the node's disk | 2 | A spool per run, deleted in `finally`, with a startup sweep of stale spools; the runbook puts `java.io.tmpdir` on an encrypted volume; files 0600 | V14 |
| I6 | Titles or paper text in logs, audit details or task payloads | all | Ids, counts and hashes only (invariant 6); a log-scrubbing assertion in `BookCompileIT` greps the captured logs for the canaries | V14, V16 |
| I7 | The generic files endpoints serve a `book.file` | 3 | Purposes with `mayRead = false`; only the book module calls `FileServing` and `GeneratedFiles` (arch tests) | V8 |
| D1 | Huge or decompression-bomb papers, or very long books, exhaust memory, disk or time | 2 | Temp-file stream cache (heap < 256 MiB), page cap 3,000, spool cap 2 GiB, time limits per paper and book, two compiles per node, at most 60 views per meeting | V5, V15 |
| D2 | "Compile again" or a burst of declarations floods the scheduler | 1, 3 | One run per meeting (lease), a debounced plan, idempotency keys, a rate limit of 10 per hour per user | V2 |
| E1 | A member, guest or `forum.read` holder reaches officer book endpoints | 3 | 404 for everyone but officers (matrix); recused officers are refused "as" (`RECUSED`) | V8 |
| E2 | Generated files bypass the upload scan for content a user controls | 2 | `GeneratedFiles` only for purposes flagged `generated` and System-only, called only by `book` (arch test); the inputs were scanned at upload; type detection still runs | V5 |

## As built (T6)
- The ASVS column uses ASVS 5.0's chapters, where files are V5 and V12 is secure communication: T1 and E2 map to V5, T2 to V14 and V16 (corrected at the close; the rows are in `docs/security/asvs-checklist.md`).
- I5: the backend's `/tmp` is a 4 GiB volume in Helm (`files.tmpSizeLimit`) and Compose (`tmp`); the runbook `board-books.md` puts it on an encrypted disk.

## Residual risk
- A book's papers come from scanned inputs, and the book itself is not rescanned (ADR-0029 amendment). A scanner signature added after upload does not reach existing books until a rescan of stored files exists (ADR-0029's follow-up).
- Plaintext lives on the node's disk for the length of a compile. This is acceptable with an encrypted volume, and stated in the runbook.

## PR #409 review
- **D1 (security M5):**
  - The text pass checks a per-page deadline of 10 s, as well as the paper's, every 1,024 operators inside a page.
  - PDFBox's scratch files live beside the file they serve, inside the run's spool, at most 2 GiB each (`Scratch`). They count against the run's cap and go with the run.
  - The whole spool directory has a node cap, 4 GiB by default (`memo.book.spool-max-bytes`). A run past it is retried later.
  - The sanitiser reads at most 500 annotations of a page's `/Annots` without building the rest.
  - A stack overflow while reading a paper makes the paper UNREADABLE. An out-of-memory error is not caught.
- **SPOOL_FULL (code review B-S3):** an item fails only when its own files are over its share of the cap. When the run's other worker filled the spool, the item is retried.
- **I5 (security L6, L7):**
  - The start-up sweep deletes only the `run-*` directories the spool made, so a spool directory set to a shared place loses nothing else.
  - PDFBox's scratch no longer goes to `java.io.tmpdir` outside the spool.
  - The runbook now requires, not recommends, a dedicated, encrypted filesystem for the spool.
- **Layers (code review B-S5):** optional-content groups are kept as inert data (Type, Name, Intent), with their default OFF state, and merged into the book. A layer hidden in the paper stays hidden in the book and its copies.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the PR #409 review's changes.
- **Orphan versions (C13, E10 T3):** a book file stored just before a crash, whose row never became READY, was left in storage. `BookPurgeSweep` now deletes the objects of generated versions that no live row points to, per tenant, with the tenant's context. Rows and hashes stay. Test: `BookPurgeSweepIT`.
- **I5 and L7:** the dedicated, encrypted filesystem for the spool is required by the runbook. Recorded as known and accepted in `docs/security/pen-test-scope.md` (Phase 5).
- The residual risk (no rescan of stored papers) is unchanged.
- The ASVS rows are unchanged; the purge sweep has a row of its own (V14).

## After the nightly of 2026-12-24
- **D1:** a 598-byte paper with an object numbered 744444444 took the whole heap when saved (found by the nightly's fuzzing). A paper whose object numbers run more than 250,000 past its objects is now UNREADABLE before anything is written. Tests: `BookSanitiserTest`, stored fuzz input `huge-object-number`.
