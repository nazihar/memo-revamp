# E03 Secure book viewer — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13` and the stages in its §9. While building, the lane runs the changed tests and the book e2e specs locally; the full suite runs before its pull request (overview §2).

## Scope and risks
- **A member reaches a copy or text they may not see** (threat model S1, I1, I2). This is the leak suites' job.
- **Print and download outside the policy** (T1, E1).
- **Page 1 too slow, or the first route grows** (NFR P2, P5).
- **The book stays on screen after idle or sign-out** (I4).

## Tests per slice
| Task | Unit / property | Integration | Security and leak | Performance | Web |
|---|---|---|---|---|---|
| T1 | — | — | — | — | `tools/smoke.py` on every board and tweak |
| T2 | `BookPolicyTest` (defaults, ranges) | `ForumTypeBookPolicyIT` (review, pinning, cross-tenant); migration on empty and seeded databases; contract drift | Maker-checker kept (same-person refusal) | — | — |
| T3 | `BookAccess` owner rule | `MemberBookApiIT`; `CopyNoticesIT`; contract drift | Matrix `p5-e03-book-viewer.yaml`; members' endpoints in `PaperLeakIT` and `RecusalLeakIT` | `mine` p95 < 150 ms, ≤ 6 statements | — |
| T4 | `BookSearchTest` (NFKC, case, whitespace, snippets, 100 hits, time limit) | `BookSearchIT`, `CopyPrintsIT` (policy × current or earlier × caller; idempotent print; rate limits) | Search hits in the leak suites; log and audit scrub of a canary query; 404 after a late declaration | Search p95 < 500 ms at 1,500 pages (volume tag, nightly) | — |
| T5 | — | — | Nothing left in the DOM after the idle close or a 401 | Budget spec (first route ≤ 256,000 bytes) | Vitest; axe; `e2e/smoke/book/e03-t5-member-viewer.spec.ts`; visual and pseudo (nightly) |
| T6 | — | — | READ_ONLY: no button, print stylesheet, Ctrl+P | — | Vitest; axe; `e2e/smoke/book/e03-t6-search-print.spec.ts`; `e2e/smoke/forum-types/e03-t6-book-policy.spec.ts` |
| T7 | — | — | — | `perf/book/first-page.mjs` on a copy (≤ 8 ranges, ≤ 1 MB); `e2e/perf/book-first-page.spec.ts` page 1 < 2 s (nightly) | Manual keyboard and screen-reader pass |

## Authorisation matrix tests
One test per cell of design §3.1, plus these:
- the copy kinds (own current, own earlier and served, own earlier and no longer served, someone's) × the endpoints (mine, detail, content, search, print, download);
- the policy (READ_ONLY, PRINT, PRINT_AND_DOWNLOAD) × print and download;
- cross-tenant on every endpoint.

## State tests
- **Member's book state:** NONE → PREPARING → READY. READY → PREPARING after a declaration or a late change, then READY on the new copy. A FAILED copy reads PREPARING to its member.
- **Viewer (Vitest):** every arrow of design §1.3. Forbidden: Reading after IdleClosed without "Open it again"; anything after SignedOut.

## Recusal leak suite (ADR-0062)
- The members' endpoints join the BOOK and COPY surfaces. Canaries in restricted, hidden-title and recused items' titles and paper text must never appear in another member's `mine`, copy detail, items map, changes or search hits, nor in the print and download audit details.
- A late declaration while a copy is open: content, search and print all answer 404.

## Seed data
- The demo BRC meeting: published, with copies; one member with an earlier version and a "what changed" (T7 seeds it); a guest with a copy; a recused member.
- One committee type READ_ONLY and one PRINT_AND_DOWNLOAD (demo and e2e).
- The volume meeting (E01's 1,500-page generator) with a copy for the nightly P2 and search budgets.

## Stages
- **PR:** unit, integration, matrix, leak suites, contract, Vitest, axe, e2e smoke specs, the budget spec.
- **Nightly:** volume (search budget), P2 timing, visual and pseudo.
