---
status: accepted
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

### As built (E02, 2026-12-21)
The decision stands. What the build settled or changed (details in E02's `design.md`, "As built" notes):
- **The mark:**
  - the header line in grey 7 pt, centred at the head of each page as it is shown, so a rotated page gets it at its visible head;
  - the name from lower left to upper right at 15 % opacity, sized to the page;
  - the tags and the cover line in bold 8 pt; a line too wide shrinks to 5 pt, then wraps.
  - "New in this version" is for an added line only; every other change is "Changed in this version". An item without pages has no tag, but the cover line lists it. The cover line also says "the meeting's details" and "n items no longer in your book" when they apply.
  - The marks are not tagged as artifacts: books are untagged, and an artifact would be one click to remove.
- **The page:** its one stream is `q`, the book's streams, `Q`, then the marks; nothing else on the page changes. Both entries of `/ID` are the SHA-256 of the copy id's string; the document information holds the book's label only. The 5-minute limit is inside the stamper.
- **The code** is drawn when a copy is first made (PENDING → MAKING), because it is printed before the copy is stored. Retries keep it, and a clash draws again.
- **Issuing:**
  - after every plan, in the `book-plan` transaction;
  - after each `BookReady`, through a small `book-copy-issue` job, so it runs after the compile commits;
  - at start-up (the backfill).
  - The change is taken from the reader's latest READY copy. A copy wanted again after SKIPPED takes a fresh change; a FAILED one waits for Compile again.
  - **Officers are readers too** (the lead, at T2): an officer whose book changed gets a new copy like anyone else.
- **The run** recovers copies left MAKING, then makes the PENDING ones two at a time (the worklist shared with the compile run) and picks up copies issued while it runs. Just before each copy it checks that the person is still a reader with that book's key. `book_copy.started_at` carries the backoff.
- **Schema:** `book_copy` and `book_change` (insert-only, no row for a first copy). The trigger `book_copy_guard` allows only design §1.3's moves; a drawn code never changes, and a READY copy changes only `notified_at`, once. No DELETE grant.
- **Officers' API:**
  - the status gains `copies`, `copiesState` and `myCopyId`, and E01's missing words: the waiting papers' count, the titles of papers that could not be included (only those the caller may read) and the page cap;
  - `GET …/book/changes?revision=n`: titles only from a new book within the caller's view, and `countsOnly` for a recused officer;
  - "as" gains `copy` and `versions[]`;
  - `…/copies/{copyId}/content`, with `book.copy.opened` once per open;
  - Compile again also resets FAILED copies (`copiesReset`).
  - Serving is `BookAccess.servesCopy`: the copy's book within its owner's view now and within the caller's; someone else's copy only to a caller recused from no item.
- **The notice:** `MEETING_BOOK_READY` in the app and the mail `BOOK_READY`, from `CopyNotices` on `BookCopyReady`. It is claimed once through `notified_at`, goes neither to the latest revision's publisher nor to someone no longer a reader, and never names an item. It stays off (`memo.book.copy-notices`) until E03.
- **The panel:** the copies' progress, the officer's own copy, "What changed in revision n", and E01's missing words. The viewer says "Copy for {name}", and the plain book is always labelled "not marked with a name".
- **The contract:** the book's changed line is `BookChangedItemResponse`. As `ChangedItemResponse` it shared a name with the agenda's line, and springdoc kept one schema. `ApiSchemaNamesTest` now fails on any such clash.
- **Measured** (local, on a dev machine shared with two other builds; the nightly `book-volume` job repeats it):
  - one copy of the 1,531-page volume book: 5.8 s (budget 15 s), 45 MiB of live heap under `-Xmx384m` (budget 128 MiB), 1.000× the book's 12.3 MB;
  - 15 copies two at a time: 33.6 s in all, the slowest copy 7.4 s; the live heap follows `-Xmx` (G1 keeps old garbage), and 19 MiB is held once they are closed;
  - with SeaweedFS, 15 readers' copies of one 1,500-page view READY 42.2 s after the book (budget 120 s);
  - each copy 3.7–8.4 s and 1.00× its book's size (12.2 MB, 183 MB for 15), so the storage estimate under Consequences holds;
  - `issue` for 63 readers: one insert and 26 statements; 200 ms the first time on a warm node (one sample; budget 150 ms), 56 ms (p95) each later time, as after every plan.

### Consequences
- Good:
  - A copy of a 1,530-page book took about 5 s and was the book's size (spike; as built, see "As built" above).
  - Fifteen copies took 28 s with two workers (spike, without storage).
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
- `BookCopyIT`: issue, skip (at the issue and in the run), revision 2 and a withdrawn declaration, the state machine with stale versions and the guard, lease recovery, two runs at once, retries and `GAVE_UP`, a cancelled meeting, another tenant, the log scrub, and the issue for 63 readers.
- `BookCopyApiIT`: the status with copies, what changed (counts only for a recused officer), opening copies with ranges and their audit, older copies before and after a declaration, every cell of the matrix, Compile again, and the response-time budgets. `BookAccessTest`: the serving rule.
- `CopyNoticesIT`: one notice per copy, never a title, not the publisher, a retried event telling nobody twice, and none while switched off.
- The COPY surface of `PaperLeakIT` and `RecusalLeakIT`; the matrix `p5-e02-book-copies.yaml`; `GeneratedFilesIT` (the generic files endpoints answer 404 for a copy).
- `ApiSchemaNamesTest`: no two request or response classes share a schema name in the contract.
- Nightly: `CopyVolumeTest` (one copy of 1,531 pages under 15 s, live heap under 128 MiB, and 15 copies two at a time) and `BookVolumeIT` (15 copies of a 1,500-page view READY within 120 s, with SeaweedFS).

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

## Amendment (2026-12-21, proposed with ADR-VIEWER, E03): members read their copies
- Members, guests and item attendees in the audience now open their own copies. That is their current copy, plus earlier ones still served by the serving rule above (`BookAccess.servesCopy` with the caller as owner). Someone else's copy stays officers-only.
- Print and download follow the meeting's committee-type book policy (ADR-VIEWER), and only on the reader's own current copy. Earlier versions and officers' previews are read-only.
- `memo.book.copy-notices` is on. The notice links to `/meetings/{id}?copy=mine`, the meeting page with the book open.
