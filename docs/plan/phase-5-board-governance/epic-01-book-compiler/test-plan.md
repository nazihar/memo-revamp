# E01 Book compiler — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13`. The stages are those of `TESTING_STRATEGY.md §9`. The lane runs the changed tests and the book e2e spec locally while building, and the full suite before the lane's pull request (overview §2, working rules).

## Scope and risks
The main risks:
- a book carries what its reader may not see (threat model I1, I2, I4);
- large books exhaust memory or time (D1, overview risk R1);
- a hostile paper keeps active content (T1).

The tests below target these first.

## Tests per slice
| Task | Unit / property | Integration / persistence | Security and leak | Performance | Web |
|---|---|---|---|---|---|
| T1 | Plan canonical form and key; contents pagination; property: pages = sum of parts | — | `BookSanitiserTest` over a hostile corpus (JavaScript, OpenAction, Launch, GoToR, forms, XFA, attachments, RichMedia, encrypted, truncated, a deep outline, 10⁵ annotations); golden pages at 100 dpi | `BookVolumeTest` 500 and 1,500 pages, heap < 256 MiB (nightly); PDF.js page 1 ≤ 8 requests and ≤ 1 MB | — |
| T2 | `BookPlanTest` (property): plan ⊆ view; recusal never widens; title only where `titleCondition`; no trace of invisible lines | `BookPlanningIT`; RLS meta-test; cross-tenant read, update and delete on `book`, `book_entry`, `book_meeting`; migration on empty and seeded databases | Plans checked against canaries from `RecusalLeakFixture` | `book-plan` < 300 ms at 60 readers, `EXPLAIN` recorded | — |
| T3 | Retry policy and backoff; spool limits | `BookCompileIT` (rendition waiting, crash and lease, two runs, skip, cancel, backfill); `GeneratedFilesIT`; arch tests (`GeneratedFiles` and `FileServing` callers; ids-only payloads) | Log scrub of the canaries; READY-row trigger refuses updates | `BookVolumeIT` with SeaweedFS: 500 pages READY < 60 s (P3), 1,500 < 180 s (V4), 4 views < 2× (nightly) | — |
| T4 | `BookAccess` (⊆ own view) | `BookApiIT`; contract drift | Matrix `p5-e01-book.yaml`; `PaperLeakIT` and `RecusalLeakIT` BOOK probes (PDF text, outline, metadata, status, audit) | `GET …/book` < 150 ms; content first byte < 100 ms | — |
| T5 | — | — | No panel for members (e2e) | — | Vitest per panel state; axe; e2e `e2e/smoke/book/e01-t5-book-panel.spec.ts`; RTL and pseudo-locale screenshots (nightly) |

## Authorisation matrix tests
From design §4.1, every cell. Columns:
- the secretary, a recused secretary, the chair, the vice-chair without a chair, `forums.manage`;
- a member, a guest, an item attendee, `forum.read`, an outsider, another tenant.

Rows: status, content of their own book, content of another view's book (inside and outside their view), "as", and compile. Recusal columns run in `RecusalLeakIT`.

## State-machine tests
`BookStateTest` covers every transition of design §1.3:
- **Allowed:** PENDING→WAITING, WAITING→PENDING, PENDING→COMPILING, COMPILING→READY, COMPILING→PENDING, COMPILING→FAILED, FAILED→PENDING, PENDING/WAITING/FAILED→SKIPPED, SKIPPED→PENDING.
- **Forbidden:** READY→any, COMPILING→SKIPPED, any transition but →SKIPPED on a cancelled meeting, and a second COMPILING by another run.

Each guarded update is also tested with a stale `version`.

## The recusal leak suite (ADR-0062)
- The BOOK surface joins `PaperSurfaceRegistry` and both suites (T4).
- Canaries go in an item's title, description and paper titles, and in a paper's text layer, for four items: a restricted item, a hidden-title item, a members-only item and an item the probe user is recused from.
- **Checked:** no other view's book contains them in:
  - the PDF text (`PDFTextStripper` over every page);
  - the outline titles;
  - the document information and XMP;
  - the `book.text` file;
  - the status response;
  - the audit details.
- The recused probe also checks that after a late declaration their previous book is never served.

## Seed data
- **The demo tenant (existing):** BRC and MCC with published revisions get books from the startup backfill (T3).
- **Test builders:**
  - `BookFixture`: a meeting with the four canary items, members, a guest and an item attendee, a recused member and a recused secretary;
  - `PaperVolume`: generates N papers of 10–40 pages with fonts, images and vector content, as in the research spike, and uploads them through the pipeline for `BookVolumeIT`.
- E10 adds the representative Board of Directors.

## Exit checklist (E01)
- All tasks' acceptance criteria green.
- Nightly volume results recorded.
- Matrix and leak suites cover BOOK.
- ASVS rows present.
- ADR-0075 accepted.
