---
status: accepted
date: 2026-12-20
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead reviews the plan; accepted at the close of E01 (T6), as built below
---

# 0075 — The board book: content-keyed books per view, compiled in the background, plain PDFs for fast web view

## Context and problem statement
Phase 5 E01 compiles the board book. Every published agenda revision (ADR-0060) carries pinned paper versions, and one rule (ADR-0061, narrowed by recusal in ADR-0062) decides what each person reads. Members must get one PDF with a cover, contents, dividers, page numbers and bookmarks. The PDF holds only what they may read; an item they may not see is replaced by a placeholder. Books run to 1,500 pages (NFR V4), and a 500-page book must compile in under 60 s (NFR P3). Late changes must not rebuild everything. The viewer must show page 1 before the rest arrives. Research: `phase-5-board-governance/epic-01-book-compiler/research.md`.

## Decision drivers
- Least privilege and the one rule: no book may carry a line, title or paper its reader does not see now, including after a declaration made after publication.
- The record stays reproducible: a book is immutable and says which pinned versions it holds.
- Large files: bounded heap, bounded time, hostile inputs.
- Fewer moving parts on-prem: no new native tool unless it measurably pays.
- E02's per-member copies and notices: a change should reach only the members it affects.

## Considered options
1. **One book per revision for everyone,** with restricted parts cut out per person at view time. This is simple, but it needs PDF redaction per view, which breaks E02's "made once" rule and risks leaks.
2. **One book per person per revision.** This is simple to reason about, but 15 members × versions × 1,500 pages is wasted work, since most members share a view.
3. **One book per distinct view, keyed by the SHA-256 of its plan, reused across revisions while the plan is unchanged** (chosen).

For fast web view: (a) linearise every book with qpdf, a new native dependency; (b) **write a plain PDF with object streams and rely on range loading in PDF.js** (chosen).

## Decision outcome
Chosen option 3 with (b).

- **Plan and view:**
  - A person's view of a revision is what `PaperAccess` gives them: their lines (FULL, TITLE, HIDDEN), their recused lines and the papers they may read.
  - The **plan** turns a view into an ordered list:
    - the cover (committee, meeting label, date, time and zone, place, classification);
    - the contents;
    - each visible section as a divider;
    - each FULL item's readable papers (title, pinned file version, pages);
    - a placeholder for each line seen only as TITLE or HIDDEN or recused.
  - Lines the person does not see leave nothing. Restricted papers are not listed, as on screen.
  - The plan holds no revision number and no person. Its canonical JSON's SHA-256 is the **content key**.
- **Books:**
  - One `book` row per meeting and content key, unique.
  - It is compiled once, then READY and immutable: its file, SHA-256, pages, an entry map (which pages hold which item and paper) and a per-page text file for E03's search.
  - Members whose views give the same plan share one book. A revision that does not change someone's plan keeps their book, and the book's cover names the revision it was first built for.
- **Which book a person gets** is always decided from their view **now**: their current view gives the content key, and that key gives the book.
  - A declaration, a restriction or a membership change after publication changes the key at once. The old book is never served to them again.
  - While the new book compiles, they have none ("being prepared"), which fails closed.
- **The placeholder** says only "{n}. {title or 'Restricted item'} — This item is not in your book." The same words serve restriction, clearance and recusal.
- **Compiling:**
  - Plans are made after commit on `AgendaPublished`, `DeclarationChanged`, `MeetingChanged` and `ForumChanged` (debounced), and on demand.
  - Missing books are inserted PENDING. A tenant db-scheduler task `book-compile` runs per meeting, holding a lease row so that one run per meeting is active.
  - A run fetches each needed paper's PDF once into a spool on local disk, sanitises it once, and compiles every pending book of the meeting:
    - PDFBox 3.0.8 with `createTempFileOnlyStreamCache`;
    - generated pages through `ReportPages` (ADR-0052);
    - page numbers stamped, an outline (section, item, paper, and the paper's own bookmarks up to two levels), page labels;
    - saved with object streams.
  - Progress is written every 100 pages for the secretary.
  - Books no one wants any more are skipped. A failed book can be compiled again by a secretary.
- **Hostile-file limits:**
  - at most 3,000 pages per book (a tenant setting, 500–5,000);
  - a 2 GiB spool;
  - a 30 s time limit per paper and 15 minutes per book;
  - at most two compiles per node at once.
  - An encrypted, broken or unavailable paper becomes a "could not be included" page, counted on the book.
  - Active content is removed: JavaScript, open and additional actions, launch and remote actions, forms, embedded files and media.
- **Storage:**
  - Books are system-generated **derived content**, like renditions. They are stored as purpose `book.file` (and `book.text`) through a new `GeneratedFiles` entry point: encrypted per tenant, random keys, hashed, audited, **without the malware scan**. Their inputs were scanned at upload, and clamd's 110 MB limit would refuse a large book as `Heuristics.Limits.Exceeded`.
  - The purposes are never readable through the generic files endpoints.
- **Serving:** only through the book module. It checks the person's view, then calls `FileServing` (ADR-0061's trusted entry point) with ranges and one audit per open.
- **Fast web view:** no linearisation. Measured in PDF.js 6.4.299, PDFBox's object-stream output shows page 1 after 3–6 range requests (0.2–0.5 MB) for 400–3,850 pages. qpdf's linearised files needed 10–83 requests (0.6–5.3 MB).
- **In E01 only officers read books** (status, progress and preview). E02 adds members' copies, and E03 the viewer.

### As built (E01, 2026-12-20)
The decision stands. What the build settled or changed (details in E01's `design.md`, "As built" notes):
- **Planning:** the `book-plan` task plans at once on `AgendaPublished`, and in 30-second windows for the debounced events, so a change made while a plan runs falls into the next window. A plan is refused, and the books left as they were, with `TOO_MANY_VIEWS` (over 60 views) or `PLAN_TOO_LARGE` (a canonical plan over 512 KiB). The refusal is audited once and shown to the secretary.
- **Forms are flattened, not dropped** (the lead's decision in T2): a filled-in form keeps its values as page content, then its fields, widgets, scripts and XFA go. A form over 2,000 fields, or one that cannot be flattened, makes the paper "could not be included" (`FORM`). So does a paper whose page count is not the plan's (`PAGES_DIFFER`, which catches truncated files PDFBox repairs).
- **A run** compiles two books of a meeting at once, inside the node's limit of two books, held from the first fetch to the store. Each paper is fetched, sanitised and its text extracted once per run, and every book of the run reuses that text at its own page offset. Four 1,500-page views took 1.13× the first book (2.6× before these two changes).
- **Retries:** a transient failure returns the book to PENDING with a backoff of 1, 2, 4, 8 and 16 minutes; the sixth failure is FAILED `GAVE_UP`. A permanent one (`TOO_MANY_PAGES`, `TIME_LIMIT`, `SPOOL_FULL`) fails it at once. The time limits are checked between pages, since PDFBox cannot be interrupted inside one.
- **Same plan, same content, not the same bytes:** a re-assembled book differs in its PDF id and dates, so the storage idempotency key is per attempt (`book:{id}:a{n}`). The content key names what a book holds; the SHA-256 on the book row is the fixity reference of the stored file. A crash between storing and READY leaves an orphan file version that is never served.
- **Storage:** `GeneratedFiles` records the scan engine as `none: generated`. The generic files endpoints answer 404 for a generated file and 400 for an upload to its purpose.
- **Officers' API:** the status adds a PLANNING state (a wanted key with no book yet), progress per book, `mayCompile`, `mayPreview` and the plan's refusal. "See someone's book" opens `…/content?as={userId}`, which serves the book only if its key is that person's key now. `book.opened` is audited once per session and file version.
- **Measured in the codebase** (local, on a dev machine shared with two other builds; the nightly `book-volume` job repeats it): page 1 in PDF.js 6.4.299 after 4 range requests (230 KB) at 511 pages and 5 (351 KB) at 1,531 pages; live heap at most 83 MiB under `-Xmx384m`; with SeaweedFS, the first 500-page book READY 10.6 s after publication and the first 1,500-page book 19.9 s.
- **Deployment:** the backend's `java.io.tmpdir` is a 4 GiB volume in Helm and Compose (the spool and PDFBox's scratch files). The runbook `board-books.md` says to keep it on an encrypted disk.

### Consequences
- Good:
  - The one rule decides every byte.
  - A late change rebuilds only the views it touches, and E02 can tell each member whether their book changed.
  - No new dependency, and the heap is bounded.
- Good: the same plan always gives a book with the same content, so compiles are idempotent. The stored file's SHA-256 is its fixity reference (as built: the bytes of a re-assembled book differ).
- Bad:
  - A declaration made just before the meeting leaves the declarant without a book until theirs compiles (about a minute). This is deliberate.
  - Books are not PDF/A. They are reading copies; the minutes stay the record (ADR-0066).
  - Generated files skip the malware scan, which is a narrow exception to ADR-0029. It is limited to system-only purposes, and an architecture test pins its callers.
- Follow-ups:
  - E02: book versions, per-member watermarked copies per book, notices from changed keys, retention.
  - E03: the member's viewer, search over `book.text`, "what changed" from the entry maps.
  - E04: annotations anchored to a book's file version and its entry map.

### Confirmation
- `BookPlanTest` (property): a plan never contains an item, title or paper the rule withholds from its view, and adding a declaration never widens a plan.
- The BOOK surface of `PaperLeakIT` and `RecusalLeakIT` (as built, in place of a separate `BookLeakIT`): canaries in restricted, hidden-title, members-only and recused items' titles, papers and paper text never appear in another view's book (its text, outline, metadata and text file), the status or the audit.
- `BookPlanningIT` (planning, reuse across revisions, skip, cancellation, cross-tenant) and `BookCompileIT` (the state machine with stale versions, retry and backoff, crash recovery under the lease, two runs at once, the page cap, the log scrub).
- `BookApiIT`: the status, opening "as" with ranges and its audit, the recused secretary, every cell of the matrix, compile again, and late declarations.
- Nightly: `BookVolumeTest` (heap under 256 MiB in a forked JVM, assembly within budget), `BookVolumeIT` (500 pages READY in under 60 s and 1,500 in under 180 s with SeaweedFS) and `perf/book/first-page.mjs` (page 1 within 8 range requests and 1 MB in PDF.js).
- The matrix `p5-e01-book.yaml`; `PaperAccessArchTest` with `book` allowed on `FileServing`; an arch test pinning `GeneratedFiles` to `book`.

## Pros and cons of the options
- **Option 1:** + one compile; − per-view redaction at read time, no reuse in E02, leak risk.
- **Option 2:** + simplest reasoning; − N× the work and storage for identical books.
- **Option 3:** + work per distinct view only, reuse across revisions, a natural key for E02; − a plan format to keep canonical and stable.
- **(a) qpdf:** + a standard "fast web view" flag; − slower in PDF.js in our measurement, a native binary in the image, its own CVEs, and 1–11 s per book.
- **(b) plain with object streams:** + fastest measured, nothing new; − relies on the viewer's range loading (already ours).

## More information
- PDFBox linearisation: https://issues.apache.org/jira/browse/PDFBOX-19 (accessed 2026-12-20).
- PDF.js loading: https://raw.githubusercontent.com/mozilla/pdf.js/master/src/core/xref.js (accessed 2026-12-20).
- MuPDF on linearisation: https://artifex.com/blog/mupdf-removes-linearisation (accessed 2026-12-20).
- Related: ADR-0029 (amended), ADR-0045, ADR-0052, ADR-0060, ADR-0061 (amended), ADR-0062 (amended), ADR-0066.

## Amendment (2026-12-20): copies and older versions (ADR-0078, accepted with it at the close of E02)
- Invariant 3 ("a person is served a book only if its key equals the key of their view now") becomes: a person is served their **current copy**, the copy of the book their key gives now. An **older copy** is served to them only while its book lies within their view now (as built: `BookAccess.servesCopy`, which also requires the book within the caller's own view). After a late declaration, an older copy holding that item is never served.
- `BookReady` and every plan issue watermarked copies (ADR-0078). Members whose key did not move get no copy and no notice.
- Books and copies are kept under the forum's retention (Phase 7 acts on it). The orphan versions of a crash are still not purged.
