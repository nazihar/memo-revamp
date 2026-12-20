---
status: proposed
date: 2026-12-20
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead reviews the plan
---

# 0078 — Watermarked book copies: one per person and book, made in the background, vector marks in the page

## Context and problem statement
Phase 5 E02 publishes the board book (ADR-0075) to members. Each member must get their own copy, marked with their name, the book version and the date on every page, so that a leaked page names its source (overview §3, ADR-WATERMARK). `AGENTS.md §4` requires per-user artifacts to be made once per publish, not per view. Copies multiply storage and time by the number of members and versions (overview risk R2). Research: `phase-5-board-governance/epic-02-publishing-watermarks/research.md §2–§3`.

## Decision drivers
- Attribution on screen, in print and in photos; honesty that no format prevents a leak.
- Fidelity and accessibility: text, links and screen readers keep working (`AGENTS.md §3.7`), and E04 anchors to the book's pages.
- Storage and time at volume: 15 members × 1,500 pages × versions.
- Least privilege after late changes: a copy never outlives its reader's right to it.
- Fewer moving parts: no new dependency.

## Considered options
- **How the mark is applied:**
  1. **Vector text drawn into each page's single content stream** (chosen).
  2. Rasterise every page with the mark burned in.
  3. Glyph outlines as vector paths.
  4. A separate stream, annotation or optional-content layer (one click to remove).
- **When copies are made:**
  - (a) **once per person and book, in the background, when the book is READY or the person's key moves to it** (chosen);
  - (b) once per person and revision;
  - (c) stamped per view.

## Decision outcome
Chosen: options 1 and (a).

- **What the mark says**, on every page:
  - a header line: "{name} · {committee label} · Revision {n} · {issue date} · Copy {code}";
    - `n` is the revision the book was first built for, as its cover says;
    - the date is the copy's issue date in the meeting's time zone;
    - the code is 8 random Crockford base32 characters, unique per tenant;
  - the name across the page body in 15 % grey.
- **Changes are marked on the copy:**
  - the first page of each changed item gets "Changed in this version" or "New in this version";
  - the cover gets "Changed since your previous version: items …" (numbers only).
  - Both are computed between the person's previous copy's book and this one.
- **The copy's id** is in the trailer `/ID`. No name goes into the metadata.
- **How:**
  - each page's content is wrapped in `q … Q`, the marks are appended as text in embedded Noto Sans, and the result is written as one compressed stream;
  - no page is added or moved, so a copy has its book's pages, entries and text;
  - names in scripts the font lacks show "?", as in ADR-0052 (Phase 5 is English only).
- **When:**
  - a copy is issued when a reader's current key names a READY book they have no copy of;
  - members whose book did not change get no copy and no notice;
  - a `book-copy` job per meeting (lease, spool, two per node, retries as ADR-0075) fetches each book once and stamps every copy from it;
  - each copy is stored as purpose `book.copy` through `GeneratedFiles` and is immutable once READY;
  - the owner is notified once per copy (kind `MEETING_BOOK_READY`).
- **Serving** (amends ADR-0075 invariant 3): a person reads their current copy, which is the copy of the book their key gives now. Older copies are served only while their book lies within the person's view now. Officers may open copies within their own view; someone else's only if they are not recused.
- **Kept:** copies are kept with their books under the forum's retention (acted on in Phase 7). E02 deletes nothing.
- **Stated honestly:** a vector mark can be removed by someone who edits the PDF's content streams, and a screenshot can crop it. The mark is attribution and deterrence; the audit (`book.copy.made`, `book.copy.opened`) is the rest.

### Consequences
- Good:
  - A copy of a 1,530-page book took about 5 s and was the book's size (spike).
  - Fifteen copies took 28 s with two workers.
  - Text, links, search and screen readers keep working.
  - E04 and 6b use the copy's pages as the book's.
- Good: a late change makes copies and notices only for the people whose book changed.
- Bad:
  - Storage still grows with readers × changed versions: about 1.5–4.5 GB for a full republish of a 100–300 MB book to 15 people.
  - Removal by a skilled person is possible.
- Follow-ups:
  - E03: the member's viewer, older versions and the marks in the viewer, with the serving rule above;
  - 6b: offline download of the copy;
  - Phase 7: disposal by retention, and perhaps an earlier purge of superseded copies;
  - complex-script names when a shaping engine exists (ADR-0052).

### Confirmation
- `CopyStamperTest`:
  - golden pages (header, diagonal, tags, rotated pages);
  - a property test: same page count and boxes, and every page's text is the book's text plus the marks;
  - the overview's special test: every page of every member's copy carries that member's name, the revision, the date and the code.
- `BookDiffTest` (property): a change's texts come only from the newer plan.
- `BookCopyIT`: issue, skip, the state machine with stale versions, lease recovery, retries, the notice claimed once.
- The COPY surface of `PaperLeakIT` and `RecusalLeakIT`; the matrix `p5-e02-book-copies.yaml`.
- Nightly: `CopyVolumeTest` and `BookVolumeIT` (15 copies of 1,500 pages in under 120 s).

## Pros and cons of the options
- **1. Vector text, one stream:** + fidelity, size ≈ book, ≈ 5 s per 1,500 pages, accessible; − removable by an expert.
- **2. Raster:** + hard to remove; − about 70× the storage (≈ 820 MB a copy at 150 dpi), about 40× the time, no text, links or screen readers, blurry when zoomed.
- **3. Paths:** + the name is not text; − 3.4× the size and 2× the time for no real gain in removal effort.
- **4. Separate layer or annotation:** + simplest; − removed in one click.
- **(b) per revision:** − makes copies and notices for unchanged books.
- **(c) per view:** − against `AGENTS.md §4` and slow on every open.

## More information
- Diligent Boards watermarking: https://help.diligentoneplatform.com/helpdocs/boards/en-us/Content/boards-web-admin/books/watermarking-documents-bwa.htm (accessed 2026-12-20).
- Related: ADR-0029 (generated files), ADR-0030 (notices), ADR-0052 (fonts), ADR-0061, ADR-0062 (amended), ADR-0075 (amended).
