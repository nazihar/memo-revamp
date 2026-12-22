# E04 Annotations — design

> Step 3 of `AGENTS.md §5`. Decision: ADR-0081 (`docs/adr/0081-book-annotations.md`, proposed). Research: `research.md`.
>
> **What this builds on:**
> - E01 and E02 as built: `book`, `book_entry`, `book_copy`, `BookAccess.servesCopy`/`within`, `BookSources.readers`/`viewOf`, `CopyStamper` (a copy's pages are its book's pages).
> - E03 as planned: `MemberBookController`, `MyBookReads`, the copy's items map, `DocPages` in the lazy viewer chunk, the search panel, the raster print with its `prints` record, the download.
>
> **Out of scope:**
> - offline and the merge client (6b uses the operations and the feed built here);
> - annotations in review rooms (E09 adds an anchor kind) and director mode's screens (E08);
> - replies or threads on shared notes;
> - search over notes (never);
> - text underline and strike-out (only highlight, note and ink).

## 1. Domain model

### 1.1 Terms
- **Annotation:** one person's mark in a meeting's book. Its **type** is one of:
  - `HIGHLIGHT`: rectangles over text, with an optional `quote` and an optional note text;
  - `NOTE`: a point with text;
  - `INK`: strokes.
  - Every type has a colour from a fixed palette: YELLOW, GREEN, BLUE, PINK, RED, BLACK. Highlights cannot be BLACK.
- **Geometry:** integers 0–10,000 in the page as shown, after the crop box and `/Rotate` are applied. The origin is the top left and y runs down (ADR-0081).
  - Highlight rectangles: `[x, y, w, h]`, at most 200.
  - Note point: `[x, y]`.
  - Strokes: `{width, points: [x0, y0, x1, y1, …]}`, at most 200 strokes and 4,000 points each. The width is in the same unit (5–500).
  - The whole body is at most 64 KiB.
- **Anchor.** It is resolved by the server from the copy and the book page the client names, using that copy's `book_entry` rows. It never changes.
  - **PAPER:** `(itemId, paperId, fileVersionId, paperPage)`, for a page inside a PAPER entry.
  - **BOOK_PAGE:** `(bookId, page)`, for cover, contents, divider, placeholder and unavailable pages.
  - Both kinds keep `madeOnBookId` and `madeOnPage`, for the "earlier version" list.
- **Placement in a copy** (the carry-forward):
  - A PAPER anchor is placed in a copy whose book has a PAPER entry with the same `fileVersionId`. Matching `(itemId, paperId)` is preferred, then `paperId`. Its page there is `entry.firstPage + paperPage − 1`.
  - A BOOK_PAGE anchor is placed only in a copy of the same book.
  - Anything not placed in the reader's current copy is **on an earlier version**.
  - Nothing is copied or migrated when a new version arrives.
- **Audience** (sharing): `{members: [userId…] (≤ 50), secretary: bool}`. Empty means private, which is the default. `secretary` means the meeting's secretaries in office, resolved whenever it is read.
- **Operation:** an append-only change to one annotation.
  - Its kind is CREATE, UPDATE (colour, geometry, text, quote), SHARE (sets the whole audience) or DELETE.
  - The client gives it an `opId` (UUIDv7), a Lamport `clock` and a `device` id.
  - The **fold** orders an annotation's operations by `(clock, device, opId)`. Per field, the last writer wins. DELETE is final, and later operations are ignored. Type and anchor come from CREATE.
  - The server keeps the folded state as the `annotation` row. When an operation arrives out of order, it folds again (at most 1,000 operations per annotation).

### 1.2 Invariants
1. **Only the author changes an annotation.** An operation on someone else's annotation answers 404.
2. **The author sees their annotation only while its anchor is within their view now.**
   - PAPER: the item is FULL and not recused, and the paper is readable (`Visibility`).
   - BOOK_PAGE: that book's copy is still served to them (`servesCopy`).
   - Otherwise it is hidden entirely, not even listed under "earlier version" (ADR-0062).
3. **A recipient sees a shared annotation only when all of these hold** (shared ones follow recusal, both ways):
   - it is not deleted, and it is shared with them by name, or with the secretary while they are a secretary in office;
   - its anchor is PAPER and is placed in the recipient's **current** copy;
   - the author is still a reader of the meeting and is not recused from the anchor's item.
4. **BOOK_PAGE annotations cannot be shared** (422 `NOT_SHAREABLE`). Generated pages differ by view.
5. **No one else reads annotations:** no endpoint takes another user's id; officers' previews ("as") never include them; `forums.manage`, administrators, operators and break-glass have no path. The `search` module never reads them (an arch test).
6. **Content never leaves the annotation tables** except to the author and recipients, and in the author's export and print. Text, quote and geometry are never in logs, audit details, notices or job payloads: ids and counts only.
7. **Recipients are readers when shared:** each named member is in `BookSources.readers(meetingId)` and is not the author, else 422 `NOT_A_READER`.
8. **Determinism:** the same set of operations folds to the same state in any order of arrival (property test). An `opId` sent again with the same body is DUPLICATE; with a different body it is REJECTED `OP_CONFLICT`.

### 1.3 Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Private: CREATE (copy served, page in copy)
  Private --> Private: UPDATE
  Private --> Shared: SHARE (non-empty, PAPER anchor)
  Shared --> Shared: UPDATE / SHARE (audience changed)
  Shared --> Private: SHARE (empty) = withdraw
  Private --> Deleted: DELETE
  Shared --> Deleted: DELETE
  Deleted --> [*]
```

Forbidden:
- anything after Deleted (the operation is ignored);
- SHARE on a BOOK_PAGE annotation;
- CREATE on a copy not served to the author, or on a page outside it;
- UPDATE of the type or the anchor;
- any operation by someone other than the author.

Being placed or "on an earlier version", and being visible to a recipient, are computed when read. They are not states.

### 1.4 ERD (`book/V3__annotations.sql`, expand only)

```mermaid
erDiagram
  book_meeting ||--o{ annotation_log : "per author"
  annotation_log ||--o{ annotation_op : "seq"
  annotation ||--|{ annotation_op : ""
  annotation ||--o{ annotation_recipient : "named members"
  book ||--o{ annotation : "made on / BOOK_PAGE anchor"
  annotation_log {
    uuid tenant_id PK
    uuid meeting_id PK
    uuid user_id PK
    bigint op_seq
    int annotations
  }
  annotation {
    uuid tenant_id PK
    uuid id PK
    uuid meeting_id
    uuid user_id
    text type
    text anchor_kind
    uuid made_on_book_id
    int made_on_page
    uuid item_id
    uuid paper_id
    uuid file_version_id
    int paper_page
    jsonb body
    boolean share_secretary
    boolean shared
    timestamptz deleted_at
    bigint clock
    uuid device
    timestamptz created_at
    timestamptz updated_at
    bigint version
  }
  annotation_op {
    uuid tenant_id PK
    uuid id PK
    uuid annotation_id
    uuid meeting_id
    uuid user_id
    bigint seq
    text kind
    bigint clock
    uuid device
    jsonb payload
    text body_sha256
    timestamptz received_at
  }
  annotation_recipient {
    uuid tenant_id PK
    uuid annotation_id PK
    uuid user_id PK
    timestamptz since
  }
```

- **`annotation_log`:**
  - one row per author and meeting;
  - `op_seq` is the author's feed position, taken with `FOR UPDATE` (gapless, so 6b's cursor never skips);
  - `annotations` counts live annotations (limit 5,000).
- **`annotation_op`:**
  - INSERT only;
  - unique on `(tenant_id, meeting_id, user_id, seq)`;
  - `body_sha256` is for the duplicate check;
  - `payload` may be set to null once, only when the annotation is deleted (Q2, guard trigger).
- **`annotation`:**
  - the folded state, updated only by the fold;
  - its guard: id, meeting, user, type and anchor never change, the version moves by one, and nothing changes once deleted;
  - no DELETE grant;
  - indexes `(tenant_id, meeting_id, user_id)`, `(tenant_id, meeting_id, file_version_id) WHERE shared`, `(tenant_id, made_on_book_id)`.
- **`annotation_recipient`:**
  - the derived index of the named members;
  - rewritten by SHARE. This is the one table with a DELETE grant, because it is derived and the operations are the history.
  - Index `(tenant_id, user_id, annotation_id)`.
- **RLS ENABLE + FORCE** on all four tables with the house policy. The foreign keys are composite with `tenant_id`, and each is indexed.
- **As built (T2):**
  - **Names:** the tables are `book_annotation`, `book_annotation_log`, `book_annotation_op` and `book_annotation_recipient` (the house rule, `RlsMetaTest`: every table is named after its module); their indexes, guards and triggers carry the same prefix.
  - **Columns beyond the ERD:** `book_annotation.colour` (a column, not in `body`, so a recolour is one field and T3's shared list can filter without JSON); `book_annotation.created_clock` (the CREATE's clock, for the `CLOCK` check, immutable); `book_annotation.op_id` (the last operation folded in, with `clock` and `device` the fold's head). `body` is null exactly when `deleted_at` is set (a CHECK), so a deleted note keeps no text in the row either.
  - **Guards:** `book_annotation_guard` keeps the tenant, id, meeting, author, type, anchor, `created_at` and `created_clock`, moves the version by one, and refuses any change once deleted. `book_annotation_op_guard` allows only `payload` → null, once, and only when its annotation is deleted (Q2). Column grants: `book_annotation_log (op_seq, annotations)`, the fold's columns of `book_annotation`, `book_annotation_op (payload)`; no DELETE or TRUNCATE on the three; `book_annotation_recipient` has SELECT, INSERT and DELETE (T3 writes it).
  - **CHECKs:** the type, anchor kind and colour sets; a PAPER anchor names its item, paper, version and page and a BOOK_PAGE anchor none; a highlight is never BLACK; only a live PAPER annotation is shared, and `share_secretary` implies `shared`; `annotations` 0–5,000; clocks ≥ 0 and `clock ≥ created_clock`; `body` and `payload` objects of at most 128 KiB as text.

## 2. Modules and events
- **In `book`, package `com.memo.book.annotate`:**
  - `AnnotationController` (new; `MemberBookController` stays within detekt);
  - `AnnotationOps` (validate, resolve anchor, append, fold);
  - `AnnotationFold` (pure);
  - `AnnotationReads` (the copy's list, placement, shared);
  - `AnnotationAccess` (invariants 2–3);
  - `AnnotationExport` (PDFBox);
  - `AnnotationNotices`.
  - The reason for living in `book`: anchors are `book_entry` and copy rules, and a separate module would need most of `book`'s internals published.
- **Uses:**
  - `BookSources.readers`/`viewOf`/`actorView`;
  - a new `BookSources.secretaries(meetingId)` (the secretaries in office) if no such reader exists;
  - E03's `MyBookReads` for "current copy";
  - `FileContents` for export.
- **Events:** `AnnotationShared(tenantId, meetingId, authorId, recipientId)` is published in the transaction, once for each person to tell (ids only: the payload rule allows no lists). `AnnotationNotices` sends `BOOK_NOTES_SHARED` to each new recipient, once per request. There is no event for edits.
- **Tests:** `PaperAccessArchTest` gains "only `book.annotate` reads the annotation tables, and `search` never depends on it".
- **As built (T3):**
  - **Classes:** `AnnotationShares` (who may be named, the audit and notices of a batch's changes of audience, the shared list, the recipients) and `AnnotationShareStore` (jOOQ: `book_annotation_recipient` read and rewritten, and the shared candidates of one reader) in `book.annotate`; `AnnotationNotices` in `book.notice`; the event `com.memo.book.AnnotationShared`.
  - **`BookSources` gains** `secretaries(meetingId)` (the forum's SECRETARY seats in office today) and `readerViews(meetingId, users)` (what each of them who reads the meeting today sees of its latest revision; the others left out). Both are read at every use, so "the secretary" is whoever is in office when read.
  - **The event** is `AnnotationShared(tenantId, meetingId, authorId, recipientId)`, one for each person told (T7: the ids-only payload rule, `EventPayloadRulesTest`, allows no lists, and the listener never needed the notes' ids): the batch resolves the people to tell (newly named members, and the secretaries in office when the secretary flag is newly set; not the author; only those who read the meeting and see one of the notes' items now), so the listener only sends. Withdrawals and deletions tell nobody.
  - **The notice kind is `MEETING_BOOK_NOTES_SHARED`** (the `MEETING_` prefix gives it the meeting's second line, as `MEETING_BOOK_READY`), with the mail template `BOOK_NOTES_SHARED` (en and ar). Parameters `author`, `committee`, `date`, `organisation`, `link` (`/meetings/{id}?copy=mine&panel=notes`).

## 3. API
Base `/api/v1/meetings/{meetingId}/book`, as E03:
- Problem Details;
- 404 for a meeting the caller does not see;
- `Cache-Control: no-store` on every answer;
- the contract is regenerated in T2–T4.

| Endpoint | Who | Answer | Budget |
|---|---|---|---|
| `GET …/annotations?copy={copyId}` | Owner of the copy, while `servesCopy` | `{mine[] {id, type, page, colour, body, audience, updatedAt}, shared[] {id, type, page, colour, body, author {id, name}, updatedAt}, elsewhere[] {id, type, colour, text?, quote?, madeOnRevision, itemNumber?}}`. `mine` and `shared` are placed in this copy (page given). `elsewhere` is the caller's visible annotations not placed in it (invariant 2). On an earlier copy, `shared` is empty. | p95 < 150 ms with 2,000 own and 500 shared |
| `POST …/annotations/ops` `{ops[] ≤ 100}` | Any reader, on their own annotations | `{results[] {opId, status: APPLIED \| DUPLICATE \| REJECTED, code?}, annotations[] (folded state of those touched, placed in `copyId` when the batch names one)}`. One transaction; each operation stands alone. Codes: `COPY_NOT_SERVED`, `PAGE_RANGE`, `UNKNOWN_ANNOTATION`, `OP_CONFLICT`, `CLOCK` (≤ CREATE's), `NOT_SHAREABLE`, `NOT_A_READER`, `TOO_MANY` (5,000), `BODY` (shape or limits). 422 for a malformed batch. `opId` is the idempotency key. Rate limit `ANNOTATION_OPS_PER_USER` 120 batches a minute. | p95 < 300 ms for 100 operations |
| `GET …/annotations/ops?after={seq}&limit≤500` | The author | `{ops[] {seq, opId, annotationId, kind, clock, device, payload?}, next?}`: the author's feed for 6b. Operations of hidden annotations (invariant 2) are left out until they are visible again. | p95 < 200 ms for 500 |
| `GET …/annotations/recipients` | Any reader | `{members[] {userId, name}, secretary: bool}`: the meeting's readers but the caller. `secretary` is true when the meeting has one in office. | < 100 ms |
| `GET …/book/copies/{copyId}/annotated` | The owner. Current copy only; policy `PRINT_AND_DOWNLOAD` (ADR-0080) | The copy with the caller's placed annotations as PDF annotations. Fixed name `board-book-revision-{n}-notes.pdf`. 403 `DOWNLOAD_NOT_ALLOWED`. Rate limit `ANNOTATION_EXPORT_PER_USER` 10 an hour. Q1 decides whether it streams or runs as a job (a job: as built, T4, below). | first byte < 3 s at 1,500 pages and 1,000 annotations |
| `POST …/book/copies/{copyId}/prints` (E03, extended) | As E03 | Adds `withNotes: bool` to the request and the audit | as E03 |

- **As built (T2):**
  - **Package `book.annotate`:** `AnnotationController`, `AnnotationOps` (the transaction, rate and audit), `AnnotationBatch` (one batch's operations, in order, written set-based at the end), `AnnotationFold`, `AnnotationBody`, `AnnotationJson` (stored JSON and the duplicate hash), `AnnotationReads`, `AnnotationAccess` (with `AnnotationAuthor` and `AnnotationPlacement`), `AnnotationStore` and `AnnotationLogStore` (jOOQ), `AnnotationApi` (the DTOs). `BookProblems` advises the package too. No `book.annotate` class is used outside it.
  - **Rate:** `ANNOTATION_OPS_PER_USER` is taken after the meeting check (the meeting module's 404 costs nothing) and before the author is read.
  - **Answers, beyond the table:** `SHARE` is accepted by the API and refused `NOT_SHAREABLE` for every annotation until T3. A CREATE whose id exists anywhere (anyone's) is `OP_CONFLICT`, with no hint whose. An operation on an annotation already deleted is APPLIED, kept without its payload and changes nothing (6b's late operations stay idempotent). Past 1,000 operations only the DELETE of an annotation not yet deleted is taken, so a note at its limit can always be removed. A batch names `copyId` to have the touched annotations placed in that copy. 422 for a malformed or unreadable batch, `after < 0` or `limit` outside 1–500.
  - **Feed:** `next` is given when the page scanned `limit` operations; operations of hidden annotations are left out of the page, so a page may hold fewer.
  - **Audit:** `book.annotations.changed` (object `meeting`) with `applied`, `duplicates`, `rejected` and `kind.*`, `type.*` counts; only for a batch that applied something.
- **As built (T3):**
  - **SHARE:** an audience only (any other field, or none, is `BODY`); at most 50 named members after each is kept once (`BODY`); each named member must read the meeting and see the anchor's item now (FULL, not recused, the paper readable), and is never the author, else `NOT_A_READER` for the whole operation (lead's decision: only readers who can see the item). Any SHARE of a BOOK_PAGE annotation, an empty one included, is `NOT_SHAREABLE`. The audience is stored with each member once, in id order (the order `book_annotation_recipient` lists them), so the row and a replay of the operations fold alike.
  - **Recipient rows** are rewritten at the end of the batch for each annotation whose named members changed (deletes and inserts in one JDBC batch); a DELETE removes them all.
  - **`shared[]`** is filled only for the caller's current copy (`AuthorCopy.current`): one statement on `book_annotation_shared_idx` (shared, live, not the caller's, on one of the book's paper versions, named or with the secretary), then in memory: placed in the copy and within the caller's view; the secretaries in office read only when a candidate is shared with the secretary alone; the authors' views (`readerViews`, one call for all authors) must hold the anchor (the author still a reader, not recused, the paper readable); names through `ActorNames`. Sorted by page, then id. A recipient never reads the audience.
  - **`mine[].audience`** carries the named members (`AnnotationStore` reads them for the shared rows only, one statement when any is shared).
  - **`GET …/annotations/recipients`** (`listBookAnnotationRecipients`): any reader (404 otherwise); `members` are the meeting's readers but the caller, sorted by name; `secretary` is true when a secretary other than the caller is in office.
  - **Audit `book.annotation.shared`** (object `book_annotation`, the annotation's id): `meetingId`, `added`, `removed`, `secretary`, `secretaryBefore`. One per annotation whose audience changed, a withdrawal and the DELETE of a shared note included.
- **As built (T4)** (lead's Q1: a background job, its file kept only for its owner):
  - **`POST …/book/copies/{copyId}/annotated`** (`prepareAnnotatedBookCopy`, 202): starts preparing the caller's current copy with their notes. The rule is E03's download (`CopyPrints.downloadable`): 404 for anyone else's copy (an officer's preview included), 403 `DOWNLOAD_NOT_ALLOWED` under PRINT or READ_ONLY and for an earlier version. One under way or ready is answered as it is, without spending the rate; a new one spends `ANNOTATION_EXPORT_PER_USER` (10 an hour, 429 with `Retry-After`). One live preparation per copy and owner (a partial unique index); concurrent starts answer the one that won.
  - **`GET …/annotated/status`** (`getAnnotatedBookCopy`): `{state: NONE | PREPARING | READY | FAILED | DELETED, deletedBecause?: DOWNLOADED | EXPIRED, notes?, name?, expiresAt?}`, for the boards' A6 states. It names no note and no error code. One PREPARING for more than 15 minutes shows FAILED (its job died beyond reviving); one READY past its hour shows DELETED.
  - **`GET …/annotated`** (`downloadAnnotatedBookCopy`): the READY file as `board-book-revision-{n}-notes.pdf`, once. The row is claimed (DELETED, `DOWNLOADED`) in the transaction that checks the rule again; the file streams whole through E03's `BookStreams` (the open audited as `book.annotations.exported`) and is purged right after, whatever happened. 409 `NOT_READY` when none is ready.
  - **The job** `book-annotated-copy` (a step task; `AnnotatedCopyRuns`) checks again for the owner: the copy still served and current, the policy still PRINT_AND_DOWNLOAD (else FAILED `COPY_NOT_SERVED`, `NOT_CURRENT`, `DOWNLOAD_NOT_ALLOWED`). It reads the owner's own visible marks placed in the copy (never notes shared with them), fetches the copy into a run's spool, writes the annotations (`AnnotationExport`, 2-minute limit, `TIME_LIMIT`), stores the file as the generated purpose `book.annotated` (purgeable, `mayRead` false, so the generic files endpoints answer 404), and makes the row READY for an hour with its purge asked for then (`book-annotated-purge`). It runs at most two at once on a node (others come back in 10 s). Anything else is `EXPORT_FAILED`; only the exception's class is logged. `memo.book.exporting=false` turns the scheduling off (the integration tests run the jobs by hand).
  - **Table `book_annotated_copy`** (`book/V4__annotated_copies.sql`): state, error code, why deleted, the file version, counts, the times; RLS forced; `memo_app` may update only the state's columns and may not delete. Book retention (T7) must remove these rows before a copy or meeting it purges (foreign keys).
  - **Print:** `withNotes` (default false) is recorded in `book.copy.printed` and is part of the key's fingerprint only when true, so keys used before T4 stand for what they did.

- **As built (PR #409 review):**
  - **Feed `epoch` and `resync`** (code review B-S7):
    - `GET …/annotations/ops` also answers `epoch`, the meeting's view epoch (`book_meeting.view_epoch`, migration `book/V5__review_409.sql`). A plan raises the epoch whenever the hash of every reader's key changes (`views_sha256`).
    - A client sends the last epoch it saw as `epoch=`. When it differs from the current one, the answer carries `resync: true`, and the client reads the feed again from `after=0` and folds afresh. So the operations of a note hidden for a while are not skipped for good.
    - The epoch is per meeting: a reader may be told to resync for another reader's change.
  - **SHARE** (security M1): a named member must be a reader of the meeting, never the author; otherwise the share is `NOT_A_READER`. Seeing the item is no longer required. Refusing a member who does not see the item revealed a declaration or a restriction. Such a member is never shown the note, nor told of it (placement and view at every read, as above). This replaces T3's "see the anchor's item now".
  - **Recipients** (security M3): for a non-officer, `members` are the committee's members and alternates and the officers (`BookSources.committeeReaders`), so guests and item attendees are not listed. Officers get every reader. `secretary` is as before.
  - **One batch that makes and shares a note** (code review B-S6): it writes the recipient rows, audits `book.annotation.shared` and tells the recipients, as a later SHARE does.
  - **Quota** (security M6):
    - The operations' stored payloads are summed per author and meeting (`book_annotation_log.payload_bytes`), across that member's copies.
    - A batch that adds bytes past 5 MB is refused whole with 422 and field problem `ops`/`QUOTA`, and the web shows "your notes on this meeting are at their limit".
    - A batch that adds none (DELETEs, which clear payloads) is always taken.

### 3.1 Authorisation matrix (new cells)
| Caller | list (own copy) | ops on own | ops on others' | feed | recipients | share to | see shared | annotated export |
|---|---|---|---|---|---|---|---|---|
| Member, guest, item attendee in the audience | ✓ | ✓ | 404 | ✓ own | ✓ | readers, secretary | when invariant 3 holds | by policy (else 403) |
| Member recused from item X | ✓ (X's hidden) | ✓ (X's hidden) | 404 | ✓ (X's left out) | ✓ | ✓ (not on X: their copy has no X pages) | not on X; their shares on X hidden from others | by policy |
| Secretary in office | ✓ | ✓ | 404 | ✓ | ✓ | ✓ | named or "secretary", invariant 3 | by policy |
| Chair, `forums.manage`, officer previewing "as" | as a reader if one; never someone else's | — | 404 | own only | as reader | as reader | as reader | as reader |
| `forum.read` without a seat, outsider, tenant administrator, operator | 404 | 404 | 404 | 404 | 404 | — | — | 404 |
| Another tenant | 404 | 404 | 404 | 404 | 404 | — | — | 404 |

### 3.2 Audit events (ids and counts only)
- `book.annotations.changed`: one per ops batch, with the meeting, the counts by kind and type, and the rejected count. No page, anchor, text or geometry.
- `book.annotation.shared`: annotation id, recipient ids added and removed, the secretary flag. A withdrawal is the same event with recipients removed.
- `book.annotations.exported`: copy, code, the count of annotations, bytes.
  - **As built (T4):** object `book_copy` (the copy's id), recorded at the download's open by its owner: `meetingId`, `bookId`, `ownerId`, `code`, `revision`, `exportId`, `annotations` (the marks written) and `bytes`. Starting, preparing, failing and expiring are not audited (the row keeps them, with no content).
- `book.copy.printed` (E03): gains `withNotes`.

### 3.3 Migrations
- `book/V3__annotations.sql`: four new tables, guards and grants. Expand only.
- No change to E01–E03 tables. E03's `prints` request gains an optional field, so it stays compatible.
- **As built (T4):** `book/V4__annotated_copies.sql` adds `book_annotated_copy` (expand only).

## 4. Behaviour
- **Creating:**
  - The client sends CREATE with `{copyId, page, type, colour, geometry, text?, quote?}`.
  - The server checks that the copy is the author's and served, and that the page is in it. It resolves the anchor from `book_entry` (the entry whose range holds the page).
  - It appends the operation with the next `op_seq` and folds.
- **Reading a copy:**
  - Read the caller's annotations for the meeting (one statement) and the copy's PAPER entries (one statement).
  - Place by `fileVersionId`, then filter by the caller's `Visibility` (one statement, `viewOf`).
  - Shared: annotations with `shared` on this book's file versions whose recipient row names the caller, or `share_secretary` when the caller is a secretary. Filter the authors by readers and recusal. Names come from the directory. At most 6 statements.
- **Withdrawing:** SHARE with fewer members or an empty audience. It takes effect for recipients at their next read (the viewer asks again every 60 s with `mine`).
- **Deleting:** DELETE. The row keeps `deleted_at`; the payloads are cleared as Q2 decides.
- **Export:**
  - Load the copy in file-backed PDFBox. For each placed annotation, map the geometry to user space from that page's crop box and `/Rotate` (formula in ADR-0081), then add:
    - a Highlight with QuadPoints in Z order, plus a Popup when it has text;
    - an Ink with InkList and a border width;
    - a Text (sticky note) with its Popup.
  - Highlight and Ink get `constructAppearances`. Write with `saveIncremental`, so the copy's bytes and its watermark are untouched.
  - **As built (T4):** `AnnotationExport` with `PageBox` and `AnnotationFrame` (ADR-0081's table, checked against PDF.js 6.4.299's `convertToPdfPoint` on a crop box off the origin for each rotation). Each mark is named by its id (`/NM`) and dated by its last change (`/M`). A highlight's QuadPoints and an ink's InkList are exact; their `/Rect` is the one PDFBox's appearance handlers widen to hold the drawing (the highlight's curved ends, the ink's line width). A note is a Text of 20 pt from its point towards the page as shown (`NoZoom`, `NoRotate`) with a 200 × 100 pt Popup kept inside the crop box; a highlight with a note has a Popup too. Ink is one annotation per stroke width (the second named `{id}-2`, and so on), its width in points from the frame's unit. The increment's `/ID` is drawn from the marks' ids and changes, so the same marks write the same bytes (a revived run stores the same file again).
- **Print with notes** (web, E03's raster print): the annotation layer is drawn into each page image. Notes become numbered markers, and a final "My notes" page lists their texts. `withNotes` is recorded.
- **Limits:**
  - 5,000 live annotations per author and meeting;
  - 1,000 operations per annotation;
  - 100 operations a batch;
  - body 64 KiB, text 4,000 characters, quote 1,000.

## 5. Performance budgets
| What | Budget | How |
|---|---|---|
| List for a copy | p95 < 150 ms (2,000 own, 500 shared, 60 readers) | ≤ 6 statements: annotations by `(tenant, meeting, user)`, entries by `(tenant, book)`, shared by `(tenant, meeting, file_version_id) WHERE shared` joined to recipients, `viewOf`, readers, names |
| Ops batch of 100 | p95 < 300 ms | one `FOR UPDATE` on `annotation_log`, set-based insert of the operations, the fold per touched annotation in memory, a batch update |
| Feed of 500 | p95 < 200 ms | keyset on `(tenant, meeting, user, seq)` |
| Export at 1,500 pages, 1,000 annotations | first byte < 3 s, under 128 MiB of heap | file-backed PDFBox, incremental save; measured in T4 |
| Web | First-route JS unchanged | the annotation layer and its panels live in a lazy chunk of their own, loaded with the viewer |

- **As built (T2):** list of 2,000 own p95 **187, 92 and 119 ms** in three runs, in **21 statements** (budget 150 ms; `AnnotationApiIT`, on the shared dev machine, held to twice the budget like the suite's other checks); feed of 500 p95 **81, 66 and 71 ms**; batch of 100 CREATEs p95 **92, 130 and 98 ms**. The 21 statements are E03's `mine` path (the meeting module's 404, the reader's book key and view, their copies, the books and plans) plus the parts and the rows; none grows with the annotations. The rest of the list's time is reading and shaping 2,000 rows and their JSON.
- **As built (T3):** the list of a recipient with **2,000 own and 500 shared** (every one named, half also with the secretary), in **28 statements** (`AnnotationShareIT`, the same machine and rule as T2, tables settled before timing), measured p95 **116, 122, 147, 149, 159, 171 and 223 ms** in seven runs and **554, 703 and 1,153 ms** in three more, each of those taken with many other test JVMs on the machine. The own list alone (`AnnotationApiIT`) measured **110 to 181 ms** in **22 statements** in the same sessions: one more than T2, the shared candidates' statement on `book_annotation_shared_idx`, which finds nothing there. The 6 more of the shared list are the authors' views (`BookSources.readerViews`: the meeting, its revision, their seats, audience rows and clearance, the paper rule's two) and their names; the secretaries are read only when a note is shared with the secretary alone. None grows with the notes. Timed inside the service in three runs, the share path took **12 to 33 ms** a list (candidates 7–13, the authors' views 8–17, names 1–3) and the whole service call 40 to 60 ms; the rest of the p95 is the request around it, mostly writing 2,500 rows as JSON, which the own list pays for 2,000. So the budget holds on a quiet machine and the shared path is a fifth of it; the timers ran only in passing runs (223, 159, 147 ms), so the slow runs are most likely the machine, not proven. The next saving, if T6's polling needs one, is the answer's size, then the authors' views (one call per list today).

- **As built (T4):**
  - **Export:** a 1,500-page copy (CopyVolumeTest's, 1,531 pages, 12.3 MB) with **1,000 marks** (half highlights, three tenths notes, a fifth ink) written in **1,903, 2,021 and 2,247 ms**, live heap **25 MiB**, in a JVM of `-Xmx384m` (`AnnotationVolumeIT`, nightly; the file grew by 2.3 MB). Since the export is a job, "first byte" is the job's writing; the job's whole run adds the copy's fetch and the file's store, which E02's copy job pays alike.
  - **The suite's budget checks (the T3 flake):** `AnnotationShareIT`'s list failed about 3 runs in 10 under load. Timed inside: the service 119–144 ms, writing the 654 KB answer as JSON 6–8 ms, an empty request on the same machine 96 ms in a slow run, so the answer's size was not the cost and leaner rows would not have held it. The checks now follow TESTING_STRATEGY §7: the normal suite holds the lists at a fifth and a quarter of the volume (400 own and 100 shared; 500 own) to twice the budget, with the statement bounds of the volume (they do not grow with the marks); `AnnotationVolumeIT` (nightly, `book-volume` job) holds the design volume to twice the budget and records the p95 to `build/book-volume/annotations-*.json`. Measured there: 2,000 own **118 ms** (22 statements), 2,000 own and 500 shared **184 ms** (28 statements).
- **As built (T5):** the first route is unchanged. `/` is 229,620 bytes by Lighthouse's count, from the same seven scripts (budget 256,000). The layer, tools, card and Notes panel are one lazy chunk, `Annotate-*.js` (40.7 kB, 13.2 kB gzip), which the viewer loads after it opens.
- **Measured at the close (E10 T2; nightly run 50991474884, `AnnotationVolumeIT` in `book-volume`; CI run 50991401207; `epic-10-close-out/log/T02.md`):** at the design volume, 2,000 own **p95 63 ms** (22 statements) and 2,000 own with 500 shared **p95 73 ms** (28 statements), budget 150 ms; the export of a 1,531-page copy with 1,000 marks **1.1 s**, live heap **48 MiB** (budgets 3 s and 128 MiB). The PR suite's reduced volumes: `AnnotationApiIT` p95 12–13 ms, `AnnotationShareIT` 14–16 ms. All met.
- **As built (T6):** the first route keeps its scripts; only the preference's key (`memo.sharedNotes`) is in the framework chunk. `/` is 230,805 bytes by Lighthouse's count, Home 244,253 and `/login` 217,908 (budget 256,000); the growth since T5 is in `home` and `shell`, from the lane's other merged work, with nothing of T6 in them. `Annotate-*.js` is now 63.3 kB (19.0 kB gzip). The viewer reads the list again every 60 s while the current copy is open, for `shared`: one list request a minute per open viewer, within T3's measured budget.

No new background job unless Q1 chooses one. **As built (T4):** Q1 chose one: `book-annotated-copy` and `book-annotated-purge` (§3).

## 6. Screens (boards first: the owner reviews T1's boards before T5 and T6)
The boards are drawn in T1 on E03's `BookViewer`/`BookViewerPhone`, as new tweaks.
- **A1. Tools in the viewer's bar:** Read (default), Highlight, Note, Draw, and a colour choice.
  - Selecting text in Read shows a small bar: "Highlight", "Highlight and add a note".
  - Draw is pen, mouse or finger, with "Done" and "Undo last stroke". 44 px targets.
- **A2. On the page:**
  - highlights in their colour;
  - a note's marker, which opens its text in a popover with Edit, Share, Delete;
  - ink;
  - shared notes from others in a dashed outline with the author's initials, read-only;
  - a page's marks are drawn only when the page is near the screen.
- **A3. The Notes panel** (a fourth side panel beside Bookmarks, What changed and Search):
  - "On this version", by page;
  - "Shared with me", by author;
  - "On an earlier version", with the revision and "Open that version" when it is still served;
  - each row jumps to its page;
  - a "Show notes shared with me" switch (a preference in `preferences.ts`).
- **A4. Share dialog:**
  - "Who can see this note": the readers as a checkable list, and "The secretary";
  - "Only you can see this note until you share it.";
  - "Shared with Ana Silva and the secretary." with "Stop sharing";
  - "Notes on cover and contents pages cannot be shared.";
  - "If you declare an interest in this item, the people you shared it with stop seeing it."
- **A5. Keyboard path** (overview §5):
  - a search result offers "Highlight this";
  - "Add a note to this page" from the page's menu places the note at the page's top right, and it can be moved with the arrow keys once selected;
  - every annotation is reachable from the Notes panel;
  - Draw needs a pointer, which is the essential exception (WCAG 2.5.7). Its alternative is a note.
- **A6. Print and export:**
  - E03's print dialog gains "Include my notes";
  - "Download with my notes" sits beside Download (only `PRINT_AND_DOWNLOAD`);
  - a notice for shared notes: "{name} shared notes with you on the board book for {committee}", linking to `/meetings/{id}?copy=mine&panel=notes`.
- **A7. States:**
  - none yet: "Select text to highlight it, or choose Note or Draw.";
  - saving offline: "Not saved yet. We will keep trying." (a retry queue in memory, with no Web Storage of content);
  - a rejected operation: "This note could not be saved: the page is no longer in your book.";
  - phones: the Notes panel is a bottom sheet, and the tools sit in the ⋯ menu.
- **Kit:** the existing kit; en and ar (marks mirror nothing; geometry is the page's); polite announcements ("Highlight added on page 42", "Note shared with 2 people").
- **As built (T5)** (A1, A2, A3 without Shared with me, A5, A7; `log/T05.md`):
  - **The code** is in `components/doc-viewer/annotate/`, its own lazy chunk. `DocPages` reports each drawn page to `PageViews`: its frame, text layer, a marks element and its size. The layer draws into that element, so only pages near the screen carry marks.
  - **Placement:** the frame is a fraction of PDF.js's viewport, checked against `convertToViewportPoint` for each rotation. Marks are placed in percentages, so they keep their place at 50–400 % (`ZOOMS` gains 4) and on rotated pages.
  - **Highlights** multiply with the drawn page. `.doc-viewer-marks` has no stacking context, so the blend reaches the canvas.
  - **The tools** sit in a row under the bar on desktop. On phones they are in the ⋯ menu, with a strip at the bottom.
  - **A mark's card** works for all three kinds, with Edit and Delete (Delete asks first). It shows Not saved yet, and when refused, Copy the text and Discard.
  - **Saving:** operations go through an in-memory queue:
    - batches of up to 100, one at a time;
    - UUIDv7 ids, a device id, and a clock of `max(last + 1, now)`;
    - retries at 2, 4, 8… s, up to 30 s, and at once when the browser is back online;
    - nothing in Web Storage.
  - **The Notes panel** (`?panel=notes`): Mine, by page with the item's title, and Earlier, with "Open revision n". The list is read once per copy; T6 polls the shared marks.
  - **Keyboard:**
    - "Add a note to this page" places a note at the top right; the arrows move it and Enter writes it;
    - a marker moves with the arrows, saved 700 ms after the last press;
    - every mark can be reached from the panel;
    - "Highlight this" sits under the chosen search result;
    - Escape closes the annotations' things before the panel.
  - **Only the current copy offers the tools.** An earlier copy shows its marks and lists them.
- **As built (T6)** (A2's shared marks, A3's Shared with me, A4, A6; `log/T06.md`):
  - **Share** is on a saved mark's card on the current copy. The dialog lists "The secretary" and the readers from `recipients`, shows who can see the note now, and offers Share or Save, and Stop sharing once shared. The SHARE is sent at once, not through the retry queue: NOT_A_READER keeps the dialog open ("Someone you chose cannot see this item now."; since PR #409 only for someone who no longer reads the meeting), NOT_SHAREABLE says that notes on cover and contents pages cannot be shared. The own card says "Shared with {names}."
  - **Shared marks** are drawn on the current copy: highlights with a dashed outline, ink at 85 %, a marker with the author's initials ("{name}'s note, shared with you"), and a read-only card. The list is read again every 60 s; only `shared` is taken from it.
  - **Shared with me** is a tab of the Notes panel, by author, with the switch "Show notes shared with me on the pages" (`memo.sharedNotes`). The notice's link `?copy=mine&panel=notes` opens it when the copy has shared notes.
  - **Print:** "Include my notes" (off each time) draws the reader's own marks into each page image on a canvas and adds a "My notes" page of the numbered notes, as text; the print is recorded `withNotes`. Notes shared with the reader are not printed.
  - **Download with my notes** (PRINT_AND_DOWNLOAD, current copy): Download becomes a menu; the file is prepared by T4's job and followed in a band under the bar (preparing, ready with its deletion time, expired, failed), the status asked every 3 s while preparing; Download fetches it once.
  - **Not built:** the dialog's "What the last page looks like" preview, and "on {date}" on a shared card (the list has no share date).

## 7. As built (T7): the close
- **Seed:** on the BRC's "Quarterly risk review", a demo job after start-up waits for the readers' copies, then gives Demo Director a highlight with a note and a drawing on the liquidity update, a note shared with the secretary on the continuity test, and a highlight with a note on "Risk appetite statement 2027" (`BookSeeding.mark`, one batch through `AnnotationOps` as the web sends it). E03's seeded late change then replaces that paper, so the first three are carried into his new copy and the last is listed under "Earlier".
- **Visual baselines and the test results:** see `log/T07.md`.
- **The shared list at volume is recorded, not optimised:** 2,000 own and 500 shared, p95 **184 ms** in 28 statements (`AnnotationVolumeIT`, nightly, held to twice the 150 ms budget), against 118 ms for 2,000 own alone. The share path is 12–33 ms of a 40–60 ms service call (T3's timers); T4 measured the answer's JSON at 6–8 ms and an empty request at about 96 ms on the loaded machine, so the rest is the request around the service, not the sharing. No plain change brings it under 150 ms on that machine; the next levers stay the answer's size and the authors' views (one call per list).
- **Retention:** nothing deletes annotations today. When Phase 7 purges a meeting's books, it deletes `book_annotation_recipient`, `book_annotation_op`, `book_annotation`, `book_annotation_log` and `book_annotated_copy` first, as the schema owner (`memo_app` has no DELETE on them; the foreign keys to `book`, `book_copy` and `book_meeting`). Runbook "Retention".
- **ADR:** ADR-0081 and its ADR-0062 amendment are accepted.
- **Docs:** runbook `board-books.md` "Annotations" (privacy, sharing, recusal, export, codes, honest limits) and the audit rows; ASVS rows V8, V14, V15 and V16 for E04; `demo-notes.md`.
- **Carried:** the manual keyboard and screen-reader pass over highlights and notes by a person (overview §5), as in earlier epics.
