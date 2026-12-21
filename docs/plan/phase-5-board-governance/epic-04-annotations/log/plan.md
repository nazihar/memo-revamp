# E04 plan — notes and open questions

Written 2026-12-21 on `phase5/book`. E01 and E02 are built; E03 is planned and not built (its `log/plan.md` has the lead's decisions). The plan gate is delegated: the lead decides the questions below. **The owner reviews T1's boards before T5 and T6.** The backend (T2–T4) can run before that, and T2 needs E03 T3.

## What I decided
- **Coordinates:** a normalised upright page frame (integers 0–10,000, origin at the top left), with one table to PDF user space for export, PDFKit and Android (ADR-0081, research §2).
- **Anchor on the paper page:** `(item, paper, fileVersion, page in paper)`. Carry-forward is then a lookup when read: a mark shows wherever the same paper version is in the reader's current book. Nothing is copied on publish, and a mark on a replaced paper is listed "on an earlier version". Marks on generated pages stay on their version and cannot be shared.
- **The server resolves the anchor** from the copy and the book page. Clients never send anchors, so they cannot attach a note to a paper they may not read.
- **Append-only operations with a server fold** (Lamport clock, device, id; per field the last writer wins; DELETE final). There is a gapless per-author feed for 6b. Web keeps its unsent operations in memory only (no Web Storage of content).
- **Sharing:**
  - an audience of named readers and/or "the secretary", resolved when read;
  - visible to a recipient only when the mark is placed in their current copy, and the author is still a reader and not recused from the item (recusal both ways);
  - one notice per share, naming only the author, committee and date.
- **Never shown to others:** no endpoint for anyone but the author and recipients; officers' previews exclude annotations; an arch test keeps `search` away; audit is ids and counts only (`book.annotations.changed` once per batch, not per mark).
- **Export follows E03's download policy** (only `PRINT_AND_DOWNLOAD`, own current copy). Under the default `PRINT`, members print with their notes instead (E03's raster print draws the marks, plus a "My notes" page).
- **Code lives in `book`** (package `book.annotate`, migration `book/V3__annotations.sql`), because the anchor is `book_entry` and the copy rules. A separate module would need most of `book` published.
- **ADR-0081** written as proposed. ADR-0062 gets a proposed amendment. ADR-0080 (still E03's draft) is extended in ADR-0081's text, not amended, until E03 T7 moves it.
- **No new dependency.**

## Open questions for the lead
1. **Q1 — Export: stream it, or run a job?** `AGENTS.md §4` puts anything slower than about 200 ms that touches files in a background job.
   - Options:
     - (a) **stream it in the request**: decrypt the copy to a temporary file, add the annotations, write with `saveIncremental` straight to the response. First byte within 3 s at 1,500 pages, at most two exports per node at a time, rate limited;
     - (b) a db-scheduler job writes an export file, kept 24 h and then purged; the member downloads it when told it is ready.
   - Recommendation: **(a)**, as a recorded exception. It stores nothing new: a second copy with the member's notes would be one more thing to protect, retain and purge. It reuses E03's download path. T4 measures it; if the first byte goes over 3 s at volume, T4 switches to (b) and says so in its log.
2. **Q2 — What deleting a note leaves behind.** Operations are append-only.
   - Options:
     - (a) a DELETE only marks it deleted, and the old texts stay in the operations;
     - (b) **DELETE also clears the payloads of that annotation's operations** (the guard allows payload → null once, only for a deleted annotation). The ids, clocks and order stay, so 6b's merge still works.
   - Recommendation: **(b)**. Annotations are the member's own notes, not the record (`AGENTS.md §3.3`). When a member deletes a note, they expect its words gone.
3. **Q3 — What happens to annotations when the book's versions are purged by retention?**
   - Recommendation: they go with the meeting's book (E02's retention). The member's own copy keeps nothing beyond it. There is no separate setting. Note it in the runbook at T7.
4. **Q4 — Sharing beyond named members and the secretary** (for example "everyone in the meeting", which Diligent has).
   - Recommendation: **not now.** The overview names only members and the secretary, and a meeting-wide share is a broadcast channel the secretary does not control. Revisit with E07 (live mode) if the owner asks.
5. **Q5 — The owner's board review.** E04's boards extend E03's `BookViewer` boards, so T1 needs E03 T1 done.
   - Recommendation: draw E04 T1 right after E03 T1, and show both to the owner in one sitting (E03 Q8). If E03's review has already happened, E04's goes alone.

## Risks
- **The 6b client must implement the same fold.** Mitigated by the ADR's precise rules and the property test as the reference.
- **Marks on a replaced paper do not follow.** This is honest, but members may expect them to. The board's "On an earlier version" wording and the runbook explain it.
- **E03 is not built yet.** If E03 changes `MemberBookController`, `MyBookReads` or the print dialog, T2, T4 and T6 follow E03 as built (read its logs first).

## Lead's decisions (2026-12-21, under the delegated gate)
- **Q1, export:** keep to `AGENTS.md §4`: export runs as a background job, as other long file work does. Its output is a short-lived file only for that member: served through the member's own endpoint, deleted after the download or after one hour, whichever comes first, and never kept as a second copy. No exception to the rule.
- **Q2:** deleting a note also clears the saved text of its past changes; ids and order stay. As recommended.
- **Q3:** annotations are purged with the meeting's book versions. As recommended.
- **Q4:** no sharing with the whole meeting for now. As recommended.
- **Q5:** E04's boards are drawn now, next to E03's (already drawn, ebaf44be on phase5/boards), so the owner reviews both in one sitting.
- Export follows E03's download policy: accepted.

## Owner board review (2026-12-21)
- The owner accepted the boards and every question as recommended. Screen tasks may start.
