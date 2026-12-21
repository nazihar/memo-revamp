# E01 Book compiler — tasks

These tasks are built one after another on the **book** lane (`phase5/book`, worktree `E:/memo-p5-book`). There is no PR per task (overview §2, working rules). Each task commits and pushes the branch, then leaves `log/TNN.md` for the next. The API and backend come first. The screens (T5) change no contract. The screens are the secretary's and are delegated: no owner board.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | The assembler and the volume check (no database) | L | — |
| T2 | Schema, `BookSources` and planning | L | T1 |
| T3 | The compile job and generated files | L | T2 |
| T4 | The officers' API and the leak suites | M | T3 |
| T5 | The Board book panel and the viewer | M | T4 |
| T6 | Close E01 | S | T5 |

---

## T1 — The assembler and the volume check (L)
**Goal:** turn a plan and local PDF files into a book, as fast and as bounded as the spike (research §2), inside the codebase.

**Files:**
- `book/compile/`:
  - `BookPlan` (model, canonical JSON, content key, `v` 1);
  - `BookAssembler`;
  - `PaperSanitiser`;
  - `PageStamper`;
  - `BookOutline`;
  - `BookText` (per page JSON lines).
- `memo/ReportPages`: `ReportDocument.numbered` (default true) so the book's generated pages carry no "n / N" of their own.
- `book/package-info.java` stays the module root.

**Acceptance:**
- **Given** a plan of cover, contents, 3 sections, 12 items (2 placeholders, 1 unavailable paper) and 20 papers, **when** it is assembled:
  - the PDF has the parts in plan order;
  - every page shows "{label} · Page n of N";
  - the contents' page numbers match the parts' first pages;
  - the outline is Cover, Contents, sections, items and papers, with a paper's own bookmarks nested two deep;
  - page labels are set;
  - the file is saved with object streams;
  - the entries list each part's first page and count.
- **Given** a paper with JavaScript, an OpenAction, a Launch link, a form, an embedded file and a URI link, **when** it is sanitised, **then** only the URI link and its page content remain.
- **Given** an encrypted or truncated paper, **then** an "Unavailable" page stands in for it, and it is counted.
- **Given** the same plan twice, **then** the content key is equal. **Given** a changed title, **then** the key differs.
- **Volume:** given generated papers of 500 and 1,500 pages:
  - assembly with text takes under 15 s and 45 s on CI;
  - heap stays under 256 MiB in a forked JVM with `-Xmx384m`;
  - PDF.js 6.4.299 reaches page 1 within 8 range requests and 1 MB (a Node script in `perf/book/`).

**Tests:**
- unit: plan canonical form, key stability, contents pagination;
- property: random plans produce PDFs whose page count is the sum of the parts;
- documents: hostile corpus (`BookSanitiserTest`), golden render-and-compare of cover, contents, divider and placeholder at 100 dpi;
- `BookVolumeTest` (`@Tag("volume")`, nightly).

---

## T2 — Schema, `BookSources` and planning (L)
**Goal:** know, at every moment, which books a meeting needs, and record them PENDING.

**Files:**
- `book/V1__books.sql` (design §4.3);
- `book/store`;
- `meeting/BookSources.kt` (published) and `PaperAccess.papersOf`;
- `book/plan/` (`Planner`, `PlanBuilder`);
- the listeners on `AgendaPublished`, `DeclarationChanged`, `MeetingChanged` and `ForumChanged`;
- the `book-plan` task (debounced 30 s).

**Acceptance:**
- **Given** BRC 3/2026 revision 1 with 6 members, the secretary and chair, item 5 restricted to two members, and `director@` recused from item 7, **when** it is published, **then** within one plan:
  - 3 PENDING books exist (everyone; the two named members; `director@`);
  - `director@`'s plan has a placeholder for item 7 and none of its papers;
  - item 5's plan entries exist only in the named members' book;
  - `book.planned` is audited.
- **When** revision 2 changes only item 5's paper, **then** only the named members' book gets a new key. The other books stay, with `built_for_revision` 1.
- **When** `director@` withdraws the declaration, **then** their key equals everyone's, and their own book is SKIPPED if not READY.
- **When** the meeting is cancelled, **then** every PENDING and WAITING book is SKIPPED.
- **Given** 61 distinct views, **then** the plan is refused with `TOO_MANY_VIEWS`, audited.
- `book-plan` takes under 300 ms for 60 readers, and the `EXPLAIN` is recorded in the log.

**Tests:**
- property `BookPlanTest`:
  - the plan is never wider than the view;
  - recusal never widens it;
  - the plan with `NoExclusions` contains the plan with declarations;
- `BookPlanningIT` (the cases above);
- RLS meta-test and cross-tenant test for the three tables;
- migration on an empty and a seeded database.

---

## T3 — The compile job and generated files (L)
**Goal:** PENDING books become READY files within the budgets, safely, with progress.

**Files:**
- `files/GeneratedFiles` and the `generated` purpose flag, with the purposes `book.file` and `book.text`;
- `book/job/` (`BookCompileTask`, lease, spool, `RenditionFetcher`, progress writer, retry policy);
- `BookReady` event;
- the startup backfill (plan once for open meetings with a revision and no book, so seeded and existing meetings get books).

**Acceptance:**
- **Given** the three PENDING books of T2, **when** the job runs:
  - all three are READY, with SHA-256, pages, entries and text;
  - each paper version was fetched once (a counter in the test);
  - `book.compiled` is audited per book;
  - `BookReady` is published per book.
- **Given** a paper whose PDF rendition is PENDING, **then** its book is WAITING, and it is READY after the rendition is DONE. After 2 h the paper is an "Unavailable" page.
- **Given** a run killed mid-compile, **when** the lease expires, **then** another run sets the book back to PENDING (attempts 1) and finishes it.
- **Given** two runs for one meeting at once, **then** one takes the lease and the other reschedules. No book is compiled twice.
- **Given** a plan over 3,000 pages, **then** the book is FAILED with `TOO_MANY_PAGES`, audited, and other books still compile.
- **Given** a storage outage, **then** the book returns to PENDING with backoff, and is FAILED with `GAVE_UP` after 5 attempts.
- **Progress:** `pages_done` rises in steps of 100 or fewer during a 500-page compile.
- **Files:** `GeneratedFiles` refuses a purpose not flagged `generated` and a non-System actor. The generic files endpoints answer 404 for a `book.file`.
- **Budgets with SeaweedFS:** the first 500-page book is READY within 60 s of `AgendaPublished` (`BookVolumeIT`, nightly; 1,500 pages within 180 s).

**Tests:**
- state machine `BookStateTest`: every allowed and forbidden transition of design §1.3;
- `BookCompileIT`, `GeneratedFilesIT`;
- arch tests: only `book` calls `GeneratedFiles`; the payloads carry ids only;
- concurrency: two runs and the lease;
- log scrub: canaries absent from captured logs.

---

## T4 — The officers' API and the leak suites (M)
**Goal:** officers see the status and progress, preview books within their view, and ask for a compile again. Every check is server-side.

**Files:**
- `book/api/BookController` (design §4);
- `BookAccess` (officer, the ⊆-own-view rule, recused officer);
- rate limit `BOOK_COMPILE_PER_USER`;
- idempotency keys;
- `PaperAccessArchTest` allows `book` on `FileServing`;
- `contracts/openapi.json` and `web/src/api/generated/*` regenerated;
- matrix `backend/src/test/resources/authz/p5-e01-book.yaml`;
- `PaperSurfaceRegistry`: the BOOK surface and the `book` module in `modules`.

**Acceptance:**
- **Given** the secretary, **when** they read `GET …/book` during a compile, **then** they get COMPILING with `pagesDone` < `pagesTotal`, 3 books, and readers per book.
- **When** they open `director@`'s book, **then** it streams with ranges, and `book.opened` is audited once with as-user `director@`.
- **Given** a secretary recused from item 7:
  - `readerIds` is absent;
  - `GET …/book/as/{director2}` answers 403 `RECUSED`;
  - opening the everyone-book (which holds item 7's papers) answers 404.
- **Given** a member, guest, `forum.read` holder or another tenant, **then** every endpoint answers 404.
- **When** the secretary posts compile with a FAILED book, **then** 202 and the book is PENDING. With nothing failed, 409 `NOTHING_TO_COMPILE`. The 11th call in an hour answers 429.
- **Given** `director@` declares an interest after the book is READY, **when** the secretary asks for their book, **then** it is a different key (PENDING), not the old one.

**Tests:**
- matrix (every cell of design §4.1);
- `BookApiIT`;
- `PaperLeakIT` and `RecusalLeakIT` probes for BOOK: canaries in a restricted, a hidden-title, a members-only and a recused item's titles, paper titles and paper text never appear in another view's PDF text, outline, metadata, the status or the audit details;
- contract drift.

---

## T5 — The Board book panel and the viewer (M)
**Goal:** the secretary and chair see the book's state, its progress and its failures on the meeting page, and open any book they may (design §6).

**Files:**
- `web/src/features/meetings/page/BookPanel.tsx`, messages, hooks over the generated queries (polling 2 s while compiling, 15 s while waiting, none otherwise);
- `DocViewer`'s "book" use (`web/src/components/doc-viewer/`);
- "See someone's book" (the existing person picker over the audience);
- `agenda/PublishDialog.tsx` gets its line;
- `ar.json` by hand, then `pnpm --filter web i18n`.

**Acceptance:**
- **Given** a published meeting whose book is compiling, **when** the secretary opens the Agenda tab, **then**:
  - the panel shows "Compiling… n of N pages" with a progress bar that screen readers announce;
  - it turns to "Board book · revision 1 · N pages" without a reload.
- **When** they choose Open the book, **then** the viewer opens at page 1 with the outline, and Back returns to the meeting.
- **Given** a failed book, **then** the reason shows in words, with Compile again for secretaries and not for the chair.
- **Given** a member, **then** no panel shows.
- **Given** a recused secretary, **then** there is no "See someone's book".

**Tests:**
- Vitest and Testing Library for every state of the panel;
- axe;
- e2e `web/e2e/smoke/book/e01-t5-book-panel.spec.ts` (publish, compile, open, a member sees no panel);
- the pseudo-locale and RTL screenshots in the nightly.

---

## T6 — Close E01 (S)
- ADR-0075 accepted, with its three amendments (ADR-0029, ADR-0061, ADR-0062) marked accepted.
- ASVS rows for E01 (threat model: V5, V8, V12, V14, V15, V16).
- Runbook `docs/runbooks/board-books.md`: the states, the limits and tenant setting, "Compile again", the spool volume and encryption, what the audit holds, and what to do on `TOO_MANY_VIEWS` or `TIME_LIMIT`.
- Helm and Compose: a 4 GiB volume at the backend's `java.io.tmpdir`.
- `docs/dependencies.md` unchanged (no new dependency); the PDFBox row's purpose gains "board books".
- The design kept true.
- The nightly volume results (500 and 1,500 pages, heap, PDF.js page 1) recorded in `log/T06.md`.
- Demo notes for E10's `demo.md`: what to show and with which accounts.
- The lane's changed tests and the book e2e spec run green locally.
