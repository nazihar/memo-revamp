# E03 Secure book viewer — tasks

> Step 5 of `AGENTS.md §5`. Lane **book** (`phase5/book`, worktree `E:/memo-p5-book`). Tasks run in order on the branch. Each task commits, pushes and writes `log/TNN.md`. No PR per task.
> **Boards first (owner rule):** T1 draws the boards. **T5 and T6 wait for the owner's review of them.** T2–T4 change no screen, so they run before the review. Screen tasks never change the contract.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | Boards B1–B6, desktop and phone | M | — |
| T2 | The book policy on the committee type (backend) | M | — |
| T3 | Members' book API: `mine`, a copy's detail, members' content, notices on | L | T2 |
| T4 | Search, print record and download (backend) | M | T3 |
| T5 | Web: the member's card and the viewer (versions, what changed, open at item or page, newer version, idle and session close) | L | T3, **owner's board review** |
| T6 | Web: search, print and download in the viewer; the committee type's Board book section | L | T4, T5, **owner's board review** |
| T7 | Close: P2 timing, seed, journeys, runbook, ASVS, ADR accepted, demo notes | M | all |

---

### T1 — Boards (M), docs only
- **Goal:** the owner can review every E03 screen on the local preview before anything is built.
- **Files** (`docs/design/web-ui/`):
  - new `canvas/project/BookViewer.dc.html` and `BookViewerPhone.dc.html`. Start from `DocViewer*.dc.html`. Tweaks:
    - `state` (opening, preparing, ready, newer, earlier, idleClosed, notAvailable, signedOut);
    - `panel` (none, bookmarks, changes, search);
    - `dialog` (none, print, printing, notAllowed);
    - `policy` (readOnly, print, download);
    - `searchState` (results, many, none).
  - `Meeting.dc.html` and `MeetingPhone.dc.html`: a `book` tweak (none, preparing, ready, changed) for the member viewer, drawing B1.
  - `CommitteeType.dc.html` and `CommitteeTypePhone.dc.html`: the Board book section (B6) on the `tab` tweak, and its Changes lines.
  - `canvas.json` and `tools/layout.py` rows.
  - A "Board book (Phase 5 E03)" section in `NOTES.md`: behaviour, wording and the API the boards use (design §3).
- **Acceptance:**
  - Given each board and tweak, when `tools/smoke.py` runs, then tags balance and every hole resolves.
  - `tools/preview.py` screenshots of each state, light and dark, are in `/e/tmp/p5-e03-boards/` for the owner.
  - Words follow `Rules.dc.html`, with no "…" on actions.
- **Tests:** `smoke.py` per board and tweak.
- **Then:** the lead shows the boards to the owner. Changes the owner asks for are made in this task's follow-up commits. T5 and T6 start only after the owner says the boards are approved; record that in `log/plan.md`.
- **Note:** the voting lane's E05 boards also edit `CommitteeType` (a Voting tab). Add only the Board book section, and expect the lead to merge the two.

### T2 — The book policy on the committee type (M)
- **Goal:** committee type versions carry a reviewed `book {members, idleMinutes}`, pinned per meeting.
- **Files:**
  - `forum/BookPolicy.kt`;
  - `ForumTypePolicy.book`;
  - `forum/V11__book_policy.sql` (the lead renumbers);
  - checks (`RANGE`), the preset (Board: PRINT, 15), the request and response, the changes view lines, the audit summary.
  - Follow E05 T1's `voting` plumbing (commit `eb767511` on the voting lane) line for line, so the merge is mechanical.
- **Acceptance:**
  - Given a draft with `members = PRINT_AND_DOWNLOAD, idleMinutes = 10`, when it is approved, then a meeting pinned to it reads that policy.
  - Given idleMinutes 3 or 61, then 422 `RANGE`.
  - Given a version with null `book`, then the policy reads PRINT and 15.
  - The changes view lists a changed book line. Same-person approval is still refused.
- **Tests:**
  - `BookPolicyTest` (defaults, checks);
  - `ForumTypeBookPolicyIT` (round trip, review, pinning, cross-tenant);
  - migration on empty and seeded databases;
  - contract regenerated;
  - the web types compile (no screen).

### T3 — Members' book API (L)
- **Goal:** members get their book's state, current copy, earlier versions, items map, changes and policy, and open their own copies; notices switched on.
- **Files** (`book/api/`):
  - `MemberBookController` (new);
  - `MyBookReads` (`mine`, a copy's detail);
  - `BookAccess` (owner rule, reusing `servesCopy`);
  - `CopyViews` / `BookChangeReads` reused for the member's change;
  - `CopyNotices` (default on; link `/meetings/{id}?copy=mine`);
  - `application.yml`;
  - the matrix `p5-e03-book-viewer.yaml`.
- **Acceptance:**
  - Given a member whose copy is READY, when they call `mine`, then READY with the copy, items map, changes (titles from the `to` plan), versions and the pinned policy.
  - Given a declaration on an item of their book, then `mine` is PREPARING at once, and the old copy's content and detail are 404.
  - Given a hidden line, then its placeholder has a number and no `itemId`.
  - Given another member's copy id, then 404.
  - Given a guest in the audience, then their own copy opens.
  - Given a copy made READY, then its owner gets `MEETING_BOOK_READY` once, linking to `?copy=mine`.
- **Tests:**
  - `MemberBookApiIT` (every new matrix cell, versions, cross-tenant, the open audit once per session);
  - `CopyNoticesIT` (on by default, the link);
  - the leak suites' BOOK and COPY surfaces gain the members' endpoints (`PaperLeakIT`, `RecusalLeakIT`: items map, changes, canaries);
  - budgets: `mine` < 150 ms p95 with 60 readers, statement count ≤ 6;
  - contract regenerated.

### T4 — Search, print record, download (M)
- **Goal:** the owner of a copy can search it, have a print recorded within policy, and download within policy.
- **Files:**
  - `book/api/BookSearch.kt` (streaming scan of `book.text` through `FileContents`; NFKC, case fold, whitespace collapse, 100 hits, 2 s limit);
  - `CopyPrints.kt`;
  - the download in `MemberBookController`;
  - `FileServing` attachment disposition if missing (a `files` seam used only by `book`; extend `PaperAccessArchTest` if needed);
  - `RateLimit` entries `BOOK_SEARCH_PER_USER`, `BOOK_PRINT_PER_USER`, `BOOK_DOWNLOAD_PER_USER`;
  - the problems `PRINT_NOT_ALLOWED`, `DOWNLOAD_NOT_ALLOWED`, `PAGE_RANGE`, `QUERY_LENGTH`.
- **Acceptance:**
  - Given a copy whose text has "Delta Textiles" on page 42, when searching "delta  TEXTILES", then a hit on page 42 with the snippet.
  - Given 150 matches, then 100 hits and `truncated`.
  - Given READ_ONLY, then print 403 and download 403. Given PRINT, then print 201 with `book.copy.printed` (from, to, code) and download 403. Given PRINT_AND_DOWNLOAD, then the download is an attachment named `board-book-revision-n.pdf`, audited.
  - Given an earlier version, then print and download 403 and search ✓.
  - Given 301 pages, then 422 `PAGE_RANGE`.
  - A canary query never appears in logs or audit.
- **Tests:**
  - `BookSearchTest` (normalisation, snippets at page edges, the limit);
  - `BookSearchIT` and `CopyPrintsIT` (policy × copy kind × caller, rate limits, idempotent print, late declaration → 404, log scrub);
  - leak probes for search hits;
  - a search budget test at 1,500 pages (p95 < 500 ms, volume tag, nightly);
  - contract regenerated.

### T5 — Web: the card and the viewer (L), after the owner's review
- **Goal:** boards B1, B2 and B5 as approved.
- **Files:**
  - `features/meetings/page/` (the "Your board book" card; `book.ts`: `useMyBook`, `copy=mine`, `item`, `page` in `search.ts`);
  - `components/doc-viewer/` (the bar's versions menu, the What changed panel, `goToPage`/`goToItem`, the newer-version bar, the idle close and session-end clearing; all inside the lazy chunk);
  - `useBookViewer().open({item, page})` for E07;
  - the officers' panel opens `?copy=mine`;
  - en and ar messages;
  - pdfjs-dist 6.5.438 if the lead agrees (log/plan.md Q2), with `docs/dependencies.md`.
- **Acceptance:**
  - Given a notice link, when opened, then the meeting page with the book at page 1 and Back to the meeting.
  - Given `?copy=mine&item=X`, then the viewer opens at X's first page.
  - Given 15 minutes without input, then the book closes (no canvas or text layer left in the DOM) with "Open it again".
  - Given a declaration while it is open, then the next range or the 60 s ask shows "no longer available".
  - Given a newer copy, then the bar offers it.
  - First-route JS budget unchanged.
- **Tests:**
  - Vitest (card states, idle timer with fake timers, address parsing, the newer-version bar, clearing on close);
  - axe;
  - e2e `web/e2e/smoke/book/e03-t5-member-viewer.spec.ts` (a member opens from the card, jumps to an item, opens an earlier version; keyboard only);
  - the budget spec;
  - visual and pseudo baselines (nightly).

### T6 — Web: search, print, download; the committee type section (L), after the owner's review
- **Goal:** boards B3, B4 and B6 as approved.
- **Files:**
  - `components/doc-viewer/` (the Search panel, hit marks with the Custom Highlight API in the text layer, the Print dialog drawing pages to `data:` JPEGs in a print-only container, the print stylesheet when not allowed, Ctrl+P and F/Ctrl+F handling, the Download link);
  - `features/forum-types/` (Board book section);
  - en and ar.
- **Acceptance:**
  - Given a search, when a result is chosen, then the viewer moves to its page and the words are marked; "12 results" is announced.
  - Given PRINT, when "This item" is printed, then a recorded print, progress, the browser's print dialog, and the container is empty afterwards.
  - Given READ_ONLY, then no Print button, and Ctrl+P shows "cannot be printed".
  - Given PRINT_AND_DOWNLOAD, then Download downloads the copy.
  - The committee type editor edits and shows the policy, with its Changes line.
- **Tests:**
  - Vitest (search panel states, print range rules, the print stylesheet class, keyboard);
  - axe;
  - e2e `web/e2e/smoke/book/e03-t6-search-print.spec.ts` (search and jump; print with `window.print` stubbed and the audit checked through the API; READ_ONLY meeting has no Print);
  - e2e `web/e2e/smoke/forum-types/e03-t6-book-policy.spec.ts`;
  - visual baselines.

### T7 — Close (M)
- **Work:**
  - **P2:** `perf/book/first-page.mjs` also runs on a copy; a nightly Playwright timing `web/e2e/perf/book-first-page.spec.ts` (20 Mbit/s, 40 ms) on the volume copy, < 2 s.
  - **Seed:** the demo BRC meeting with a member's copy and a late change, so "What changed" shows without a live change (E02's gap); one committee type READ_ONLY for the demo.
  - **Journeys:** the lane's book specs re-run.
  - **Docs:**
    - the runbook `docs/runbooks/board-books.md` gets the members' rows, the policy, print and download audits and the honest limits;
    - ASVS rows (V7 idle, V8 members' access, V14 honest controls, V15 limits, V16 audits);
    - the ADR is moved to `docs/adr/<n>-book-viewer-policy.md` with the lead's number, accepted, with its README row; the amendments of 0056, 0062 and 0078 are marked accepted;
    - design "As built" notes;
    - `demo-notes.md`;
    - the manual keyboard and screen-reader pass recorded (overview §5).
- **Tests:** the epic's changed tests and the book e2e specs; `ci/check-adr-index.mjs`.
