# E02 Book publishing and watermarked copies — design

> Step 3 of `AGENTS.md §5`. Decision: ADR-0078 (accepted at the close of E02, with its "As built" notes). Research: `research.md`. This builds on E01 as built (`epic-01-book-compiler/design.md`, ADR-0075): books keyed by plan, shared by members with the same view, `BookReady`, `BookPlanner.readers`/`keyOf`, `GeneratedFiles`, and the compile job's lease, spool, gate and retries.

**Out of scope:**
- **Members opening books or copies.** The member's viewer and endpoints are E03, whose boards the owner reviews first. Every E02 endpoint is for officers; members get 404 as in E01.
- Print and download (E03, by policy, overview §9 Q3).
- "What changed" marks in the viewer (E03, from the data E02 stores).
- Offline download (6b).
- Deleting anything: retention is acted on in Phase 7.

**For E03's boards** (member-facing screens E02 needs but does not build):
- "Your board book" on the meeting page: the current version, "unchanged since revision n", and "being prepared";
- the list of the member's older versions;
- the "what changed" summary in the member's words;
- where the notice's link lands.

## 1. Domain model

### 1.1 Terms
- **Book version** (what people see): the revision a book was first built for, as its cover says (`book.built_for_revision`). The meeting's versions are its published revisions. A person's versions are the books they were issued.
- **Copy:** one person's watermarked file of one READY book. It is made once, in the background, and is immutable once READY. One per `(user, book)`.
- **Issue:** making a copy for someone whose current key points to a READY book they have no copy of. Triggers:
  - a publication;
  - a late change;
  - a declaration, membership or clearance change after publication;
  - someone newly in the audience.
- **Change:** what differs between two books' plans, `from` (the person's previous copy's book, null for a first copy) → `to`. It is computed once per pair and shared by everyone who made that move.
- **Watermark** (ADR-0078), on every page of a copy:
  - a header line: "{name} · {committee label} · Revision {n} · {issue date} · Copy {code}";
  - the name across the page body at 15 % grey.
  - Both are drawn as text into the page's single content stream.
  - The first page of each changed item (from the change) gets a tag "Changed in this version" or "New in this version". The cover gets a line "Changed since your previous version: items 3, 5 and 9" (numbers only).
  - The copy's id is in the trailer `/ID`.
  - No page is added or moved, so a copy's pages are its book's pages (entries, text and E04's anchors hold).
  - **As built (T1):**
    - The header is centred at the head of the page in grey 7 pt; the tag and the cover line are under it in bold 8 pt, in a dark orange. Lines too wide for the page are made smaller (down to 5 pt), then wrapped.
    - The name runs from lower left to upper right of the visible area, sized to 60 % of its diagonal (12–96 pt), in black at 15 % opacity (an ExtGState), so the content under it shows through.
    - "New in this version" is for an ADDED line; every other flag (NOW_IN_BOOK included) is "Changed in this version". A changed line with no page (an item without papers) has no tag; the cover line still lists it.
    - The cover line also says "the meeting's details" when `details` is set and "n items no longer in your book" when `removed` > 0, the parts apart by semicolons. With nothing to say there is no line.
    - The header's date is "20 Dec 2026"; the code is printed as its 8 characters, unbroken, so the printed text matches the audit.
    - A character Noto Sans cannot draw shows as "?" (as E01's foot). Names in Arabic or Bengali script would print as question marks; the code still identifies the copy (`log/T01.md`, for the lead).

### 1.2 Invariants
1. **A copy is its book plus marks.** Same page count and boxes; the book's page content unchanged inside `q … Q`. (Checked by a property test: same pages, and every page's text is the book's text plus the mark's lines.)
2. **The watermark is right:** every page carries the copy owner's name, the book's revision, the issue date and the copy code (the overview's special test: every page, every member).
3. **At most one copy per `(tenant, user, book)`.** A READY copy's file, hash, code and change never change (trigger). No DELETE grant.
4. **A copy is made only for a person whose key now is the book's key** (checked again in the run, just before stamping; otherwise the copy is SKIPPED).
5. **A change's texts come only from the `to` plan.** From the `from` plan only counts and old item numbers are used. So a summary never shows more than the reader's current view (ADR-0061, ADR-0062).
6. **Serving rule** (for officers now and E03 later; amends ADR-0075 invariant 3): a person's current copy is the copy of the book their key gives now. An older copy is served to them only if its book is within their view now (`BookAccess.within`). After a late declaration, an older copy holding that item is never served.
7. Ids, counts, hashes and codes only in logs, task payloads and audit details. **Never the name** (the copy row has the user id; the name is drawn, not stored).

### 1.3 Copy states

```mermaid
stateDiagram-v2
  [*] --> PENDING: issued (key → READY book, no copy)
  PENDING --> MAKING: a run takes it (guarded update)
  MAKING --> READY: stored; change, code and hash written
  MAKING --> PENDING: transient (storage, lease lost); attempts + 1
  MAKING --> FAILED: permanent (TIME_LIMIT, SPOOL_FULL) or attempts > 5 (GAVE_UP)
  FAILED --> PENDING: an officer asks again (Compile again)
  PENDING --> SKIPPED: no longer wanted (key moved on, left the audience, meeting cancelled)
  FAILED --> SKIPPED
  SKIPPED --> PENDING: wanted again
  READY --> [*]
```

- **Forbidden:** READY to anything; MAKING to SKIPPED; PENDING to READY. Each move is a guarded update on `(id, state, version)`, as E01.

### 1.4 ERD

```mermaid
erDiagram
  book ||--o{ book_copy : "copies"
  book_change ||--o{ book_copy : "explains"
  book ||--o{ book_change : "to"
  book_meeting ||--o{ book_copy : ""
  book_copy {
    uuid id PK
    uuid tenant_id
    uuid meeting_id
    uuid book_id
    uuid user_id
    uuid change_id "null for a first copy"
    int issued_for_revision "latest revision when issued"
    text state
    int attempts
    text error
    text code "8 chars, unique per tenant"
    uuid file_id
    uuid file_version_id
    text sha256
    bigint bytes
    timestamptz issued_at
    timestamptz made_at
    timestamptz notified_at
    bigint version
  }
  book_change {
    uuid id PK
    uuid tenant_id
    uuid meeting_id
    uuid from_book_id "null: first version"
    uuid to_book_id
    jsonb summary "items: number, flags; removed count"
    int items_changed
  }
```

- **`book_meeting` gains** `copy_seq`, `copy_lease_until` and `copy_lease_holder`. These are a second lease, so copies and compiles of one meeting run side by side.
- **`summary`** has one entry per changed line of the `to` plan: `{itemId, number, flags[]}`. The flags are ADDED, NOW_IN_BOOK, NOW_PLACEHOLDER, RETITLED, MOVED (`oldNumber`), PAPER_ADDED, PAPER_REPLACED and PAPER_REMOVED (a count). The summary also has `removed` (a count of lines gone) and `details` (true when the cover's date, time or place changed). Titles are read from the `to` plan when shown, never stored twice.
- **As built (T2):** `book_copy` also has `started_at` (the last attempt's start; the backoff counts from it, as E01's books). `code` is drawn when a copy is first made (PENDING → MAKING) and kept by its later attempts, so it is null on an unmade copy; the guard refuses a change of a drawn code. `change_id`, `issued_for_revision` and `issued_at` may change, but only on SKIPPED → PENDING: a copy wanted anew gets the change from the reader's latest READY copy then, which may differ from the first issue's. `book_change` also has `created_at`, and no row is written for a first copy (`change_id` null).

## 2. Modules and events
- **All in `book`.** New packages: `copy` (`CopyStamper`, `BookDiff`, `CopyPlanner`, `CopyRuns`, `CopyBuilder`, `CopyFilePurposes`) and `notice`.
- **Depends on** E01's modules plus:
  - `common.context.ActorNames`, for the names to draw;
  - `notification`, for the notice;
  - `forum`, which it already depends on through `meeting`; nothing new there.
- **Consumed:**
  - `BookReady` (its own): issue copies for the readers of that key.
  - **After every plan** (`book-plan` job): issue and skip. This catches moves to an existing READY book, such as a withdrawn declaration or a new member with everyone's view, where no `BookReady` fires.
- **Published:** `BookCopyReady(tenantId, meetingId, copyId, userId, bookId)`, in the READY transaction. The notice listens, and later 6b's sync.
- **New file purpose** `book.copy`: generated, PDF, 2 GiB, 5,000 pages, `mayRead = false`, ORDINARY, reads audited, stored through `GeneratedFiles` with the idempotency key `book-copy:{copyId}:a{attempts}`.
- **Task payloads:** `book-copy(tenantId, meetingId, copySeq)`, ids only.
- **As built (T2):** the `BookReady` listener schedules a second small job, `book-copy-issue(tenantId, meetingId)`, instance `{meetingId}:{bookId}` (the start-up backfill uses `{meetingId}:backfill`), which runs `CopyPlanner.issue` in its own tenant transaction. The `book-plan` job calls `issue` in its transaction after every plan.

## 3. Issuing and making copies

### 3.1 `CopyPlanner.issue(meetingId)`, in the tenant transaction of the plan job or the `BookReady` listener
1. Lock `book_meeting`, as the planner does.
2. Read `BookPlanner.readers(meetingId)` (key → users) and the READY books by key.
3. For each reader whose key has a READY book, with no copy of it:
   - insert a PENDING copy (`ON CONFLICT DO NOTHING`), or revive their SKIPPED one;
   - `from` is the book of their latest READY copy in this meeting;
   - find or insert the `book_change(from, to)` (diff of the two stored plans, §3.3).
4. Mark PENDING and FAILED copies whose `(user, book)` is no longer wanted as SKIPPED.
5. If anything changed, bump `copy_seq`, schedule `book-copy` (`{meetingId}:{copySeq}`) and audit `book.copies.issued` (copies new, revived, skipped).
- A cancelled meeting skips every unmade copy.
- `memo.book.copying=false` turns scheduling off, as E01's switches do (`IntegrationTest`).
- **As built (T2):**
  - `issue` reads nothing more when the meeting has no READY book and no unmade copy (no lock taken), so a plan before the first compile costs nothing extra.
  - `from` is the book of the reader's READY copy with the latest `made_at`, other than the new book. Copies are inserted in one multi-row statement (`ON CONFLICT DO NOTHING`).
  - A FAILED copy still wanted stays FAILED until an officer asks again (T3); a SKIPPED one wanted again is revived with a fresh change.
  - The start-up backfill issues for open published meetings with a READY book, and asks for a copy run for meetings with copies PENDING or MAKING.

### 3.2 `book-copy(meetingId, copySeq)`: E01's run pattern
- **Lease and recovery:** take the copy lease (5 min, renewed after each copy), or come back in 30 s. An older `copySeq` ends at once. Copies left MAKING by a dead run go back to PENDING with attempts + 1.
- **Order:** the officers' copies first (the secretary checks one), then by book.
- **Fetch once:** each book's file is fetched once per run into the run's spool (`BookSpool`; 2 GiB cap, deleted at the end).
- **Two workers** take copies from one queue, under a per-node copy gate of 2 (separate from compile's, about 35 MB of heap each).
- **Per copy:**
  1. check that the copy is still wanted (invariant 4);
  2. names from `ActorNames` (cleaned to Noto Sans, as `PageStamper`; a missing glyph shows as "?");
  3. stamp the copy (§3.4);
  4. store it (`GeneratedFiles`);
  5. in one transaction: the guarded MAKING → READY with the code, hash and bytes, `BookCopyReady`, and the audit `book.copy.made`.
- **Limits:** 5 min per copy (`TIME_LIMIT`), the spool cap (`SPOOL_FULL`).
- **Retries:** transient errors back off 1, 2, 4, 8 and 16 min; after five retries the copy is FAILED `GAVE_UP` (E01's policy, shared code where it fits).
- **Copy code:** 8 Crockford base32 characters from a random value, unique per tenant (retry on a clash). It is printed, audited and indexed, to find a leaked copy.
- **As built (T2):**
  - The run (`CopyRuns`) recovers MAKING copies once, then loops: it reads the PENDING copies of READY books it has not tried yet, makes them two at a time (`Workers`, shared with E01's compile run), and reads again, so copies issued while it runs (one issue per book made READY) are made by the same run. It stops when nothing new is PENDING or a copy asks to wait (backoff, or `BUSY` when the node's copy gate stays full for 60 s).
  - The still-wanted check (`CopyBuilder`) is: the reader is still among `BookSources.readers` and `BookPlanner.keyOf` is still the book's key. Otherwise the PENDING copy becomes SKIPPED before it is started (MAKING → SKIPPED is forbidden).
  - The book is fetched through the same `PaperFetcher` seam as papers (`RenditionFetcher`: the book file is a PDF version), once per book and run (a `Lazy` per book; a failed fetch is tried again by the next copy of it). The book's parts and its cover's label and zone are read once with it.
  - The issue date printed is `issued_at` in the meeting's zone (the plan's cover). The name is `ActorNames` (the display name), read by user id in the copy's own attempt.
  - The lease is renewed after each copy; a lost renewal or READY write stops the run (`LeaseLost`).
  - Metrics: `memo.book.copies.fetched` (books fetched by copy runs) and `memo.book.copy.bytes` (a distribution summary of each copy's size).
  - `book.copy.made` and `book.copy.failed` are audited on object type `book_copy`, with the copy id, meeting id and §4.2's details.

### 3.3 `BookDiff(from: BookPlan?, to: BookPlan)` (pure)
- Lines are matched by `itemId`, papers by `paperId`:
  - a paper whose `fileVersionId` differs → PAPER_REPLACED;
  - a line that was a placeholder and is now an item → NOW_IN_BOOK, and the reverse → NOW_PLACEHOLDER;
  - a number that differs → MOVED;
  - a title that differs → RETITLED (only when both titles are visible);
  - the cover's `startsAt`, `endsAt`, `zone`, `mode` or `place` differ → `details`.
- `from` null: no flags (a first version).
- Lines only in `from` count in `removed`, never named.
- **As built (T1):** `BookDiff.of(from, to)` gives a `BookChange`; its `json()` is the stored summary, keys sorted: `{"details":false,"items":[{"flags":["PAPER_REPLACED"],"item":"<id>","number":"5"}],"removed":1}`, with `oldNumber` (MOVED) and `papersRemoved` (PAPER_REMOVED) when set. `BookChange.parse` reads it back; `itemsChanged` is the column. A placeholder going from hidden to titled (or back) is not flagged, as RETITLED needs both titles.

### 3.4 `CopyStamper` (one pass per page)
- Wrap the page's content in `q … Q`, append the marks and write one Flate stream (spike A′).
- The font is subset once per copy. The marks are upright on rotated pages (E01's `foot` matrix, at the head).
- The tags go on the `firstPage` of each changed line's entries; the cover line goes on page 1.
- Trailer `/ID` = SHA-256(copy id); info title = the book's label; no name in the metadata.
- Saved with object streams.
- **As built (T1):**
  - `CopyStamper(limit = 5 min).stamp(book, out, copyId, CopyMarks, CopyChanges)` returns the pages and bytes; past the limit it throws E01's `BookLimitExceeded(TIME_LIMIT)`. The SHA-256 is the stored version's (`GeneratedFiles`), as for books.
  - A page's one stream is `q\n`, each of the book's streams followed by `\n`, `Q\n`, then the marks' operators. The marks' font and ExtGState are added to the page's resources (shared resource dictionaries get them once). Nothing else on the page changes.
  - `/ID` is two copies of SHA-256 over the copy id's string form in UTF-8 (`printf %s <id> | sha256sum`). The document information holds the title only; the catalog is the book's.
  - `CopyChanges.of(change, entries)` turns a `BookChange` and the book's `book_entry` rows into the tags (by first page) and the cover line.
  - The copy's text is the book's, then the marks (header, tag, cover line, name). Books are untagged (E01), so readers read the marks after each page's content; nothing marks them as artifacts (see research §2 on removal).
  - Measured (`log/T01.md`): one copy of the 1,531-page volume book in 6–7 s with a live heap of about 45 MiB, the copy the book's size; 15 copies two at a time in 39–49 s on this shared machine.

## 4. API (officers only; members 404 as in E01)
Base `/api/v1/meetings/{meetingId}/book`. The officer and ⊆-own-view rules are E01's `BookAccess`.

| Endpoint | Who | Answer |
|---|---|---|
| `GET …/book` (extended) | As E01 | Adds `copies {wanted, ready, making, pending, failed}` overall and per book; `copiesState` (NONE, MAKING, READY, PARTLY_FAILED); `waitingPapers` (count); `unavailable[] {paperId, title?}` (title only when the officer may read the paper); `pageCap`; `myCopyId`. Still < 150 ms |
| `GET …/book/changes?revision=n` | Officers | `{revision, newVersionFor (people), unchanged (people), groups[] {toBookId, fromBookId?, readers, items[] {number, title?, flags}, removed, details}}`. Titles only when the `to` book is within the caller's view (`mayOpen`); otherwise numbers and counts. A recused officer gets counts only. 404 for an unknown revision. < 150 ms |
| `GET …/book/as/{userId}` (extended) | As E01 | Adds `copy {copyId, state, code}` (their current copy) and `versions[] {copyId, revision, issuedAt}` (older copies within the caller's view) |
| `GET …/book/copies/{copyId}/content` | Officers. Their own copy when within their view; someone's only when the caller is not recused and the copy's book is within their view | The PDF through `FileServing` (ranges). Audit `book.copy.opened` (copy, owner) once per session. 404 otherwise |
| `POST …/book/compile` (extended) | As E01 | Also puts FAILED wanted copies back to PENDING. `NOTHING_TO_COMPILE` only when neither books nor copies were reset |

- Opening in the panel: "Open the book" opens the officer's own copy once READY, otherwise E01's book. "See someone's book" opens their copy once READY, otherwise their book with "Their copy is being made".
- Contract regenerated (`updateContract`, `generate:api`).
- **As built (T3):**
  - **Status.** `copies {wanted, ready, making, pending, failed}` counts one copy per reader whose key names a READY book now; a copy not issued yet, or SKIPPED and wanted again, counts as pending. Each READY book has its own `copies` (absent before READY). `copiesState` is NONE without a READY book, MAKING while any copy is pending or making, PARTLY_FAILED once only FAILED ones are left, else READY. `myCopyId` is the caller's own copy of their book now, only once it is READY.
  - **E01's gaps.** `waitingPapers` counts each paper of the WAITING books whose PDF rendition is still pending (`BookBuilder.fetcher.waiting`, the seam the compile run uses). `unavailablePapers` counts each paper the READY books show as "could not be included" once (their `book_entry` rows of kind UNAVAILABLE); `unavailable[] {paperId, title}` lists only those the caller may read (`Visibility.papers`), so a paper they may not read is not even named by id. `pageCap` is `BookLimits.capOf(book.pages.max)`, the compile run's rule.
  - **Changes.** A revision's changes are the copies issued for it (`issued_for_revision = n`, not SKIPPED), grouped by their change (or, for first copies, by their book, with no `fromBookId` and no lines). `newVersionFor` counts the people among them; `unchanged` the meeting's readers now who are not. A group gives `itemsChanged` always and its lines (`number`, `oldNumber`, `title`, `flags`, `papersRemoved`) unless the caller is recused (`countsOnly`); titles only when the new book is within the caller's view. A revision not published (0 included) is 404.
  - **"As".** `copy {copyId, state, code}` is the copy of their book now (any state but absent until issued). `versions[]` are their other READY copies that the serving rule lets the caller open (the owner's view now and the caller's, `BookAccess.servesCopy`), newest first; `revision` is the book's `built_for_revision`, as printed on it.
  - **Copy content.** 404 unless READY and served by `BookAccess.servesCopy`: the copy's book within its owner's view now (`BookSources.viewOf`) and within the caller's own view; someone else's only to a caller recused from no item. `book.copy.opened` is audited by `FileServing` once per open (not per range request), on object type `book_copy`, with the meeting, book, owner and code.
  - **Compile again** puts the FAILED copies still wanted (the copy of the READY book their key names) back to PENDING with attempts 0, bumps `copy_seq` and asks for a copy run; `book.compile.requested` gains `copiesReset`.

### 4.1 Authorisation matrix (new and changed cells)
| Caller | status (copies) | changes | as (copy, versions) | copy content: own | copy content: someone's | compile (copies) |
|---|---|---|---|---|---|---|
| Secretary in office | ✓ | ✓ titles within view | ✓ | ✓ | ✓ if ⊆ own view | ✓ |
| Secretary recused from an item | ✓ (no `readerIds`) | counts only | 403 `RECUSED` | ✓ if ⊆ own view | 404 | ✓ |
| Chair (vice-chair without a chair) | ✓ | ✓ | ✓ | ✓ | ✓ if ⊆ own view | 403 |
| `forums.manage` | ✓ | ✓ | ✓ | (none of their own unless a reader) | ✓ if ⊆ own view | ✓ |
| Member, guest, item attendee, `forum.read`, outsider, another tenant | 404 | 404 | 404 | 404 | 404 | 404 |

### 4.2 Audit events (ids, counts, hashes, codes)
- `book.copies.issued`: meeting, copy sequence, new, revived, skipped.
- `book.copy.made`: copy, book, user id, code, pages, bytes, SHA-256, ms, attempts.
- `book.copy.failed`: copy, code (error), attempts.
- `book.copy.opened`: the document-open, with copy, owner, code and the `file.opened` context.
- `book.compile.requested`: gains `copiesReset`.

### 4.3 Notices
- **Kind `MEETING_BOOK_READY`** (category WORKFLOW): in the app and by email.
  - Parameters `committee`, `date`, `organisation`, `link`, and `revision` in the app. Never a title (ADR-0030).
  - Mail template "Your board book is ready", with the same rule.
- **Sent once per copy** to its owner on `BookCopyReady`, claimed by `notified_at` (a retried job tells nobody twice).
- **Not sent:**
  - for a copy SKIPPED before it was made;
  - to the publisher;
  - to someone no longer in the audience;
  - **while `memo.book.copy-notices` is false, the default until E03** (members cannot open a book before E03's viewer; `log/plan.md` Q2).
- Members whose book did not change get no copy and no notice. The agenda's own notices (ADR-0060) are unchanged.
- **As built (T3):** `book/notice/CopyNotices` listens to `BookCopyReady` in the READY transaction (as the house's other in-transaction listeners). It reads the copy, skips the publisher of the meeting's latest revision (`BookSources.publications`, new in the meeting module) and anyone no longer among `BookSources.readers`, then claims `notified_at` (an update from null, `version + 1`, which the guard allows once on a READY copy) and notifies. Parameters `committee` and `date` come from the book's cover, `revision` is its `built_for_revision`, the link is `/meetings/{id}` (E03 decides where it lands). `memo.book.copy-notices` sets `CopyNotices.enabled` at start (default false). The web renders the kind as "Your board book for {committee} on {date} is ready, revision {n}, marked with your name"; the mail is `BOOK_READY` ("Your board book is ready").

### 4.4 RLS and migrations
- **`book/V2__book_copies.sql`** (per-module Flyway; expand only):
  - `book_copy` and `book_change`, each with `tenant_id` first, composite foreign keys, and RLS ENABLE + FORCE with E01's policy;
  - the three `book_meeting` columns, with their UPDATE grant.
- **Grants:**
  - `book_copy`: UPDATE only on `state`, `attempts`, `error`, `code`, `file_*`, `sha256`, `bytes`, `made_at`, `notified_at` and `version`; trigger `book_copy_guard` (§1.3, READY frozen except `notified_at` once);
  - `book_change`: insert-only;
  - no DELETE anywhere.
  - **As built (T2):** the `book_copy` grant also names `started_at`, `change_id`, `issued_for_revision` and `issued_at` (the guard lets the last three change only on SKIPPED → PENDING); `book_meeting` gains UPDATE on its three copy columns. A READY copy may change only `notified_at` (from null, once) and its version.
- **Indexes:**
  - `book_copy (tenant_id, user_id, book_id)` unique;
  - `(tenant_id, meeting_id, state)`;
  - `(tenant_id, code)` unique;
  - `(tenant_id, book_id)`;
  - `book_change (tenant_id, meeting_id, from_book_id, to_book_id)` unique with `NULLS NOT DISTINCT`;
  - a foreign-key index each.

## 5. Performance budgets
| What | Budget | How |
|---|---|---|
| `issue` for 60 readers | < 150 ms | Reuses `readers` (E01: p95 130 ms for a re-plan at 60 views), then one set-based insert |
| One copy, 1,500 pages | < 15 s (spike: ≈ 5 s) | Stamped from the spool, file-backed, heap < 128 MiB (`CopyVolumeTest`, forked `-Xmx384m`) |
| 15 copies of one 1,500-page view READY after `BookReady` | < 120 s (spike: 28 s without storage) | `BookVolumeIT` with SeaweedFS, nightly |
| Storage per copy | ≤ 1.1 × its book | Recorded in `book.copy.made`; metric `memo.book.copy.bytes` |
| `GET …/book` with copies | < 150 ms | One grouped count over `book_copy (tenant_id, meeting_id, state)` |
| `GET …/book/changes` | < 150 ms | The revision's copies joined to their changes; the `to` plans read once |
| Copy content, first byte | < 100 ms | As E01 |

- **Measured at the close (E10 T2; nightly run 50991474884, `book-volume`; CI run 50991401207 for `BookCopyIT`; `epic-10-close-out/log/T02.md`):** one copy of 1,531 pages **3.3 s**, live heap **47 MiB** (budgets 15 s and 128 MiB); 15 copies two at a time 21.9 s (slowest 4.6 s); with SeaweedFS, **15 copies READY 36.7 s** after the book (budget 120 s), each about **1.0×** its book (budget 1.1×); page 1 of a copy in PDF.js 6 requests, 423 KB. `issue` for 63 readers **89 and 106 ms** the first time on the two CI runs (budget 150 ms), p95 17–19 ms after. All met.

- **As built (T2):** `BookVolumeIT` locally: 15 copies of a 1,507-page view READY 54.8 s after the book (each 5.8–8.9 s, 1.00× the book's size), on a machine shared with two other builders (`log/T02.md`).
- **As built (T5):** the nightly steps run again locally at the close (`log/T05.md`): one copy of 1,531 pages 5.8 s with 45 MiB of live heap, 1.000× the book; 15 copies two at a time 33.6 s (slowest 7.4 s); with SeaweedFS, 15 copies READY 42.2 s after the book (each 3.7–8.4 s, 0.998× its size). `issue` for 63 readers (`BookCopyIT`): one insert, 26 statements, 200 ms the first time (one sample, over the 150 ms budget) and 56 ms p95 for every later issue (held to twice the budget, as the suite's other checks).

## 6. Screens (officers; delegated, no owner board)
All on E01's "Board book" panel (`BookPanel.tsx`); no new route. Keep it small:
- **Copies line** under the book's state, once a book is READY:
  - while making: "Making copies… 9 of 15" with a progress bar (polling 2 s, as compiling);
  - when done: "15 copies made, each marked with its reader's name";
  - on failure: "1 copy could not be made", with Compile again for those who may.
- **"What changed in revision n"** for revision > 1: a disclosure in the panel.
  - "New version for 4 people · 11 unchanged";
  - per group, its readers' count and the changed lines ("Item 5 · Paper replaced", "Item 9 · New"), with titles where the status allows, and "2 items no longer in the book".
- **E01's missing words:**
  - "Waiting for 2 papers to finish converting";
  - "1 paper could not be included: {title}" (or the count alone);
  - "The book is longer than the organisation's limit of 3,000 pages".
- **Opening:**
  - "Open the book" and "See someone's book" open the copy when READY (§4);
  - the viewer's title bar says "Copy for {name}" when previewing someone's copy.
- en and ar messages; polite announcements; 44 px targets on phones; the nightly visual and pseudo specs extended.
- **As built (T4):**
  - **Copies line** (`BookPanel.Copies`), once the book is READY or partly failed and `copiesState` is not NONE: "Making copies… 4 of 7" with a bar named "Copies made" (screen readers hear "Making the readers' copies: 50% done", by quarters, as the compile), then "7 copies made, each marked with its reader's name". The status is asked again every 2 s while `copiesState` is MAKING (`pollEvery(state, copiesState)`). PARTLY_FAILED says "1 copy could not be made." beside Compile again (for those who may), even when every book is READY.
  - **The officer's own copy:** while it is being made, "Your copy is being made. Until it is, Open the book opens the book without your name." Open the book opens `?copy={myCopyId}` once set ("Board book · {meeting} · your copy"), otherwise E01's `?book=` titled "Board book · {meeting} · not marked with a name" (also for `forums.manage` without a seat).
  - **See someone's book:** `getBookAs` is asked as in E01; their READY copy opens ("Copy for {name} · {meeting}"), else their book "as" them ("… · as {name} · their copy is not made yet"). The title changes once the answer is known.
  - **What changed in revision n** (n > 1, the book ready): a native `<details>` with a chevron, read only once opened (`useBookChanges`, keyed by the revision). "New version for 3 people · 4 unchanged"; per group "2 people: 2 items changed" (or "1 person: their first copy"), then "Item 5 · Term loan, Delta Textiles: paper replaced", "Item 9: new", "Item 7: moved from item 6 and 2 papers removed", "1 item no longer in the book" and "The meeting's date, time, place or mode changed.". A recused officer: "You declared an interest in an item of this meeting, so only the numbers are shown." and the group counts.
  - **E01's words:** "Waiting for 2 papers to finish converting…" (`waitingPapers`); "1 paper could not be included: {title}. The book shows a page in its place." when every such paper is named, "3 papers could not be included, among them {titles}…" when some are, E01's count otherwise; "The book is longer than the organisation's limit of 3,000 pages." (`pageCap`).
  - **Contract fix (no API change):** the book's changed line was a Kotlin class named `ChangedItemResponse`, like the meeting module's, so the contract described `GET …/book/changes` lines with the agenda's shape. It is now `BookChangedItemResponse` in the contract and the client; the JSON on the wire is unchanged.
