# E02 Book publishing and watermarked copies — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over the new flows; ASVS 5.0 chapter IDs as in E01's threat model.

## Data flows
1. A plan or `BookReady` issues copies (`CopyPlanner.issue`) and computes changes between plans.
2. `book-copy` fetches a READY book into the spool, stamps one copy per reader with their name, and stores it as `book.copy`.
3. `BookCopyReady` notifies the owner (in the app and by email).
4. Officers read the status with copies, "what changed", "as" with versions, and open copies.
5. Logs, audit entries and task payloads about all of the above.

## Threats
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | A copy made for the wrong person (a stale key, a reused copy row) carries another member's name or content | 1, 2 | The copy is unique per `(user, book)`; the run checks the person's key again just before stamping (invariant 4); the name is read by user id at stamping; the property test (every page, every member, the right name) | V8, V2 |
| T1 | A stored copy is altered or swapped | 2, 4 | Per-tenant encryption and random keys (`GeneratedFiles`); SHA-256 on the copy row; READY rows frozen by trigger; no DELETE grant | V14, V16 |
| T2 | The watermark is removed from a leaked file | 2 | Drawn into the page's single content stream: no layer, annotation or separate stream to delete; the copy code and the trailer `/ID` trace a file; stated honestly as deterrence plus audit (ADR-0078) | V14 |
| R1 | A member denies receiving a version, or an officer denies opening someone's copy | 2, 3, 4 | `book.copy.made` (owner, code, hash), the notice record, `book.copy.opened` (copy, owner) in the hash-chained audit | V16 |
| I1 | **A "what changed" summary reveals a title the reader may no longer see** (a line restricted or recused since the earlier version) | 1, 4 | Texts come only from the newer plan; lines that left the book are counted, never named (invariant 5); `BookDiffTest` property; canaries in the COPY probes | V8 |
| I2 | **An older copy is served after a late declaration or restriction** | 4 | Older copies only while their book is within the person's view now (invariant 6); a leak test declares after a copy is READY | V8 |
| I3 | Names, titles or text in logs, task payloads, audit details or notices | all | Ids, counts, hashes and codes only; notices carry the committee and date, never a title (ADR-0030); the log scrub in `BookCopyIT` greps for a canary name and title | V14, V16 |
| I4 | The generic files endpoints serve a `book.copy` | 4 | Generated purpose with `mayRead = false`; only `book` calls `FileServing` and `GeneratedFiles` (E01's arch tests) | V8 |
| I5 | A recused officer learns, through the officers' "what changed" or versions, about an item they are recused from | 4 | Counts only for a recused officer; someone else's copy is 404 for them; their own copy only within their view | V8 |
| I6 | Plaintext books and copies left on the node's disk | 2 | E01's spool: per run, deleted in `finally`, swept at start-up, owner-only, on the encrypted `/tmp` volume (runbook) | V14 |
| D1 | Copies for many readers and versions exhaust storage or the node | 1, 2 | Copies only for moved keys; one fetch per book per run; two copies per node; a 5-minute limit per copy; the 2 GiB spool cap; the bytes recorded per copy (metric and runbook) | V15 |
| D2 | "Compile again" or bursts of declarations flood the copy job | 1, 4 | One copy run per meeting (lease); E01's debounced plans; the existing rate limit and idempotency key on compile | V2 |
| E1 | A member, guest or `forum.read` holder reaches the copy endpoints before E03 | 4 | 404 for everyone but officers (matrix `p5-e02-book-copies.yaml`) | V8 |
| I7 | **An officer saves the unwatermarked book** (it names no reader, so a leak points at every officer who opened it) — PR #409 security review M4 | 4 | Every request for the book needs a fresh step-up (the tenant's window, 5 minutes by default); each fetch from its start (no range, or `bytes=0-`) is audited `book.officer.opened` with who and as whom, ranges within an open are not; the web probes through the step-up before the viewer opens. Residual: an officer who steps up can still save the file, and the file names no one; the audit names who fetched it and when. Serving officers a stamped preview instead goes to E10 | V8, V16 |

## As built (T5)
- The rows are in `docs/security/asvs-checklist.md` (six, Phase 5 E02): V8 twice (S1, I1, I2, I5; E1, I4), V14 (T1, T2, I3, I6), V15 (D1), V2 (S1, D2) and V16 (R1).
- I4 is now tested for copies as well as books: `GeneratedFilesIT` checks that the generic files endpoints answer 404 for a `book.copy` file and refuse uploads to its purpose.
- T2 and the residual risk below are stated in the runbook `board-books.md` ("What the watermark does and does not do"), which also traces a code to its copy and audit (R1).

## Residual risk
- A determined person can strip a vector mark from a copy, or crop a photo of it. The audit trail and the copy code remain. This is said in ADR-0078, and will be said in E03's screens and the runbook.
- Notices are dark until E03 (`memo.book.copy-notices`). Until then a member learns of their book from the agenda notice only.

## PR #409 review
- **I7 (security M4):** above. `BookApiIT` checks the step-up and the audit; `book-panel.test.tsx` the probe.
- **L2:** an officer who opens someone's copy receives that member's marked bytes. A leak of them would name the member. The runbook's step to list every opener of a leaked copy (`book.copy.opened`) is mandatory. A "Viewed by" mark on an officer's view goes to E10.
- **L3 (with T2):** the marks are the content after the last top-level `Q`, in a font subset of their own, so a script can cut them from every page. T2's "no separate stream to delete" is true of streams, not of operators. Non-Latin names print "?" (the code stays). Interleaving and outlined glyphs go to E10. The font for non-Latin names waits for the owner.
- **D1:** each page's content stream is copied in chunks against a per-page 10 s deadline, and PDFBox's scratch sits in the run's spool (counted, swept). Stamping by reference, once per book, goes to E10.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the PR #409 review's changes.
- **Names in other scripts (C11, E10 T3):** the owner chose Q1 (a). The mark prints the person's name in Latin script when it has one, else their sign-in name (the email's local part), never "?". The copy code is unchanged. Test: `CopyStamperTest` (an Arabic and a Bengali name).
- **L3:** the mark is still a separable last text block. Interleaving and outlined glyphs come with drawing other scripts (Q1 (b)), when a client's directory holds such names. Known and accepted in the pen-test scope.
- **L2:** known and accepted; the runbook's step to list every opener of a leaked copy is mandatory.
- **Orphan copy versions (C13, E10 T3):** purged by `BookPurgeSweep` (objects only), as for books.
- **D1:** stamping once per book by reference is still not done; the per-page deadline bounds each copy.
- **I7:** an officer who steps up can still save the unwatermarked book. Known and accepted.
