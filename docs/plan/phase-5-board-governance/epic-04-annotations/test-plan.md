# E04 Annotations — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13` and its stages (§9). While building, the lane runs the changed tests and the book e2e specs locally. The full suite runs before its pull request (overview §2).

## Scope and risks
- **A note reaches someone who may not see the item, or anyone but the author and recipients** (threat model I1, I2, I3). This is the leak suites' job.
- **The merge is not deterministic**, so 6b's devices diverge (T1).
- **Marks drift on rotated pages or after export** (frame errors).
- **The list or the operations are slow with many marks**, or export ties up the node.

## Tests per slice
| Task | Unit / property | Integration | Security and leak | Performance | Web |
|---|---|---|---|---|---|
| T1 | — | — | — | — | `tools/smoke.py` on every tweak |
| T2 | `AnnotationFoldTest` (Kotest property: any permutation gives one state; DELETE final; last writer per field); `AnnotationBodyTest` (shapes, limits) | `AnnotationApiIT` (create, update, delete, placement across versions, earlier, feed keyset and gapless under concurrency, idempotency); `AnnotationGuardIT` (triggers, grants); migration on empty and seeded databases; contract drift | Matrix `p5-e04-annotations.yaml` (list, ops, feed); cross-tenant on every endpoint; a late declaration hides own marks | List p95 < 150 ms (2,000 own); batch of 100 p95 < 300 ms; feed of 500 < 200 ms | — |
| T3 | — | `AnnotationShareIT` (named, secretary in and out of office, withdraw, notices once) | `RecusalLeakIT` and `PaperLeakIT` over ANNOTATION; `PaperAccessArchTest` (no `search` dependency); log scrub with a canary note | List p95 < 150 ms with 500 shared | — |
| T4 | `AnnotationFrameTest` (table and inverse per rotation; PDF.js goldens) | `AnnotationExportIT` (positions ±0.5 pt, original bytes as prefix, policy × copy kind, audit, rate limit); `CopyPrintsIT` gains `withNotes` | Export only of one's own current copy | 1,500 pages and 1,000 marks: first byte < 3 s, heap < 128 MiB (nightly) | — |
| T5 | — | — | Nothing written to Web Storage | Budget spec (first route ≤ 256,000 bytes) | Vitest; axe; `e2e/smoke/book/e04-t5-annotate.spec.ts`; visual (nightly) |
| T6 | — | — | Withdrawn notes vanish from the recipient | — | Vitest; axe; `e2e/smoke/book/e04-t6-share.spec.ts`; visual |
| T7 | — | — | — | — | Manual keyboard and screen-reader pass |

## Authorisation matrix tests
One test per cell of design §3.1, plus:
- the caller kinds (author, named recipient, secretary in office, former secretary, recused recipient, recused author, chair, `forums.manage`, tenant administrator, outsider, another tenant) × the endpoints (list, ops, feed, recipients, export);
- the anchor kinds (PAPER placed, PAPER on an earlier version, BOOK_PAGE) × sharing.

## State tests
- **Allowed** (design §1.3):
  - Private → Shared → Private (withdraw);
  - Private or Shared → Deleted;
  - UPDATE in both states.
- **Forbidden**, each with its code or its ignored effect:
  - any operation after Deleted (ignored by the fold);
  - SHARE on BOOK_PAGE (`NOT_SHAREABLE`);
  - CREATE on an unserved copy (`COPY_NOT_SERVED`) or outside its pages (`PAGE_RANGE`);
  - a changed type or anchor (`BODY`);
  - an operation clocked before CREATE (`CLOCK`);
  - another author's annotation (`UNKNOWN_ANNOTATION`).

## Recusal leak suite (ADR-0062)
- **ANNOTATION surface.**
  - Canary texts and quotes go in notes on a restricted item, a recused item and a hidden-title item. They must never appear for any other user:
    - in the list (own, shared, earlier);
    - in the feed;
    - in an operation's answer;
    - in the recipients list;
    - in the notice or email;
    - in an export;
    - in an audit detail;
    - in the logs.
- A declaration by the recipient, and one by the author, each end visibility at the next read.

## Seed data
- **Demo BRC meeting:** a late change that replaces one paper and keeps others (from E03 T7). A member with marks on kept and replaced papers. One note shared with the secretary, one with a named member, and one recused member.
- **Volume:** the 1,500-page copy with 2,000 annotations and 500 shared ones, generated in the test.

## Stages
- **PR:** unit, property, integration, matrix, leak suites, arch test, contract, Vitest, axe, the e2e smoke specs, the budget spec.
- **Nightly:** the export volume test and the visual baselines.
