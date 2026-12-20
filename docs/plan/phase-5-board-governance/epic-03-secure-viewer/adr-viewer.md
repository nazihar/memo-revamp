---
status: proposed
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead reviews the plan
---

# ADR-VIEWER (number at merge) — The book viewer: print and download by committee-type policy, server-side search, idle close, one open audit

> Draft kept in the epic folder until the lead assigns a number (the next free after 0079). T7 moves it to `docs/adr/<n>-book-viewer-policy.md` and adds its row to `docs/adr/README.md`.

## Context and problem statement
Phase 5 E03 lets members read their watermarked copies (ADR-0078) in the web viewer. The owner chose a print and download policy per committee type, default "print the member's copy, no download" (overview Q3). Books run to 1,500 pages (page 1 in under 2 s, NFR P2), must be searchable, and must not be left open on an unattended screen. No browser can stop a reader from keeping what they see (research §3). Research: `phase-5-board-governance/epic-03-secure-viewer/research.md`.

## Decision drivers
- Honest controls: deterrence, attribution and audit rather than claimed prevention.
- Accessibility: the text layer and screen readers keep working (`AGENTS.md §3.7`).
- Least privilege after late changes (ADR-0075, ADR-0062).
- No new dependency; the strict CSP unchanged.

## Considered options
- **Viewing:**
  - (V1) PDF.js range loading of the copy;
  - (V2) page images rendered on the server.
- **Printing:**
  - (P1) the viewer draws the chosen pages to images and prints them;
  - (P2) the browser's PDF viewer in a frame;
  - (P3) a server-made print file.
- **Search:**
  - (S1) on the server over the book's text file;
  - (S2) the text file in the browser;
  - (S3) PDF.js text of every page.
- **Where the policy lives:**
  - (L1) the committee type version, pinned per meeting;
  - (L2) an organisation setting;
  - (L3) per book.

## Decision outcome
Chosen: V1, P1, S1, L1.
- **Policy:** `forum_type_version.book = {members: READ_ONLY | PRINT | PRINT_AND_DOWNLOAD, idleMinutes: 5–60}`, reviewed with the type (maker-checker, ADR-0056). Defaults: PRINT and 15. The meeting reads its pinned version.
- **Print and download only on the reader's own current copy.** Earlier versions, and an officer's preview of someone else's copy, are read-only.
- **Print:**
  - the server records it first (`book.copy.printed` with copy, code and range; at most 300 pages per print);
  - the viewer draws those pages of the watermarked copy to 150 dpi images and calls the browser's print.
  - When printing is not allowed, the viewer's print stylesheet prints a notice instead of the book.
- **Download:** the copy as an attachment, audited on every download (`book.copy.downloaded`).
- **Search:**
  - on the server, over the copy's book text, at most 100 hits;
  - not audited (the open is), and the query is never logged.
- **Idle:**
  - the viewer closes the book (destroys the document and clears what it drew) after the policy's minutes without input, never longer than the session's idle limit.
  - The session's idle and absolute limits (ADR-0023) remain the real boundary.
- **Open audit:** one `book.copy.opened` per copy and session (ADR-0078, unchanged).
- **Stated honestly** in the screen and the runbook:
  - screenshots, photos, the browser's "print to PDF" when printing is allowed, and the file bytes a browser receives while reading cannot be stopped;
  - the name on every page and the audit are the controls.

### Consequences
- Good:
  - no new dependency;
  - page 1 within budget as measured;
  - accessible text;
  - prints and downloads attributable by copy code;
  - one policy per committee type, reviewed.
- Bad:
  - printing is raster, slow for big ranges, and capped at 300 pages a time;
  - each search decrypts the text file (no content cache by rule);
  - a technical member can rebuild the PDF from the network log even under READ_ONLY, so it remains attributable but is not prevented.
- Follow-ups:
  - E04 anchors annotations to the copy's pages;
  - E07 opens the book at the current item;
  - 6b downloads copies for offline reading under the same policy.

### Confirmation
- `MemberBookApiIT` (every matrix cell, late declaration, policy refusals, audit);
- `BookSearchIT` (hits, limits, no query in logs);
- the BOOK surface of `PaperLeakIT` and `RecusalLeakIT` extended to the members' endpoints;
- `ForumTypeBookPolicyIT`;
- the matrix `p5-e03-book-viewer.yaml`;
- Vitest for idle close and the print stylesheet;
- e2e specs per screen task;
- the nightly P2 timing.

## More information
- Related: ADR-0023, ADR-0029, ADR-0056 (amended), ADR-0062 (amended), ADR-0075, ADR-0078 (amended).
