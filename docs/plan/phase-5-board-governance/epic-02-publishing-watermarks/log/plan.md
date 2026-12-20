# E02 plan — notes

Written 2026-12-20 by the book lane's planner on `phase5/book`, after E01 closed (T6). The plan gate is delegated: the lead decides the questions below, then builders start at T1.

## What was decided (ADR-0078, proposed)
- **One copy per person and book**, not per revision.
  - A copy is issued when a reader's current key names a READY book they have no copy of: after `BookReady`, and after every plan (a withdrawn declaration or a new member can move someone to an existing book without a compile).
  - Members whose book did not change get nothing. This uses E01's keys as intended.
- **Book version = the revision the book was first built for** (its cover). The watermark, the status and E03 use that number.
- **Vector text merged into each page's one content stream** (research §2).
  - Spike, 1,530 pages: about 5 s and 11.7 MB a copy (the book's size); 15 copies in 28 s with two workers.
  - Rasterising: about 214 s and 820 MB a copy at 150 dpi, and it loses text, links and screen readers.
- **"What changed"** is a diff of two stored plans: the person's previous copy's book → the new one.
  - It is computed once per pair and shared, and its texts come only from the newer plan.
  - It is data for the officers now and for E03's marks later. Tags are also stamped on the copy (see Q4).
- **The copy job copies E01's patterns:** a second lease on `book_meeting`, the spool, a per-node gate of 2, retries 1–16 min then `GAVE_UP`, idempotency keys per attempt.
- **The cheap E01 gaps are in T3/T4:** the waiting papers' count, unavailable papers' titles (within the officer's view) and the page cap's number.
- **No new dependency.** No change to `docs/dependencies.md`.
- **Amendments written** (marked "proposed with ADR-0078"):
  - ADR-0075: invariant 3 becomes the serving rule for current and older copies; retention;
  - ADR-0062: copies and summaries follow declarations; the COPY surface.
- **Spike:** `E:/tmp/p5-e02-spike/Mark.java` (modes `text`, `paths`, `merged`, `raster`, `fifteen`). Throwaway, but T1 can reuse its numbers.

## Open questions for the lead
1. **How the watermark is applied.**
   - Options: (a) vector text in each page's single content stream; (b) rasterise every page; (c) glyph outlines as paths.
   - **Recommendation: (a).**
     - (b) costs about 70× the storage and 40× the time, and fails accessibility.
     - (c) is 3.4× larger for little gain.
     - None prevents a determined leak; the mark is attribution plus the audit, and the docs say so.
2. **Members' notices before members can read.** E03 builds the viewer, so a "your book is ready" notice in E02 would point at nothing.
   - Options:
     - (a) build `MEETING_BOOK_READY` (in the app and by email, once per copy, never a title) behind `memo.book.copy-notices`, off until E03 turns it on;
     - (b) send it from E02 on, linking to the meeting page;
     - (c) no separate notice: delay and extend the agenda notice (couples `meeting` to `book`, a module cycle).
   - **Recommendation: (a).** The agenda's own notices stay as they are. A member gets at most one extra notice per changed version.
3. **Superseded copies and storage.** A full republish of a 100–300 MB book to 15 people is 1.5–4.5 GB.
   - Options: (a) keep every copy with its book under the forum's retention (Phase 7 acts); (b) purge superseded copies some time after the minutes are approved, and remake one on demand.
   - **Recommendation: (a)** for E02. It is what the brief says ("kept per the forum's retention"), and it is simple. E02 records bytes per copy so (b) can be decided with numbers in Phase 7.
4. **Change tags in the copy itself** ("Changed in this version" on the first page of each changed item; a cover line with the item numbers), or only in the app (E03).
   - **Recommendation: in the copy.** It costs nothing (the copy is stamped anyway), printed copies (Q3 default: print allowed) show them, and no page is added.
5. **What officers open.** E01 serves officers the unwatermarked book.
   - **Recommendation:**
     - "Open the book" and "See someone's book" open the copy once it is READY, so officers check what members get, watermark included;
     - while copies are still being made they fall back to E01's book, labelled;
     - `forums.manage` without a seat keeps E01's book.
6. **A copy code on the watermark**, beyond name, version and date: 8 characters, printed, audited.
   - **Recommendation: yes.** A cropped or photographed page still names one copy.
7. **Older versions' serving rule** (ADR-0075 amendment): an older copy is served only while its book is within the person's view now.
   - **Recommendation:** as written. E03 applies it to members, and T3 already tests it for officers.

## For the lead
- `ci/check-adr-index.mjs` fails on this branch (expects 0076 before 0078). It passes once the voting (0076) and signatures (0077) lanes' ADRs are merged together. Nothing to fix here.
- **E03's boards should include:**
  - "Your board book" on the meeting page (current version, "unchanged since revision n", "being prepared");
  - older versions;
  - the member's "what changed";
  - the notice's landing place;
  - the honest words about the watermark (deterrence plus audit).

## The lead's decisions (2026-12-20, delegated gate)
All seven open questions are decided as recommended: (1) vector text in each page's stream, stated as attribution plus audit, not prevention; (2) `MEETING_BOOK_READY` built but off until E03 turns it on; (3) every copy kept with its book under the forum's retention, bytes recorded per copy; (4) change marks stamped on each changed item's first page and a cover line, no added pages; (5) officers open the copy once it is ready, the plain book (labelled) before; (6) an 8-character copy code on the watermark, printed and audited; (7) older copies served only while still within the person's view (ADR-0075 amendment).

## The lead's decisions on T2 (2026-12-21)
- T2's choices are accepted as built (`log/T02.md`, "Deviations"): `started_at`, the code drawn at MAKING, the change taken anew on SKIPPED → PENDING, the `book-copy-issue` job, the run picking up copies issued meanwhile, and the still-wanted check against the readers.
- **Officers are readers like anyone else.** An officer who reads a changed book gets a new copy too, so revision 2's item 5 gives copies to d1, d2 and the officers who share their view, and nobody else.

## The lead's decisions on T4 (2026-12-21)
- **T4's rename is accepted:** the book's changed line is `BookChangedItemResponse` in the code, the contract and the client (it shared the simple name `ChangedItemResponse` with the agenda's line, and springdoc kept one schema). The wire JSON is unchanged.
- **A guard against it happening again** (built in T5): `contract/ApiSchemaNamesTest` fails when two request or response classes reachable from the controllers share a schema name. Known clashes go in its allowlist with a comment rather than being renamed by the book lane; it found one, `RenditionView` (files and memo modules).
