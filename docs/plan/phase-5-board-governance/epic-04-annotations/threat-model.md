# E04 Annotations — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over the new flows. ASVS 5.0 chapter IDs as in E01–E03.

## Data flows
1. The author sends a batch of operations (create, update, share, delete) for their annotations.
2. The viewer reads a copy's annotations: own, shared with the caller, and on earlier versions.
3. The author shares with named readers or the secretary, and withdraws; recipients are notified.
4. The author exports their current copy with their notes, or prints with notes.
5. The author's feed of operations (for 6b).

## Threats
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | A user sends operations on someone else's annotation, or reads another person's list by naming their copy | 1, 2, 5 | Author = caller on every operation (else 404); the list is only for the caller's own served copy; the feed is the caller's own; no endpoint takes a user id | V8 |
| T1 | A forged or replayed operation changes a note, or reorders history | 1 | `opId` idempotent with a body hash (a different body under the same id is `OP_CONFLICT`); the operations are INSERT-only with a guard; the fold is deterministic; type and anchor are immutable | V8, V2 |
| T2 | A client claims a page or anchor outside its copy (to attach a note to a paper it cannot read) | 1 | The server resolves the anchor from the served copy's `book_entry`; the page must lie in it; the client never sends an anchor | V8, V2 |
| R1 | An author denies having shared a note with someone | 3 | `book.annotation.shared` in the hash-chained audit with the recipient ids added and removed | V16 |
| I1 | **A shared note reaches a recipient who may not see the item** (restricted, recused or not in the audience), or reaches them from an author who has since declared an interest | 2, 3 | Invariant 3: placed in the recipient's current copy (their view); author a reader and not recused; checked at every read; no BOOK_PAGE sharing; canaries in `RecusalLeakIT`/`PaperLeakIT` | V8 |
| I2 | **An administrator, officer or operator reads members' notes** (admin screens, "as" preview, break-glass, search, exports, audit) | all | No endpoint for anyone but the author and recipients; previews exclude annotations; an arch test keeps `search` away from the tables; audit, logs, notices and job payloads carry ids and counts only; a log scrub test with a canary note | V8, V14, V16 |
| I3 | A recused author still sees their own marks (with quotes) on a paper they may no longer read | 2, 5 | Invariant 2: hidden entirely, in the list and the feed, until access returns | V8 |
| I4 | The share notice or email leaks note content or the item | 3 | The notice names the author, committee and date only; the link carries ids; `AGENTS.md §3.4` | V14 |
| I5 | Deleted note text stays readable to the author's other devices or to support | 1, 5 | The feed and lists leave deleted bodies out; Q2 clears the operations' payloads on delete; no support path | V14 |
| I6 | The annotated export goes beyond the book policy | 4 | Only the owner's current copy, only under `PRINT_AND_DOWNLOAD`, audited with the copy code; printing with notes is recorded (`withNotes`) | V8, V16 |
| D1 | Huge ink or many operations load the server or the database | 1 | 100 operations a batch, 64 KiB body, 4,000 points a stroke, 5,000 annotations per author and meeting, 1,000 operations per annotation; rate limit 120 batches a minute | V15 |
| D2 | Export of a 1,500-page copy ties up memory or threads | 4 | File-backed PDFBox, incremental save, a time limit, rate limit 10 an hour, and at most two exports per node at a time (Q1) | V15 |
| E1 | A member shares with a non-reader to push content to someone outside the meeting | 3 | Named members must be readers (`NOT_A_READER`); recipients are filtered again at read time | V8 |
| E2 | Note text renders as markup in the viewer (XSS) | 2 | Text is plain, rendered by React as text; no Markdown or HTML; the strict CSP | V1, V3 |

**As built (T4).**
- **I6:** the start, the job and the download each check E03's download rule again (the owner's current copy under PRINT_AND_DOWNLOAD); a change of policy or a new revision before the job runs fails it (`DOWNLOAD_NOT_ALLOWED`, `NOT_CURRENT`). `book.annotations.exported` carries ids, the code and counts.
- **D2:** a background job (Q1): at most two at once on a node, 2 minutes each, 10 starts an hour per person, one live per copy and owner. 1,000 marks on a 1,500-page copy take about 2 s and 25 MiB of live heap.
- **The prepared file (new with Q1):** it is a second copy at rest for at most an hour. It is the generated purpose `book.annotated` (`mayRead` false: the generic files endpoints answer 404 and refuse uploads to it), reachable only through the owner's own endpoint, served once (the row is claimed in the download's transaction) and purged right after; otherwise its purge job deletes it an hour after it is ready. Its state answer names no note and no error. Residual: a download that starts in the last moments of the hour can race the purge job; it then answers 409 or ends early, and the member prepares it again. The leak suites probe all three endpoints on someone else's copy (ANNOTATION surface).

## PR #409 review
- **Sharing and declarations (security M1):**
  - A SHARE names any reader of the meeting.
  - Before, a recipient who did not see the item was refused, and the refusal told the author who was recused or restricted.
  - Such a recipient is still never shown the mark, nor told of it.
- **Recipients (security M3):**
  - A member's list holds the committee's members and alternates, and the secretary option.
  - Guests and item attendees are listed to officers only.
- **Made and shared in one batch (code review B-S6, security M2):** the recipient rows, `book.annotation.shared` and the notices now follow, as for a later SHARE.
- **D1 (security M6):**
  - The stored operation payloads are capped at 5 MB per member and meeting, across their copies. Past the cap, a batch is refused 422 `QUOTA`.
  - DELETEs, which clear payloads, are always taken.
- **The feed (code review B-S7):** a change of any reader's view raises the meeting's view epoch, and the feed tells the client to read again from the start (`resync`). A client can no longer skip, for good, the operations of a note hidden for a while.
- **L8:**
  - A prepared copy with notes can outlive its hour in two cases: a crash between storing it and marking it READY, or a lost purge job.
  - Reads treat it as deleted.
  - A periodic purge of rows that are not live goes to E10.
- **N2 (share notices):** sharing, unsharing and sharing again sends a notice each time, bounded by the rate limit (120 batches a minute). One notice an hour per author, recipient and meeting goes to E10.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the PR #409 review's changes.
- **L8, E10 T3:** a prepared copy with notes that outlived its hour (a crash before READY, or a lost purge job) is now purged by `BookPurgeSweep`: its object is deleted, its row and hash stay, and a live copy is untouched. The sweep runs per tenant with the tenant's context and fails closed without it. Test: `BookPurgeSweepIT` (with a cross-tenant case).
- **N2 (share notices):** still bounded by the rate limit only. One notice an hour per author, recipient and meeting stays recorded with this epic.
- The ASVS rows are unchanged; the purge sweep has a row of its own (V14).
