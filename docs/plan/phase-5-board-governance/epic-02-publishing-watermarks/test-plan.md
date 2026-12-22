# E02 Book publishing and watermarked copies — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13`, with the stages of its §9. The lane runs the changed tests and the book e2e specs locally while building, and the full suite before its pull request (overview §2).

## Scope and risks
The main risks:
- a copy carries the wrong name or content (threat model S1);
- a summary or older copy shows what its reader may no longer see (I1, I2);
- storage and time at volume (D1, overview R2).

## Tests per slice
| Task | Unit / property | Integration / persistence | Security and leak | Performance | Web |
|---|---|---|---|---|---|
| T1 | `CopyStamperTest`: golden pages; property (pages, boxes, text = book + marks); the special test (every page, every member: right name, revision, date, code); `BookDiffTest` (property: texts ⊆ `to` plan, self-diff empty) | — | Marks in one stream (no annotation, layer or extra stream); no name in metadata | `CopyVolumeTest`: 1,500 pages < 15 s, heap < 128 MiB (nightly) | — |
| T2 | Retry and backoff (shared with E01) | `BookCopyIT` (issue, skip, changes, lease, two runs, cancel, backfill); RLS meta-test; cross-tenant on `book_copy` and `book_change`; migration on empty and seeded databases | Log scrub (canary name and title); READY trigger; still-wanted check | `BookVolumeIT`: 15 copies of 1,500 pages READY < 120 s (nightly, SeaweedFS) | — |
| T3 | `BookAccess` older-copy rule | `BookCopyApiIT`; `CopyNoticesIT`; contract drift | Matrix `p5-e02-book-copies.yaml`; COPY probes in `PaperLeakIT` and `RecusalLeakIT`; notice body and subject scrub | Status and changes < 150 ms; copy first byte < 100 ms | — |
| T4 | — | — | No panel for members (e2e) | — | Vitest per state; axe; e2e `e2e/smoke/book/e02-t4-book-copies.spec.ts`; visual and pseudo (nightly) |

## Authorisation matrix tests
From design §4.1, every cell.
- **Rows:** status with copies, changes, "as" with versions, own copy, someone's copy, and compile resetting copies.
- **Columns:**
  - secretary, recused secretary, chair, `forums.manage`;
  - member, guest, item attendee, `forum.read`, outsider, another tenant.
- The vice-chair-without-a-chair column stays carried, as in E01 (T4 log).

## State-machine tests
Copy states, design §1.3:
- **Allowed:** PENDING→MAKING, MAKING→READY, MAKING→PENDING, MAKING→FAILED, FAILED→PENDING, PENDING→SKIPPED, FAILED→SKIPPED, SKIPPED→PENDING.
- **Forbidden:** READY→any (except `notified_at` set once), MAKING→SKIPPED, PENDING→READY, and a second MAKING by another run.
- Each guarded update is also tested with a stale `version`.

## The recusal leak suite (ADR-0062)
- **The COPY surface joins `PaperSurfaceRegistry`** (T3): the copy content endpoint, `copies` in the status, "as" versions, changes.
- **Canaries:** E01's planted items (restricted, hidden-title, members-only, recused) also change between revision 1 and 2.
- **Checked:**
  - no other view's copy text, change summary, versions list or `book.copy.*` audit detail carries them;
  - a summary never names a line that left a reader's book.
- **The recused probe:** a member with a READY copy declares an interest, then:
  - their older copy is not listed and is 404 "as" them;
  - their unmade copy is SKIPPED;
  - the new copy holds the placeholder.

## Seed data
- **The demo tenant:** BRC and MCC meetings with published revisions get copies through the start-up backfill (T2). A second revision with a late paper on BRC gives a "what changed" to show (seeder, T2, only filling gaps).
- **Builders:** `BookFixture` gains `copies(meeting)` (issue and run by hand) and a revision-2 helper; `PaperVolume` makes the 1,500-page book; 15 generated readers for `BookVolumeIT`.

## Exit checklist (E02)
- Every acceptance criterion green.
- The special watermark test green.
- Nightly copy volume numbers recorded.
- The matrix and leak suites cover COPY.
- ASVS rows present.
- ADR-0078 accepted.
