---
status: proposed
date: 2026-12-20
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead reviews the plan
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

### Consequences
- Good:
  - The one rule decides every byte.
  - A late change rebuilds only the views it touches, and E02 can tell each member whether their book changed.
  - No new dependency, and the heap is bounded.
- Good: the same plan always gives the same file. Compiles are idempotent, and the content key doubles as a fixity reference.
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
- `BookLeakIT`: canaries in restricted, hidden-title, members-only and recused items' titles, papers and paper text never appear in another view's book (its text and its outline), status or audit.
- `BookCompileIT`: the state machine, reuse across revisions, retry, skip, crash recovery under the lease, and cancellation.
- `BookVolumeTest` (nightly): 500 pages in under 60 s, 1,500 pages in under 180 s, heap under 256 MiB, and page 1 within 8 range requests in PDF.js.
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
