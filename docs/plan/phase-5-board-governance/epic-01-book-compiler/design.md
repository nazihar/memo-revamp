# E01 Book compiler — design

> Step 3 of `AGENTS.md §5`. Decision: ADR-0075 (accepted at the close of E01, with its "As built" notes). Research: `research.md`. This builds on Phase 4 E03 (revisions and papers, ADR-0060 and ADR-0061), E04 (recusal, ADR-0062) and E06 (readers' copies per redaction set: the same "one file per distinct view" pattern, `minutes_copy.set_key`).

**Out of scope (left for later epics):**
- book versions shown to members, watermarked copies and notices (E02);
- the member's viewer, search and "what changed" marks (E03);
- annotations (E04);
- download and print (E03, by policy);
- PDF/A for books (the minutes stay the record);
- linearisation (research §2).

## 1. Domain model

### 1.1 Terms
- **View:** what one person sees of the latest revision of a meeting, by `PaperAccess`. It covers:
  - each line as FULL, TITLE or HIDDEN, and the lines they see only as their recused line;
  - the papers they may read, each pinned to a file version.
- **Plan:** a view turned into the book's ordered parts. It holds ids, the texts printed and pinned versions, and no person and no revision number:
  - `cover`: committee name, meeting label, start, end and zone, mode and place, the book's classification name;
  - `contents`;
  - for each section with a visible line, a `section` divider (its title, and "Members only" when set);
  - for each visible line in agenda order:
    - a FULL item gives `paper` parts, one per readable paper (paper id, title, file version id, pages). An item without readable papers gets no page and reads "No papers" in the contents;
    - a TITLE, HIDDEN or recused line gives one `placeholder` part (number, plus the title or "Restricted item").
  - **Canonical form:** JSON with sorted keys, UTF-8 and NFC. The **content key** is its SHA-256 (hex). The plan has a format version (`v`), so a later change of layout makes new keys rather than mismatched files.
- **Book:** the compiled file of one plan for one meeting. Members whose plans are equal share it. A revision that leaves a plan unchanged keeps the book.
- **Reader's book:** the book whose content key equals the key of the reader's view now.

### 1.2 Invariants
1. A plan contains nothing the rule withholds from its view: no line they do not see, no title for a HIDDEN line, no paper they may not read, and no paper of a recused item.
2. `(tenant, meeting, content_key)` is unique. A READY book's file, hash, pages and entries never change; there is no UPDATE grant on those columns.
3. A person is served a book only if its key equals the key of their view computed in the same request.
4. Book classification = the highest rank among the meeting and every FULL item and paper in the plan.
5. One compile run per meeting at a time (lease). A book is COMPILING in at most one run.
6. Nothing of a book (titles, text) goes into logs, task payloads or audit details. Payloads carry ids only (ADR-0017).

### 1.3 Book states

```mermaid
stateDiagram-v2
  [*] --> PENDING: planned (a wanted key with no book)
  PENDING --> WAITING: a paper's PDF rendition is still PENDING
  WAITING --> PENDING: renditions done, or 2 h passed (then papers not ready become "could not be included")
  PENDING --> COMPILING: a run takes it (guarded update)
  COMPILING --> READY: stored, entries and text written
  COMPILING --> PENDING: transient failure (storage, crash: lease expired); attempts + 1
  COMPILING --> FAILED: permanent (TOO_MANY_PAGES, SPOOL_FULL, TIME_LIMIT, attempts > 5)
  FAILED --> PENDING: a secretary asks to compile again
  PENDING --> SKIPPED: no longer wanted (a newer plan, the meeting cancelled)
  WAITING --> SKIPPED
  FAILED --> SKIPPED
  SKIPPED --> PENDING: wanted again (for example a declaration withdrawn)
  READY --> [*]
```

- **Forbidden:** READY to anything; COMPILING to SKIPPED (a run finishes or fails first); anything for a cancelled meeting other than to SKIPPED.

### 1.4 ERD

```mermaid
erDiagram
  meeting_revision ||--o{ book : "first built for"
  book ||--o{ book_entry : "pages"
  book_meeting ||--o{ book : "meeting's books"
  book {
    uuid id PK
    uuid tenant_id
    uuid meeting_id
    text content_key "sha256 hex, unique per meeting"
    jsonb plan "canonical, <= 512 KiB"
    int plan_version
    int built_for_revision
    text state
    int pages_total "from the plan"
    int pages_done
    int attempts
    text error "code"
    int unavailable_papers
    uuid classification_id
    uuid file_id
    uuid file_version_id
    text sha256
    bigint bytes
    uuid text_file_version_id
    timestamptz planned_at
    timestamptz started_at
    timestamptz built_at
    bigint version
  }
  book_entry {
    uuid tenant_id
    uuid book_id
    int position
    text kind "COVER CONTENTS SECTION PAPER PLACEHOLDER UNAVAILABLE"
    uuid section_id
    uuid item_id
    uuid paper_id
    uuid file_version_id
    int first_page
    int pages
  }
  book_meeting {
    uuid tenant_id
    uuid meeting_id
    int plan_seq
    timestamptz lease_until
    text lease_holder
    timestamptz planned_at
    text plan_error "TOO_MANY_VIEWS, PLAN_TOO_LARGE (T2)"
  }
```

- As built (T2, `book/V1__books.sql`): `book_meeting.plan_error` keeps why the last plan was refused, for the secretary's status (T4). The guard trigger `book_guard` allows only the transitions of §1.3 (and an update that stays in its state, for progress); it refuses any change to a READY book, to the key, plan, plan version, meeting or level, and a version that does not move by one. `built_for_revision` changes only on SKIPPED → PENDING (a book wanted anew names the revision it is then planned for). The app role has no DELETE; UPDATE only on the state, progress and build columns of `book` and on the plan and lease columns of `book_meeting`; `book_entry` is insert-only.

## 2. Modules and events
- **New module `book`** (`backend/src/main/kotlin/com/memo/book/`, with the stub `package-info.java`). Packages: `plan`, `compile` (assembler, sanitiser, stamper), `job`, `api`, `store`.
- **Depends on:**
  - `meeting`: the new published `BookSources`, plus `MeetingViewers`, the events, and the 404 guard;
  - `files`: `FileRenditions.write(PDF)` or `FileContents.write` for a PDF original, `FileRenditions.states`, `FileServing`, and the new `GeneratedFiles`;
  - `memo`: `ReportPages`, with `ReportDocument.numbered = false` added so the book stamps its own numbers;
  - `audit`, `common`.
  - Nothing depends on `book` in E01.
- **New in `meeting`, published as `BookSources`:**
  - `latest(meetingId)`: the revision id, number, published time, meeting facts for the cover, and sections. Null for a draft or cancelled meeting.
  - `readers(meetingId)`: the user ids in the audience today plus the officers.
  - `views(meetingId, revisionId, users)`: for each user, the lines, recused lines and readable papers with pinned version, title, pages and classification. It runs in one `UNION ALL` statement per 50 users, as `linesOf` does, but with papers.
  - `viewOf(meetingId, userId)`: one person now, for a request.
  - `PaperAccess` gains a `papersOf(viewers, revisionId)` counterpart to `linesOf`. The meeting module stays the only reader of the revision tables (`PaperAccessArchTest`).
  - As built (T2): `latest` answers a `BookRevision` with the cover's facts (committee name, label, times and zone, mode, location, the meeting's level) and the body's sections, items (no breaks) and papers in agenda order, each paper with its pinned version, title, level and pages (the PDF's own; null for another type). `views` answers the existing `Visibility` (lines with the removed rows, recused lines, readable paper ids) per user, in two statements per 50 people (`linesOf`, then `papersOf`); the planner joins it with `latest`. `readers` is the audience rows plus the officers in office, kept when the rule counts them in the audience or as officers (another user's `forums.manage` is not read). `openMeetings(forumId)` lists the forum's open meetings for `ForumChanged`. `papersOf` is an inner `PapersOf` with `operator fun invoke` (called as `papersOf(viewers, revisionId)`), because `PaperAccess` was at detekt's eleven functions.
  - As built (T2), in `files`: `FileRenditions.pages(versionIds, kind = PDF)`, the page count of each DONE rendition, in one query: the plan's pages for papers that are not PDFs.
- **New in `files`:**
  - `GeneratedFiles.store(purposeKey, ownerId, name, file, pages, idempotencyKey)`: stored without the scan (ADR-0029 amendment). For a purpose flagged `generated` only.
  - Purposes `book.file` (PDF, up to 2 GiB and 5,000 pages, ORDINARY storage, audited reads) and `book.text` (JSON lines), both with `mayRead = false`.
  - As built (T3):
    - `GeneratedFiles.store(purposeKey, ownerId, name, file, pdfPages, idempotencyKey)` answers the new version's id. It runs the upload pipeline (type detection by content, polyglot check, encryption, storage, `file.version.created` with `generated: true`) without clamd; the scan engine is recorded as `none: generated`. The PDF's pages are the caller's (not parsed again), held to the purpose's 5,000. The platform upload ceiling (`memo.files.max-upload-bytes`, 100 MB) and the tenant's upload setting are for uploads: a generated file has its purpose's 2 GiB. It refuses a purpose not flagged `generated` (`IllegalArgumentException`) and any actor but the system (`IllegalStateException`).
    - `FilePurpose.generated` is checked at start-up: no renditions, no legacy formats, `mayRead` false. The generic files endpoints treat a generated purpose as absent: 404 for its files' metadata, content and renditions, 400 (unknown purpose) for an upload, 404 for a new version. Only `book` (and `files`) may depend on `GeneratedFiles` (`ArchitectureRulesTest`).
    - The purposes are `book/job/BookFilePurposes.kt`. A book's files are owned by the book id and named `board-book.pdf` and `board-book-text.txt` (no title in a name); the text is typed as plain text.
- **Events consumed** (after commit, `@ApplicationModuleListener`, tenant from the event):
  - `AgendaPublished` plans now.
  - `DeclarationChanged`, `MeetingChanged` (RESCHEDULED, UPDATED, GUESTS, CANCELLED, MINUTES_APPROVED) and `ForumChanged` (for the forum's open meetings) plan with a 30 s debounce: task `book-plan`, instance `meetingId`.
  - As built (T2, `book/plan/BookPlanJobs.kt`): as the other modules' jobs, a plain `@EventListener` schedules the `book-plan` task in the changing transaction (db-scheduler joins it, ADR-0018: a rolled-back change plans nothing, and the task runs after the commit). `AgendaPublished` schedules instance `{meetingId}:r{revision}` now. The debounced events schedule instance `{meetingId}:w{window}` (30-second windows of the clock) at the window's end plus 5 s, with `scheduleIfNotExists`: all changes of a window make one plan, and a change made while that plan runs falls in the next window, so none is lost (a single instance per meeting would drop a change made during its run). `memo.book.planning=false` turns the scheduling off (the integration tests, which plan by hand: test contexts share the scheduler table).
- **Events published:** `BookReady(tenantId, meetingId, bookId, contentKey)` in the transaction that marks a book READY. E02 listens.
  - As built (T3): `com.memo.book.BookReady`, published with `ApplicationEventPublisher` in the READY transaction.
- **New in `meeting` (T3):** `BookSources.published()` (the tenant's scheduled or in-progress meetings with a published revision, for the backfill) and `BookSources.officers(meetingId)` (whose books compile first). `MeetingStore.openOfForum(null)` lists every forum's open meetings.

## 3. Planning and compiling

### 3.1 `book-plan(meetingId)`
- Runs in one tenant transaction:
  1. `latest`, then `readers`, then `views`.
  2. Make each plan and its key. Group readers by key.
  3. Insert missing keys as PENDING (`ON CONFLICT DO NOTHING`), and SKIPPED rows back to PENDING.
  4. Mark PENDING, WAITING and FAILED books whose key nobody wants now as SKIPPED.
  5. Bump `book_meeting.plan_seq`.
  6. Schedule `book-compile` with instance `meetingId:planSeq`.
- **Limit:** more than 60 distinct views is refused as `TOO_MANY_VIEWS` (audited, shown to the secretary), so the run does not drown the node.
- **Readers' keys** are not stored. They are recomputed when someone asks (§4), so a book can never be bound to a stale identity.
- **As built (T2, `book/plan/`):**
  - `BookPlanner.plan` locks the meeting's `book_meeting` row (created on the first plan) for the transaction, so two plans of a meeting never race. A meeting never published and never planned is left alone (no row).
  - `PlanBuilder` (pure) turns a view into a plan: a section only with a line the view sees; a FULL line as the item with the papers the view may read; a TITLE line as a placeholder with its title, a HIDDEN one without (a recused line is one of these). Each paper's pages are the PDF's own, else its DONE rendition's, else 0 (the assembler then skips its page check). The book's level is the highest rank among the meeting's level and every FULL item and readable paper (invariant 4); the cover prints its name and the mode in words ("In person", "Online", "Hybrid"). `pages_total` is an estimate from the plan: one page each for the cover, the contents, a divider and a placeholder, and each paper's pages (at least one).
  - A SKIPPED book wanted again becomes PENDING with the current revision as `built_for_revision`; a book still PENDING, WAITING, COMPILING or READY keeps its revision.
  - Steps 5 and 6: the sequence is bumped, and `book.planned` audited, only when a plan added, revived or skipped a book; a plan that changes nothing writes nothing but `planned_at`. Scheduling `book-compile` (step 6) is T3's, from the planner.
  - Refusals: `TOO_MANY_VIEWS`, and `PLAN_TOO_LARGE` for a canonical plan over 512 KiB. The books are left as they were, `book_meeting.plan_error` records it, and `book.planned` (with `refused` and the number of views) is audited when the error first appears, not again for each repeated refusal. The next plan that succeeds clears it.
  - COMPILING books nobody wants stay COMPILING (§1.3 forbids COMPILING → SKIPPED); the compile run finishes or fails them (T3).
  - `BookPlanner.keyOf(meetingId, userId)` gives a person's book key now, made the same way, for §4 (T4).
  - Pages and keys: a paper that is not a PDF and whose rendition is not DONE when planned plans 0 pages; the next plan after its rendition is done gives that view a new key (one more compile of it). Renditions are made at upload, so this happens only when an agenda is published within minutes of an upload.

### 3.2 `book-compile(meetingId, planSeq)`
- **Take the lease:** `UPDATE book_meeting SET lease_until = now()+5 min, lease_holder = :run WHERE … AND (lease_until IS NULL OR lease_until < now())`. If no row is updated, reschedule for 30 s later. The lease is renewed with each progress write.
- **On start:** books left COMPILING by a dead run (lease expired) go back to PENDING with attempts + 1.
- **For each PENDING book**, in order (the officers' first, then by the number of readers):
  1. Check that the renditions are DONE for every paper in the plan. If not, the book goes to WAITING and the run reschedules itself in 30 s.
  2. Fetch each needed version once into the run's spool: a temp directory, deleted in `finally`. A sweep of stale spools runs at startup.
  3. Sanitise once per version (§3.3): form fields are flattened first, so a filled-in form keeps its values (the lead's decision in T2).
  4. Assemble with PDFBox (temp-file stream cache, sources open until save):
     - cover and contents from `ReportPages`. The contents' page count is known before the numbers, since every part's page count is in the plan;
     - dividers, placeholders and "could not be included" pages;
     - papers by `importPage`;
     - "{label} · Page n of N" stamped in the foot margin over a white box;
     - the outline: Cover, Contents, sections, items, papers, then the paper's own bookmarks (depth ≤ 2, ≤ 200 per paper; destinations to other files dropped);
     - page labels, `PageMode.USE_OUTLINES`, metadata (title = label, no names);
     - saved with object streams.
     - As built (T1, `book/compile/`): `PaperSanitiser` (once per version, to a spool file), `BookAssembler` (layout and contents) and `BookBinder` (import, outline, stamp, save). The contents is drawn, then drawn again if its own length moved the numbers. Page labels are decimal from 1, as the stamps. The cover names the revision the book is first built for, which is an input of the assembler and not part of the plan. The progress callback gets the pages bound at least every 100 pages during binding; text extraction comes after it.
  5. Extract text per page into `book.text`.
     - As built (T4, the lead's answer to T3): each paper's text is extracted once per run, right after it is sanitised (`BookText.paper`, one JSON string per page into the run's spool), and every book of the run reuses it, at its own page offset (`PaperTexts`). Only the cover, the contents, dividers, placeholders and the stamps are extracted per book. A page's text is its own content, then the stamp on a line of its own; `BookTextReuseTest` compares a book's text with and without reuse byte for byte. Four 1,500-page views now take 1.13× the first book (it was 1.94×).
  6. Store both through `GeneratedFiles` (idempotency key `book:{bookId}`).
  7. In one transaction: the guarded update COMPILING → READY (`WHERE id AND state='COMPILING' AND version`), the entries, `BookReady`, and the audit.
- **Progress:** `pages_done` is updated in its own short transaction every 100 pages.
- **At the end:** if the plan sequence moved on meanwhile, run again; otherwise release the lease.
- **Retries:** transient errors (storage, `SCAN_UNAVAILABLE`, a lost lease) go back to PENDING and the run is rescheduled with exponential backoff (1, 2, 4, 8, 16 min). After 5 attempts the book is FAILED `GAVE_UP`. A permanent error makes the book FAILED with its code at once. Unknown tenant: permanent, as in ADR-0018.
- **Concurrency:** a per-node semaphore (2 permits) around step 4. A run that waits more than 60 s reschedules itself.
- **Tenant context:** the payload carries `tenantId`. `TenantTask` binds it and the system actor `system:book-compile`.
- **As built (T3, `book/job/`):**
  - **The task** `book-compile` is a step task (`Jobs.tenantStepTask`, revived when its node dies): instance `{meetingId}:{planSeq}`, payload `(tenantId, meetingId, planSeq)`. Each execution is one run, which answers when to come back. The `book-plan` job schedules it in the plan's transaction when the plan changed a book (not `BookPlanner.apply` itself, so a plan made by hand, as in the tests, compiles nothing). `memo.book.compiling=false` turns the scheduling off (the integration tests). A run of an older plan sequence ends at once: the newer plan's run does the work, so a meeting has one live run and one poller.
  - **`BookRuns.run`:** takes the lease (holder `book-compile:{uuid}`, 5 min; renewed with each progress write and after each paper) or comes back in 30 s. A cancelled or unpublished meeting (`compileOrder` null) is left alone, the books a dead run left COMPILING included: nothing of a cancelled meeting moves but to SKIPPED, which the planner does. Otherwise books left COMPILING go back to PENDING with one more attempt and no start time (due at once: the lease's expiry was their wait), or FAILED `GAVE_UP` past the last attempt. The order is computed at the start of the run (`BookPlanner.compileOrder`: the views grouped by key, the officers' book first, then by readers). Two books of the meeting compile at once (`BookRuns.WORKERS`): the run's own thread takes the first book (the officers'), and one helper thread, bound to the same tenant and actor, takes the next ones from the same ordered queue. Without it four 1,500-page views took 2.6× the first book (books compile one after another, and the text is per book); with it 1.9× (T3 log). A node still compiles at most 2 books (the semaphore below), so two meetings' runs share it. The lease is given back at the end; the run answers the shortest wait its books asked for (30 s while one is WAITING, a failed book's backoff, 30 s when the node was busy), or nothing.
  - **WAITING** is decided per book from `FileRenditions.states` (a pinned version whose PDF rendition is PENDING); the 2 h count from the book's `planned_at`. After it, those papers are "could not be included" (`MISSING`), as a FAILED or NOT_POSSIBLE rendition is.
  - **`BookBuilder`** compiles one book: a per-node semaphore of 2 permits around the whole book (fetch to store, not only the assembly: the spool and the storage writes are what a node runs out of), waited for at most 60 s; COMPILING; each paper fetched (`RenditionFetcher`: the version itself when a PDF, else its DONE PDF rendition) and sanitised once per run, cached by version and planned pages (a `Lazy` per paper: when both workers need it, one fetches and the other waits); assembled with its generated pages in the run's spool; the text; both stored; READY with its entries, `BookReady` and `book.compiled` in one transaction (guarded by state and version: a run that lost its lease writes nothing). `pages_total` becomes the book's real count at READY.
  - **Progress:** `pages_done` = (pages bound + pages whose text is extracted) / 2, written with the lease's renewal at each step the assembler and the text report (100 pages at most each, so the column rises by 50 at most). Binding and text take about as long (T1's numbers), so the bar moves evenly; fetching and sanitising show as 0.
  - **Failures:** `BookLimitExceeded` (`TOO_MANY_PAGES`, `TIME_LIMIT`) and the spool cap (`SPOOL_FULL`) fail the book at once, audited (`book.compile.failed`: book, meeting, code, attempts). Anything else (storage, the database, a parser surprise) is transient: PENDING with attempts + 1, and the book is due again at its start plus 1, 2, 4, 8 or 16 minutes. A sixth failure (attempts 6, after five retries) is FAILED `GAVE_UP`. Only the exception's class is logged.
  - **Storage idempotency:** `book:{bookId}:a{attempts}` and `book-text:{bookId}:a{attempts}`. Per attempt, not per book: a retried attempt assembles the book again and its bytes differ (the PDF's id and dates), which the same key would refuse as a different request. A crash between storing and READY leaves an orphan version, never served.
  - **Time limit:** the 15 minutes run from the book's start (fetching included); the assembler's own limit is inside it.
  - **Spool:** `BookSpool`, `memo.book.spool-dir` (empty: `<java.io.tmpdir>/memo-book`), owner-only; a directory per run, deleted at its end; everything in it deleted when the bean is made (start-up), before any run. The 2 GiB cap is checked after each paper, after the assembly and after the text. PDFBox's own scratch files stay in `java.io.tmpdir` (deleted when each document closes).
  - **Page cap:** the tenant setting `book.pages.max` (500 to 5,000; 3,000 when unset or out of range).
  - **Metric:** `memo.book.papers.fetched` counts the papers fetched from storage.
  - **The backfill** (`BookBackfill`): when the application is ready (after the seeders), once per active tenant, task `book-backfill` (instance the tenant id): every scheduled or in-progress meeting with a published revision and no planning row is planned (`book-plan`, instance `{meetingId}:backfill`), and every meeting with PENDING or WAITING books gets a compile run. Off with the jobs (`memo.book.planning` or `memo.book.compiling` false).

### 3.3 Sanitiser and limits
- **Removed:** catalog `OpenAction`, `AA`, `Names/JavaScript`, `Names/EmbeddedFiles`, `AcroForm` (with widget annotations) and XFA. On pages and annotations: `AA`.
  - As built (T1), by allow-list: the sanitised paper's catalog keeps only `Type`, `Pages`, `Version`, `Lang` and the rebuilt outline; a page keeps only the keys that draw it (`Resources`, the boxes, `Rotate`, `Contents`, `Annots`, `Group`, `UserUnit`, `Type`, `Parent`). The document information is emptied.
  - **Forms are flattened, not dropped** (the lead's decision, 2026-12-20, T2; T1 dropped them and lost filled-in values). Before anything else is removed, PDFBox's `flatten` draws each field's appearance stream into its page as page content, so the values filled in stay in the book. Appearances are generated first when the form sets `NeedAppearances` (with the form's default resources); if that fails, the appearances in the file are drawn. The form is read without PDFBox's fix-up, so orphan widgets are not turned into fields and no font is loaded before the limit is checked. Then the widgets, their actions, the form and XFA go as before. A dynamic XFA form has no fields to flatten (its pages are kept as they are). A form with more than 2,000 fields (`BookLimits.formFields`), or whose flattening fails, makes the paper "could not be included" (reason `FORM`), as for other bad papers. The paper's time limit is checked before and after flattening (PDFBox cannot be interrupted in it).
- **Annotations:** keep links with a URI (http, https or mailto) or a destination in the same paper, and markup annotations. Drop every other action (Launch, GoToR, GoToE, ImportData, SubmitForm, ResetForm, JavaScript, Rendition, Sound, Movie) and FileAttachment, Sound, Movie, Screen, RichMedia and 3D annotations.
  - As built (T1): a kept URI link gets a fresh action (no `/Next` chain); a kept inner link gets an explicit page destination (named destinations resolved first), and the binder points it at the book's copy of the page. Markup is an allow-list of subtypes (Text, FreeText, Line, Square, Circle, Polygon, PolyLine, Highlight, Underline, Squiggly, StrikeOut, Stamp, Caret, Ink); kept annotations lose `A`, `AA`, `P`, `Popup`, `IRT`, `StructParent` and `PA`.
  - The paper's own bookmarks are rebuilt from titles and pages only (≤ 200, depth ≤ 2; a bookmark without a page takes its first child's), so cycles and actions in a hostile outline go.
- **Could not be included:** an encrypted, unreadable or over-time paper, and a rendition FAILED or NOT_POSSIBLE, become a "could not be included — open it from the agenda" page, counted in `unavailable_papers`.
  - As built (T1), the reasons are `MISSING` (no PDF), `ENCRYPTED`, `UNREADABLE` (truncated, malformed, no pages, or any parser failure), `PAGES_DIFFER` (the file's page count is not the plan's, when the plan knows it), `TIME_LIMIT`, and (T2) `FORM` (a form that could not be flattened). A truncated file that PDFBox can still repair is caught by `PAGES_DIFFER`.
- **Limits:**
  - 3,000 pages per book (a tenant setting, 500–5,000);
  - 30 s to open and sanitise a paper;
  - 15 min per book;
  - 2 GiB of spool per run.
  - At most 500 annotations kept on a page (T1).
  - At most 2,000 form fields flattened in a paper (T2).
  - An overrun is FAILED with `TOO_MANY_PAGES`, `TIME_LIMIT` or `SPOOL_FULL`.
  - The time limits are checked between pages (PDFBox cannot be interrupted), so one pathological page can overrun them; the spool cap and the per-node semaphore bound the damage.
- **Deployment:** the backend's temp directory needs room. The Helm chart and Compose get a 4 GiB `emptyDir` or volume at `java.io.tmpdir`; the runbook says to put it on an encrypted disk.
  - As built (T6): Helm's backend `/tmp` is an `emptyDir` of `files.tmpSizeLimit` (default `4Gi`, was 512 MiB). The on-prem Compose file mounts the named volume `tmp` at `/tmp` in place of the RAM-backed `tmpfs` (a Docker volume has no size limit, so the runbook asks for 4 GiB free). The image already sets `-Djava.io.tmpdir=/tmp`, so the spool is `/tmp/memo-book` unless `MEMO_BOOK_SPOOL_DIR` says otherwise. Runbook: `docs/runbooks/board-books.md`.

## 4. API (officers in E01)
Base `/api/v1/meetings/{meetingId}/book`. Problem Details; 404 for a meeting the caller does not see.

| Endpoint | Who | Answer |
|---|---|---|
| `GET …/book` | Officers: a secretary or the chair in office, the vice-chair without a chair, `forums.manage` | `BookStatusResponse`: `revision` (latest), `state` (NONE, PLANNING, WAITING, COMPILING, READY, PARTLY_FAILED, FAILED), `pagesDone`/`pagesTotal` over the wanted books, `books[]` (`bookId`, `state`, `pages`, `builtForRevision`, `readers` (count), `readerIds` (only for an officer recused from no item), `unavailablePapers`, `error`, `mayOpen`), `myBookId`, `checkedAt`. Under 150 ms |
| `GET …/book/books/{bookId}/content` | Officers, when every FULL item and paper of the book is FULL to them (the book ⊆ their own view) | The PDF through `FileServing` (ranges, `If-None-Match`). Audit `book.opened` once per open. 404 if not READY or not within their view |
| `GET …/book/as/{userId}` | Officers not recused from any item of the latest revision | `{ bookId, state }`: that person's book now (preview "as"). 422 `NOT_IN_AUDIENCE` for someone outside the meeting |
| `POST …/book/compile` | Secretaries and `forums.manage` (not the chair) | Plans again and puts FAILED wanted books back to PENDING. 202 with the status. `Idempotency-Key` required. 409 `NOTHING_TO_COMPILE` when every wanted book is READY or on its way. Rate limit `BOOK_COMPILE_PER_USER` 10 per hour |

- **Not in E01:** members' endpoints. A member, guest or `forum.read` holder gets 404 on every endpoint above.
- **Web client:** regenerated (`updateContract`, `generate:api`).
- **As built (T4, `book/api/`):**
  - **Who:** `BookAccess.officer` takes the meeting module's `MeetingViewers.of` (its 404 for a meeting the caller does not see) and answers 404 when the view is not an officer's (`MeetingView.officer`: a secretary in office or `forums.manage`, or the chair in office, the vice-chair when there is none). The caller's own view is `BookSources.actorView`: what they see of the latest revision with their seats, clearance and grants (`PaperViewers.actor`). "Recused" is a recused line in that view.
  - **⊆ own view** (`BookAccess.within`): every item a book carries in full is FULL to the caller, not recused, with only papers they may read; every placeholder is a line they see, with its title only when they read the title too. `mayOpen` on each book is this rule.
  - **Status fields** beyond the table: `pagesDone`/`pagesTotal` per book and overall (a READY book counts as done), `mine` (the caller's own book), `planError` (why the last plan was refused), `mayCompile` (a secretary or `forums.manage`), `mayPreview` (not recused). Book states add PLANNING for a wanted key with no book yet. The overall state: NONE without readers; FAILED when the plan was refused; COMPILING while a book is PENDING or COMPILING; PLANNING when a wanted key has no book; WAITING; FAILED when every book failed; PARTLY_FAILED; READY. Books are sorted the caller's first, then by readers. The keys wanted come from `BookPlanner.readers` (the readers' views grouped by plan key), the same grouping `compileOrder` uses.
  - **Preview "as":** `GET …/as/{userId}` answers the book row for the person's key now, or PLANNING with no `bookId` when their key has no book yet (fail-closed: a late declaration withdraws their former book at once). The content endpoint takes `?as={userId}` to open that person's book: the caller must be unrecused, and the book's key must be the person's key now (else 404); the `book.opened` audit carries the as-user.
  - **Streaming:** only `BookStreams` uses `FileServing` (`PaperAccessArchTest` allows it): ranges and `If-None-Match`, `book.opened` once per session and file version (`FileServing`'s `OpenAudit`), outside the read transaction.
  - **Compile again:** the access check in a read transaction, then the rate limit (`RateLimit.BOOK_COMPILE_PER_USER`, 10 per hour per user and tenant, in `common.ratelimit`), then `Idempotency.once("book.compile", key, actor + meeting)` around a transaction that plans again, puts the wanted FAILED books back to PENDING with attempts 0, moves the plan sequence on when the plan did not change, schedules the compile run, and audits `book.compile.requested` (meeting, books reset, planned, plan sequence). 409 `NOTHING_TO_COMPILE` when no book was reset and the plan did not change. Answered 202 with the status.

### 4.1 Authorisation matrix
| Caller | status | content (own-view book) | content (another view's book) | as | compile |
|---|---|---|---|---|---|
| Secretary in office | ✓ | ✓ | ✓ if ⊆ own view | ✓ | ✓ |
| Secretary recused from an item | ✓ (no `readerIds`) | ✓ | ✓ if ⊆ own view, else 404 | 403 `RECUSED` | ✓ |
| Chair (vice-chair without a chair) | ✓ | ✓ | ✓ if ⊆ own view | ✓ | 403 |
| `forums.manage` | ✓ | ✓ | ✓ if ⊆ own view (clearance) | ✓ | ✓ |
| Member, guest, item attendee | 404 | 404 | 404 | 404 | 404 |
| `forum.read`, an outsider | 404 | 404 | 404 | 404 | 404 |
| Another tenant | 404 | 404 | 404 | 404 | 404 |

### 4.2 Audit events
Ids, counts and hashes only:
- `book.planned`: meeting, revision, plan sequence, keys wanted, new, skipped; or `TOO_MANY_VIEWS`.
- `book.compiled`: book, key, built-for revision, pages, bytes, SHA-256, `unavailablePapers`, duration in ms, attempts.
- `book.compile.failed`: book, code, attempts.
- `book.compile.requested`: by user, books reset.
- `book.opened`: document-open (book, key, as-user when previewing), with the `file.opened` context.

### 4.3 RLS and migrations
- **`book/V1__books.sql`:** `book_meeting`, `book`, `book_entry`.
  - Each has `tenant_id` first in every key and index, composite foreign keys, RLS ENABLE + FORCE with the `(select current_setting('app.tenant_id', true))::uuid` policy.
  - The app role: no DELETE or TRUNCATE. UPDATE on `book` only for the state, progress and build columns, with a trigger refusing any change once READY. `book_entry` is insert-only.
  - **Indexes:** `book (tenant_id, meeting_id, content_key)` unique; `book (tenant_id, meeting_id, state)`; `book_entry (tenant_id, book_id, position)`.
  - Expand only: new tables, no change to existing ones. Per-module Flyway (ADR-0007), so there is no number clash with other lanes.
- **`files`:** the two purposes are code, with no migration.

## 5. Performance budgets
| What | Budget | How |
|---|---|---|
| `book-plan` for 60 readers and a 300-row revision | < 300 ms | Two `UNION ALL` statements per 50 readers (lines, papers) by index on `(tenant_id, revision_id, …)`; `EXPLAIN` recorded in T2 |
| First book of a 500-page meeting READY after `AgendaPublished` | **< 60 s** (P3) | Measured on CI hardware in `BookVolumeIT` with SeaweedFS (fetch, sanitise, assemble, text, store) |
| First book of 1,500 pages | < 180 s (V4) | The same, nightly |
| Every view of a 15-member board, 1,500 pages, 4 views | < 2× the first book | Papers fetched, sanitised and their text extracted once per run (T4: 1.13×) |
| Heap per compile | < 256 MiB | `BookVolumeTest` in a forked JVM with `-Xmx384m` |
| Page 1 in PDF.js at 1,500 pages | ≤ 8 range requests, ≤ 1 MB | A Node check over the volume book (research §2) |
| `GET …/book` | < 150 ms | One query on the book index, plus `viewOf` for the caller (T4: and every reader's key, for the readers per book: 36 statements, p95 111 ms) |
| `GET …/content` | < 100 ms to the first byte | `viewOf` (one statement), then streaming (T4: p95 93 ms for a 64 KiB range) |

- **Measured at the close (E10 T2; nightly run 50991474884, `book-volume` job, a hosted runner; `epic-10-close-out/log/T02.md`):** with SeaweedFS, the first book of a **511-page** meeting READY **5.2 s** after publishing (budget 60 s); of **1,531 pages 8.1 s** (budget 180 s; sanitise 0.8 s, assemble 2.2 s, text 5.0 s; live heap **97 MiB**, budget 256); the four views of a 15-member board **9.4 s** against 7.2 s for the first book (1.3×, budget 2×); page 1 in PDF.js **4 requests, 230 KB** at 500 pages and **5 requests, 351 KB** at 1,500 (budget 8 and 1 MB). All met.

## 6. Screens (officers; delegated, no owner board needed)
The design canvas notes (`docs/design/web-ui/NOTES.md`, "Meeting pages") put the officers' Agenda tab first, with the agenda builder link. E01 adds one small panel and two lines there; no new route.

- **Meeting page, Agenda tab (officers), "Board book" panel** above the agenda, shown once a revision is published:
  - **Ready:** "Board book · revision 3 · 412 pages", "3 versions for 15 people" (the officer's own marked "Yours"), "Open the book", and "See someone's book" (a picker over the audience, absent for a recused officer).
  - **Compiling:** a progress bar ("Compiling… 140 of 412 pages") with `aria-valuenow`, asked again every 2 s while compiling and every 15 s while waiting.
  - **Waiting:** "Waiting for 2 papers to finish converting."
  - **Partly failed or failed:** the reason in words (for example "The book is longer than 3,000 pages", "A paper could not be read"), "Compile again" for secretaries, and "1 paper could not be included" with the paper's title when the officer may read it.
  - **None:** "The book is made when the agenda is published."
- **Opening a book:** `DocViewer` full screen with "Back to the meeting" and the book's outline; the use "book" gets its own words (opening, being prepared, not available). No download, as for papers.
- **Agenda builder, Publish dialog:** one line, "The board book will be compiled for everyone the agenda is for."
- **Kit and accessibility:** the existing kit; 44 px targets on phones; the progress bar announced politely; en and ar messages. The members' book is E03.
- **As built (T5):**
  - **Where:** `features/meetings/page/BookPanel.tsx`, a lazy chunk that `MeetingAgenda` loads only for a meeting whose `relation` is `OFFICER` and whose agenda has a published revision; it sits above the agenda in the agenda's column. The server decides the rest: a 404 from `GET …/book` shows no panel (and no error); another failure is a `SectionError` with Try again. A member never asks (no request).
  - **The look:** the right column's card (`CardFrame`: "Board book" as an h2, the state line under it, "Yours" as a muted badge on the officer's own ready book), outline buttons (44 px on phones), the reasons in the danger text colour. Polling (`book.ts`): 2 s while PLANNING or COMPILING, 15 s while WAITING, none otherwise.
  - **What it says:** NONE "The book is made when the agenda is published."; PLANNING "Planning the book for each reader…"; COMPILING "Compiling… 140 of 412 pages" with a progress bar named by the title; WAITING "Waiting for papers to finish converting…" (**no count**: the status has no count of waiting papers); READY "Revision 1 · 412 pages", "Unchanged since revision n" when the book was built for an earlier one, "3 versions for 15 people", and "n papers could not be included: the book shows a page in its place" (**a count, no titles**: the status carries `unavailablePapers` only); FAILED and PARTLY_FAILED the reasons in words (`TOO_MANY_PAGES` "longer than the organisation's page limit": **no number**, the cap is a tenant setting the status does not carry; `TIME_LIMIT`, `SPOOL_FULL`, `GAVE_UP`, the plan's `TOO_MANY_VIEWS` and `PLAN_TOO_LARGE`), and Compile again when `mayCompile`. Screen readers hear one polite status line: the state, and while compiling the progress by quarters only (not every 2 s).
  - **Which book "Open the book" opens:** the officer's own (`myBookId`) once `mayOpen`; for an officer outside the audience (no book of their own), the first they may open (the most read).
  - **Compile again:** a new `Idempotency-Key` per press, the 202's status put in the cache; 409 `NOTHING_TO_COMPILE` and 429 said under the button (never a toast); success is the toast "The book will be compiled again."
  - **See someone's book:** a `FormDialog` with a `ComboboxField` over the meeting's audience as the agenda builder builds it (`agenda/audience.ts`, now shared: members in office, guests, item attendees). The choice is checked with `GET …/as/{userId}` first, so 403 `RECUSED` and 422 `NOT_IN_AUDIENCE` are said in the dialog; then the viewer opens.
  - **The viewer:** `DocViewer` with the use `book` ("Back to the meeting", its own words for opening, being compiled, not available and failed). The open book has an address of its own like a paper's: `?book={bookId}` (a version) or `?as={userId}` (someone's book now, asked again each time it opens: being compiled is "making" and asked again every 5 s; READY opens `…/content?as=`). The browser's Back closes it; focus returns to Open the book or See someone's book.
  - **The outline** (`DocOutline`, new in the kit's viewer, only for the use `book`): "Bookmarks" (not "Contents", which is the book's own second entry) in the bar with `aria-expanded`; a `navigation` landmark of nested lists of buttons beside the pages on desktop (open at first), over the pages on phones (closed at first, closed again once an entry is chosen). An entry's destination is resolved only when chosen (`getDestination`, `getPageIndex`), so opening reads no more of the page tree than page 1 needs; choosing moves the pages there, says "Page n of m" and puts the focus on the pages.
  - **Publish dialog:** the line under the notify switch, in muted text.
