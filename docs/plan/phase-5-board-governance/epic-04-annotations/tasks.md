# E04 Annotations — tasks

> Step 5 of `AGENTS.md §5`. Lane **book** (`phase5/book`, worktree `E:/memo-p5-book`), after E03.
> - Tasks run in order on the branch. Each task commits, pushes and writes `log/TNN.md`. No PR per task.
> - **Boards first (owner rule):** T1 draws the boards. **T5 and T6 wait for the owner's review.** T2–T4 change no screen, so they can run before it. Screen tasks never change the contract.
> - Property tests use Kotest (no jqwik).

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | Boards A1–A7 on E03's viewer boards, desktop and phone | M | E03 T1 |
| T2 | Annotations: tables, operations, fold, own list with carry-forward, feed (backend) | L | E03 T3 |
| T3 | Sharing: audience, recipients, shared list within recusal, notices (backend) | M | T2 |
| T4 | Export into PDF annotations; print records `withNotes` (backend) | M | T2, E03 T4 |
| T5 | Web: the annotation layer and tools, the Notes panel (own and earlier versions), the keyboard path | L | T2, E03 T5, E03 T6, **owner's board review** |
| T6 | Web: sharing, shared notes, print with notes, download with notes | L | T3, T4, T5, **owner's board review** |
| T7 | Close: seed, journeys, leak suites, runbook, ASVS, ADR accepted, demo notes | M | all |

---

### T1 — Boards (M), docs only
- **Goal:** the owner reviews every E04 screen on the local preview, ideally together with E03's boards (E03 log Q8).
- **Files** (`docs/design/web-ui/`):
  - `canvas/project/BookViewer.dc.html` and `BookViewerPhone.dc.html` (made by E03 T1) gain these tweaks:
    - `tool` (read, highlight, note, draw);
    - `marks` (none, own, ownAndShared);
    - `panel` gains `notes`, with `notesTab` (version, shared, earlier, empty);
    - `dialog` gains `share`, `shareShared` and `printWithNotes`;
    - `noteState` (popover, editing, unsaved, rejected).
  - `Meeting*.dc.html`: nothing new; the notice link opens the notes panel.
  - `canvas.json` and `tools/layout.py` rows.
  - A "Book annotations (Phase 5 E04)" section in `NOTES.md`: behaviour, wording, the API the boards use (design §3).
- **Acceptance:**
  - Given each tweak, when `tools/smoke.py` runs, then tags balance and every hole resolves.
  - Screenshots of each state, light and dark, are in `/e/tmp/p5-e04-boards/`.
  - The words follow `Rules.dc.html`, with no "…" on actions.
- **Then:** the lead shows the boards to the owner. The owner's changes go in follow-up commits of this task. T5 and T6 start only after the approval, which is recorded in `log/plan.md`.

### T2 — Annotations, operations, own list, feed (L)
- **Goal:** an author creates, edits and deletes highlights, notes and ink on their own copy through operations. They read them placed in any copy where the paper version is unchanged, and the rest "on an earlier version". 6b has a feed.
- **Files:**
  - `book/V3__annotations.sql` (four tables, RLS, guards, grants);
  - in `book/annotate/`:
    - `AnnotationController`;
    - `AnnotationOps` (validate, resolve the anchor from `book_entry`, `annotation_log` `FOR UPDATE`, append, fold);
    - `AnnotationFold` (pure);
    - `AnnotationBody` (shape and limits);
    - `AnnotationReads` (own list, placement, earlier);
    - `AnnotationAccess` (invariant 2);
  - `RateLimit.ANNOTATION_OPS_PER_USER`;
  - the matrix `p5-e04-annotations.yaml`;
  - the audit `book.annotations.changed`.
- **Acceptance:**
  - Given a member's READY copy, when they CREATE a highlight on page 42 (inside paper P v1), then the anchor is (item, P, v1, page 3 of P), and the list shows it on page 42.
  - Given a new revision where P v1 moved to pages 60–70, then the new copy's list places it on page 62.
  - Given P replaced by v2, then it is under `elsewhere` with the revision it was made on.
  - Given a note on the contents page, then it is placed only in that book's copy.
  - Given the same operations in any order, then the same state.
  - Given an `opId` sent twice, then DUPLICATE; with another body, then REJECTED `OP_CONFLICT`.
  - Given an operation on another user's annotation, then REJECTED `UNKNOWN_ANNOTATION` (no hint that it exists).
  - Given a late declaration on the item, then the annotation disappears from the list and the feed. Given the declaration withdrawn, then it returns.
  - Given 5,001 annotations, then `TOO_MANY`.
  - Given a malformed body (coordinates > 10,000, 4,001 points), then `BODY`.
- **Tests:**
  - `AnnotationFoldTest` (Kotest property: permutations, DELETE final, last writer per field);
  - `AnnotationBodyTest`;
  - `AnnotationApiIT` (matrix cells, placement across versions, the feed's keyset and gaplessness under concurrent batches, cross-tenant, audit once per batch);
  - `AnnotationGuardIT` (the triggers: no anchor change, no change after delete, INSERT-only operations);
  - migration on empty and seeded databases;
  - budgets: list p95 < 150 ms with 2,000 own, ops batch of 100 p95 < 300 ms;
  - contract regenerated; the web types compile.

### T3 — Sharing (M)
- **Goal:** an author shares a PAPER-anchored note with named readers or the secretary and withdraws it. Recipients see it in their current copy only while invariant 3 holds, and are notified.
- **Files:**
  - `book/annotate/AnnotationShares` (SHARE validation and recipient rows);
  - `AnnotationReads.shared`;
  - `GET …/annotations/recipients`;
  - `BookSources.secretaries` (meeting module) if missing;
  - the event `AnnotationShared` and `book/notice/AnnotationNotices` (`BOOK_NOTES_SHARED` with an email template, en and ar);
  - the audit `book.annotation.shared`;
  - `PaperSurfaceRegistry` gains ANNOTATION.
- **Acceptance:**
  - Given Ana shares a highlight with Ben, then Ben's list shows it on the same paper page of his copy, with Ana's name, and Ben gets one notice.
  - Given "the secretary", then the secretaries in office see it. A secretary appointed later sees it too; one removed does not.
  - Given Ben is recused from the item, then he does not see it. Given Ana declares on the item, then no one sees her shares on it.
  - Given Ana withdraws, then Ben's next list has no trace of it.
  - Given a BOOK_PAGE note, then `NOT_SHAREABLE`. Given a non-reader, then `NOT_A_READER`.
  - Given a tenant administrator or an officer's "as" preview, then no annotation of Ana's anywhere.
  - The notice and email name Ana, the committee and the date only.
- **Tests:**
  - `AnnotationShareIT` (the matrix, the secretary changes, withdraw, cross-tenant);
  - `RecusalLeakIT` and `PaperLeakIT` over ANNOTATION (canary note texts and quotes on a restricted item, a recused item and a hidden-title item; never in another reader's list, the feed, a notice, an email or an audit detail);
  - `PaperAccessArchTest` (`search` does not depend on `book.annotate`; only `book.annotate` touches the tables);
  - a log scrub with a canary note;
  - list budget with 500 shared.

### T4 — Export and print with notes (M)
- **Goal:** the owner downloads their current copy with their notes as standard PDF annotations, where the policy allows download. A print records whether it included the notes.
- **Files:**
  - `book/annotate/AnnotationExport` (frame → user space per ADR-0081's table; Highlight with Z-order QuadPoints and a Popup; Ink; Text with a Popup; `constructAppearances`; `saveIncremental`; file-backed; time limit);
  - `GET …/copies/{copyId}/annotated`;
  - `RateLimit.ANNOTATION_EXPORT_PER_USER`;
  - the audit `book.annotations.exported`;
  - E03's `CopyPrints` gains `withNotes`.
  - The streaming path or a job, as the lead decides (Q1).
- **Acceptance:**
  - Given a copy with a highlight, a note and a stroke on pages rotated 0, 90, 180 and 270, when exported, then PDFBox reads each annotation's type, its `/Rect` and QuadPoints/InkList at the expected user-space positions (±0.5 pt).
  - The copy's original bytes are a prefix of the export, so the watermark is untouched.
  - Given PRINT or READ_ONLY, then 403 `DOWNLOAD_NOT_ALLOWED`. Given an earlier copy, then 403.
  - Given a print with `withNotes`, then the audit carries it.
- **Tests:**
  - `AnnotationFrameTest` (the table and its inverse per rotation; goldens taken from PDF.js `convertToPdfPoint`);
  - `AnnotationExportIT` (positions, prefix bytes, policy, rate limit, audit);
  - a volume test at 1,500 pages and 1,000 annotations (first byte < 3 s, heap < 128 MiB; volume tag, nightly);
  - contract regenerated.

### T5 — Web: layer, tools, Notes panel (L), after the owner's review
- **Goal:** boards A1, A2, A3 (own and earlier), A5 and A7 as approved.
- **Files:**
  - `components/doc-viewer/annotate/`, a lazy chunk of its own:
    - `AnnotationLayer` (SVG per page near the screen; frame ↔ viewport through `PageViewport`);
    - `tools` (selection to rectangles from the text layer's client rects; note placement; ink with pointer events and midpoint smoothing);
    - `useAnnotations` (generated query options; an operation queue with Lamport clock and device id held in memory; retry);
    - `NotesPanel`;
  - "Highlight this" on E03's search results;
  - en and ar.
- **Acceptance:**
  - Given a text selection, when Highlight is chosen, then the highlight shows and survives reload.
  - Given Draw, then strokes draw under a pen or finger, with Done and Undo.
  - Given a new version with the paper unchanged, then the marks show on the new pages. Otherwise they are under "On an earlier version" with Open that version.
  - Given keyboard only, then a search result can be highlighted, a note added and moved with the arrows, and every mark reached from the panel.
  - Given the network down, then "Not saved yet" and a retry, and nothing is written to Web Storage.
  - Given zoom 50–400 % and a page rotated 90°, then marks stay on their text.
  - The first-route JS budget is unchanged.
- **Tests:**
  - Vitest (frame ↔ viewport per rotation, the operation queue, panel states, keyboard placement);
  - axe;
  - e2e `web/e2e/smoke/book/e04-t5-annotate.spec.ts` (highlight, note, ink, reload, carry-forward on the seeded late change, keyboard path);
  - the budget spec;
  - visual baselines (nightly).

### T6 — Web: sharing, shared notes, print and download with notes (L), after the owner's review
- **Goal:** boards A2 (shared marks), A3 (Shared with me), A4 and A6 as approved.
- **Files:**
  - `annotate/ShareDialog`;
  - shared marks on the layer, read-only, with the author's initials;
  - the panel's "Shared with me" tab and its switch (`preferences.ts`);
  - the notice link `?copy=mine&panel=notes`;
  - E03's print dialog gains "Include my notes" (draws the layer into each page image, plus a "My notes" page);
  - "Download with my notes";
  - en and ar.
- **Acceptance:**
  - Given Ana shares with Ben, when Ben opens the notice, then the book opens at the Notes panel with Ana's note.
  - Given Ana stops sharing, then Ben's viewer loses it within 60 s.
  - Given print with notes, then the page images carry the marks and the last page lists the notes.
  - Given `PRINT_AND_DOWNLOAD`, then Download with my notes saves the PDF.
- **Tests:**
  - Vitest (share dialog states, the switch, print-with-notes composition);
  - axe;
  - e2e `web/e2e/smoke/book/e04-t6-share.spec.ts` (two users: share, see, withdraw; recusal: a recused recipient sees nothing; print stubbed with `withNotes` checked through the API);
  - visual baselines.

### T7 — Close (M)
- **Work:**
  - **Seed:** in the demo BRC meeting, a member with highlights, a note and ink, one note shared with the secretary, and one mark on a replaced paper (shows under "earlier").
  - **Journeys:** the lane's book specs re-run.
  - **Docs:**
    - the runbook `docs/runbooks/board-books.md` gains annotations: privacy, sharing, recusal, export, honest limits;
    - ASVS rows (V8 the author and recipient rules, V14 no content outside, V15 limits, V16 the share audit);
    - ADR-0081 and its ADR-0062 amendment accepted, with README;
    - design "As built" notes;
    - `demo-notes.md`;
    - the manual keyboard and screen-reader pass over highlights and notes (overview §5).
- **Tests:** the epic's changed tests and the book e2e specs; `ci/check-adr-index.mjs`.
