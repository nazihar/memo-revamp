# E01 plan — notes

Written 2026-12-20 by the book lane's planner on `phase5/book`. The plan gate is delegated: the lead decides the questions below, and the builders start at T1.

## What was decided (ADR-0075, proposed)
- **One book per distinct view.**
  - A view is what `PaperAccess` gives a person. It becomes a plan, and the plan's SHA-256 is the book's content key.
  - Members with the same view share a book. A revision that does not change someone's plan keeps their book.
  - That is how "incremental recompilation" is met: only the changed views compile, and each paper is fetched and sanitised once per run.
- **A person's book is picked from their view at request time.** A late declaration withdraws the old book at once (fail-closed until the new one is ready).
- **Placeholders only for lines the person already sees,** with one wording for every reason. Invisible lines leave nothing.
- **No linearisation and no new dependency.**
  - In the spike, PDFBox's object-stream output reached page 1 in PDF.js with 3–6 range requests (0.2–0.5 MB) at 416–3,853 pages.
  - qpdf-linearised files needed 10–83 requests (0.6–5.3 MB), and qpdf would add a native binary and its CVEs (research §2).
- **Compile speed is not the bottleneck.** In the spike, a 1,300-page book took 1.5 s to assemble and 6 s for its text, with heap at 115 MB under `-Xmx256m`. Storage reads dominate, and T1 and T3 measure them in the codebase.
- **E01 is for officers only:** status, progress, preview "as" within their own view, and "Compile again". Members' access comes in E02 and E03.
- **Amendments written into the older ADRs** (marked "proposed with ADR-0075"): ADR-0029 (generated files), ADR-0061 (`BookSources`, `book` on `FileServing`, the BOOK surface), ADR-0062 (books follow declarations; recused officers).
- **The spike** is in `E:/tmp/p5-book-spike/` (`Spike.java`, `Text.java`, `measure.mjs`). It is throwaway, but T1 can copy the paper generator for `PaperVolume`.

## Open questions for the lead
1. **Generated files without the malware scan** (ADR-0029 amendment).
   - Options:
     - (a) store books through a new `GeneratedFiles` entry point without clamd, as renditions are, for System-only purposes flagged `generated`, with the callers pinned by an arch test;
     - (b) raise clamd's limits to about 2 GiB and scan every book (slow, memory-hungry, and it rescans our own assembly of scanned inputs);
     - (c) keep scanning and cap books at 110 MB, which fails real 1,500-page books.
   - **Recommendation: (a).** It narrows ADR-0029's "no switch to skip scanning" to uploads only.
2. **Reuse a view's book across revisions** when its plan did not change.
   - Options:
     - (a) reuse it, and the cover names the revision it was first built for; the app says "unchanged since revision n";
     - (b) rebuild every view at every revision so the cover always names the latest.
   - **Recommendation: (a).** It is the incremental recompile the overview asks for, and it lets E02 skip copies and notices for members whose book did not change.
3. **The same placeholder wording for every reason** (restricted, clearance, recused), or "You declared an interest" for the recused.
   - **Recommendation: the same wording.** The member already sees their declaration on the agenda line, and one text cannot reveal a reason to anyone looking over a shoulder.
4. **A book of the draft before publishing** (the secretary checks it first).
   - Options:
     - (a) not in E01: books exist for published revisions only, and the officers' preview is ready about a minute after publishing;
     - (b) compile the draft on demand.
   - **Recommendation: (a).** E02 may add "check the book before members are told" if the owner wants it.
5. **The page cap:** 3,000 pages per book by default (a tenant setting, 500–5,000), twice V4. **Recommendation:** as written.

## FYI (not E01's to do)
- db-scheduler 17.x (2026-11) is a new major with starter changes, and we are on 16.12.0. Renovate should bring it, and it needs its own upgrade check.
- pdfjs-dist 6.5.438 is out. E03 decides whether to take it.
- The first page under 2 s (P2) is E03's measurement with the real viewer. E01 only guarantees the file layout (≤ 8 range requests at 1,500 pages).

## The lead's decisions (2026-12-20, delegated gate)
All five open questions are decided as recommended:
1. Books are stored without the malware scan, through a path only for system-made files (as renditions are); ADR-0029's "no switch to skip scanning" is narrowed to uploads in its amendment. The owner is told.
2. A view's book is kept across revisions while its content is unchanged; its cover names the revision it was first built for.
3. One placeholder wording for every reason.
4. No book of the draft before publishing in E01.
5. A page cap of 3,000 per book, a tenant setting (500–5,000).
No qpdf and no new dependency (research R1: linearising made the first page slower in PDF.js 6.4.299).

## The lead's answers to T3's questions (2026-12-20)
1. **The four-views budget (1.94×, built just under 2×).** Fix it with real work saved, not more workers: extract each paper's text once per run and reuse it across the books of that run, offsetting page numbers per book. This changes T1's text pass. `BookText`'s output stays identical, and a test compares a book's text with and without reuse. Re-measure the three budgets. (Done in T4: `BookTextReuseTest`; the budgets are in `T04.md`.)
2. **Confirmed:** GAVE_UP after five retries (attempts reaches 6).

## The lead's decisions on T5 (2026-12-20)
- **The panel's wording stays as built:** "Waiting for papers to finish converting", "n papers could not be included" and "longer than the organisation's page limit". The status carries no count of waiting papers, no titles of unavailable ones and not the page cap; counts and titles may come with E02 or E03.
- **"Bookmarks"** is the right label for the viewer's outline ("Contents" is the book's own second entry).
