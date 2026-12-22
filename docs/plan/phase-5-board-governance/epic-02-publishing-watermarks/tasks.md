# E02 Book publishing and watermarked copies — tasks

Built one after another on the **book** lane (`phase5/book`, worktree `E:/memo-p5-book`), after E01. There is no PR per task: each task commits, pushes the branch and leaves `log/TNN.md`. The API and backend come first. The screen task (T4) changes no contract. The screens are the officers' and are delegated: no owner board. Member-facing screens are listed for E03 in `design.md` (head).

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | The watermark stamper and the book diff (no database) | M | — |
| T2 | Schema, issuing copies and the copy job | L | T1 |
| T3 | The officers' API, notices and the leak suites | L | T2 |
| T4 | The panel: copies, what changed, the words E01 lacked | M | T3 |
| T5 | Close E02 | S | T4 |

---

## T1 — The watermark stamper and the book diff (M)
**Goal:** turn a book file into a person's copy as the spike did (research §2, option A′), and compute what changed between two plans. No database.

**Files:** `book/copy/`:
- `CopyStamper` (header line, diagonal name, change tags, cover line, trailer `/ID`, one content stream per page, rotation-aware);
- `CopyMarks` (the words: name, label, revision, date, code; English in `BookWords`);
- `BookDiff` and `BookChange` (the summary model and its JSON);
- `CopyCode` (8 Crockford base32 characters).

Test sources: `CopyVolumeTest` (`@Tag("volume")`) and `CopyVolumeRun` (forked JVM, as `BookVolumeRun`).

**Acceptance:**
- **Given** E01's acceptance book (3 sections, 12 items, placeholders, an unavailable paper, a rotated page), **when** stamped for "Farida Rahman", revision 3, 20 Dec 2026, code `7F3KQ2QD`:
  - the copy has the same page count and boxes;
  - every page's text is the book's text plus the header line and the name;
  - the page content is unchanged inside `q … Q`;
  - one content stream per page, and no annotation or optional content added;
  - the trailer `/ID` is SHA-256(copy id); no name in the metadata;
  - saved with object streams.
- **Given** a change with items 3 and 9 flagged, **then** their first pages carry the tag, and the cover carries "Changed since your previous version: items 3 and 9".
- **Diff:**
  - **Given** two plans where item 5's paper version changed, item 9 is new, item 7 became a placeholder and item 2 left, **then** the flags are PAPER_REPLACED, ADDED and NOW_PLACEHOLDER, and `removed` = 1, with no text from the old plan.
  - **Given** `from` null, **then** no flags.
- **Volume:** a 1,500-page book (E01's `PaperVolume`): one copy < 15 s on CI, live heap < 128 MiB under `-Xmx384m`; 15 copies, two at a time, recorded.

**Tests:**
- unit: words, code alphabet and length;
- golden render at 100 dpi (header, diagonal, tag, a 90° page), reviewed;
- property (Kotest): random books and names, so that page count, boxes and per-page text equal the book's plus the marks; the overview's special test over 15 names;
- property `BookDiffTest`: summary texts ⊆ the `to` plan, and a diff of a plan with itself is empty;
- `CopyVolumeTest` (nightly `book-volume` job gains this step).

---

## T2 — Schema, issuing copies and the copy job (L)
**Goal:** every reader whose key names a READY book gets one copy of it, made in the background, safely and within budget.

**Files:**
- `db/migration/book/V2__book_copies.sql` (design §4.4) and jOOQ regenerated;
- `book/store/BookCopies`;
- `book/copy/`: `CopyPlanner` (issue, skip, changes), `CopyRuns` (lease, recovery, order, two workers), `CopyBuilder` (gate, spool fetch once per book, still-wanted check, stamp, store, READY), `CopyFilePurposes` (`book.copy`), `CopyJobs` (`book-copy`, `memo.book.copying`);
- `BookCopyReady`;
- hooks: the `book-plan` job calls `issue` after each plan; a `BookReady` listener schedules `issue`;
- the start-up backfill also issues for meetings with READY books.

**Acceptance:**
- **Given** BRC 3/2026's three READY books (E01 fixture), **when** copies are issued and the job runs:
  - each reader has one READY copy of their book with code, SHA-256 and bytes;
  - each book was fetched once (a counter);
  - `book.copy.made` is audited per copy, and `BookCopyReady` is published per copy.
- **When** revision 2 changes only item 5's paper, **then** only the two named members get new copies, with a change flagging item 5 (PAPER_REPLACED). Nobody else gets a copy.
- **When** `director@` withdraws a declaration (key moves to everyone's READY book), **then** a copy of that book is issued without a new compile, with a change NOW_IN_BOOK for item 7.
- **When** a reader's key moves before their copy is made, **then** that copy is SKIPPED, not made (also: the run's still-wanted check).
- **Lease and retries:**
  - a run killed mid-copy is recovered after its lease (attempts 1);
  - two runs at once: one takes the lease;
  - a storage outage → back-off, then FAILED `GAVE_UP`;
  - a cancelled meeting skips its unmade copies.
- The state machine of design §1.3: every allowed and forbidden move, with a stale version.
- **Budget** (`BookVolumeIT`, nightly, SeaweedFS): 15 readers of one 1,500-page view, all copies READY < 120 s after `BookReady`.

**Tests:**
- `BookCopyIT` (the cases above, plus a log scrub for a canary name and title);
- RLS meta-test and cross-tenant tests for `book_copy` and `book_change`;
- migration on an empty and a seeded database;
- arch: payloads carry ids only (`BookCopyReady`, the task data).

---

## T3 — The officers' API, notices and the leak suites (L)
**Goal:** officers see copies, what changed and the missing counts; open copies; ask again. Members are told when their copy is ready (switched off until E03). Every check is server-side.

**Files:**
- `book/api/`: status extended (copies, `copiesState`, `waitingPapers`, `unavailable[]`, `pageCap`, `myCopyId`), `GET …/changes`, `as` extended (copy, versions), `GET …/copies/{copyId}/content` (`BookStreams`), compile resets FAILED copies;
- `BookAccess`: the serving rule for older copies (invariant 6);
- `book/notice/CopyNotices` (on `BookCopyReady`, claim `notified_at`, `memo.book.copy-notices` default false): `NotificationKind.MEETING_BOOK_READY` and `MailTemplate.BOOK_READY` with its template, in the app's `notification.kind.*` message (en and ar);
- contract and web client regenerated;
- matrix `backend/src/test/resources/authz/p5-e02-book-copies.yaml`;
- `PaperSurfaceRegistry`: the COPY surface.

**Acceptance:**
- **Status:**
  - **Given** the secretary, **when** copies are being made, **then** the status shows `copies.ready` < `copies.wanted`, and READY when done.
  - **Given** a WAITING book, **then** `waitingPapers` is the number of papers whose rendition is pending.
  - **Given** an unavailable paper, **then** its title is listed for an officer who may read it, and the count only otherwise.
  - `pageCap` is the tenant's.
- **What changed:** **When** they ask for revision 2's changes, **then**:
  - one group (2 readers) with item 5 PAPER_REPLACED and its title;
  - everyone else counted as unchanged;
  - a recused secretary gets counts only.
- **Opening copies:** **When** they open `director@`'s copy, **then** it streams with ranges, carries "Demo Director" in its text, and `book.copy.opened` is audited with the owner.
- **Older copies:**
  - **Given** a copy older than the current one, within the caller's view, **then** it is listed in `versions` and opens.
  - **Given** a later declaration on an item in it, **then** it is not listed for that person and is 404.
- **Who:** members, guests, `forum.read`, outsiders and another tenant get 404 on every endpoint.
- **Compile again:** **Given** a FAILED copy, **when** the secretary posts compile, **then** 202 and the copy is PENDING.
- **Notices:**
  - **With `copy-notices` on, given** a READY copy, **then** its owner gets one `MEETING_BOOK_READY` (no title in the subject or body), even when the job is retried.
  - Members with unchanged books get none.
  - **With it off, then** none.

**Tests:**
- `BookCopyApiIT` (the cases above, and the response-time budgets);
- matrix (every cell of design §4.1);
- `PaperLeakIT` and `RecusalLeakIT` COPY probes: canaries in titles and paper text absent from other views' copies, changes, versions and `book.copy.*` audit details; a recused probe's older copy never served;
- `CopyNoticesIT` (mail body and subject scrubbed);
- contract drift; `AuditActionCoverageTest`; `EventPayloadRulesTest`.

---

## T4 — The panel: copies, what changed, the words E01 lacked (M)
**Goal:** officers see the copies' progress, what changed in a revision, the waiting count, unavailable titles and the page cap, and open copies (design §6). No contract change.

**Files:**
- `web/src/features/meetings/page/BookPanel.tsx`, `book.ts` (polling while copies are made), `book-messages.ts`;
- a `BookChanges` disclosure;
- `DocViewer`'s book use ("Copy for {name}");
- `ar.json` by hand, then `pnpm --filter web i18n`;
- the nightly `e2e/visual/book.spec.ts` and `e2e/pseudo/book-panel.spec.ts` extended (new baselines rendered in the Playwright container, as E01 T6).

**Acceptance:**
- **Given** a published meeting, **when** the secretary opens the Agenda tab, **then**:
  - the panel shows "Making copies… n of 15" with an announced progress bar;
  - it turns to "15 copies made…" without a reload.
- **Given** revision 2, **then** "What changed in revision 2" lists the group and its lines; a recused secretary sees counts only.
- **Given** WAITING, **then** "Waiting for 2 papers to finish converting".
- **Given** an unavailable paper the officer may read, **then** its title is shown.
- **Given** `TOO_MANY_PAGES`, **then** the cap's number is shown.
- **When** they open someone's book with a READY copy, **then** the viewer says "Copy for Demo Director" and page 1 shows the name.
- **Given** a member, **then** no panel shows.

**Tests:**
- Vitest and Testing Library per new state, and axe;
- e2e `web/e2e/smoke/book/e02-t4-book-copies.spec.ts`: publish, copies made, open a copy (name on page 1), revision 2 with what changed, a member sees no panel; 390 px in Arabic;
- the visual and pseudo specs (nightly).

---

## T5 — Close E02 (S)
- ADR-0078 accepted with its "As built" notes; its amendments of ADR-0062 and ADR-0075 marked accepted; the index row accepted. `ci/check-adr-index.mjs` needs 0076 and 0077, which come from the other lanes (see `log/plan.md`).
- ASVS rows for E02 (threat model: V2, V8, V14, V15, V16).
- Runbook `docs/runbooks/board-books.md` gains a "Copies" section:
  - states and failures, "Compile again", `memo.book.copying` and `memo.book.copy-notices`;
  - storage per copy and how to size it;
  - finding a copy by its code (the audit);
  - what the watermark does and does not prevent.
- The nightly numbers (one copy, 15 copies with SeaweedFS, heap, storage per copy) recorded in `log/T05.md`; ADR-0078 updated with them.
- Demo notes for E10: publish, show the copies and a copy's mark, make a late change and show what changed.
- The lane's changed tests and the book e2e specs (E01 T5, E02 T4) run green locally.
