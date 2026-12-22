# E03 Secure book viewer — design

> Step 3 of `AGENTS.md §5`. Decision: ADR-0080 (`docs/adr/0080-book-viewer-policy.md`, accepted at T7). Research: `research.md`. This builds on E01 and E02 as built: books, `book_entry`, `book.text`, the copies, `BookAccess.servesCopy`, `BookChange`, `CopyNotices`, `DocViewer`/`DocPages`/`DocOutline`.

**Out of scope:**
- annotations (E04);
- following the meeting live (E07 calls this epic's "open at item"; E08 reuses the viewer);
- offline download for the director app (6b);
- review rooms (E09);
- pages rendered on the server (research §2).

## 1. Domain model

### 1.1 Terms
- **My book:** the caller's current copy, the copy of the book their key gives now (ADR-0078). Its states as the member sees them:
  - **NONE:** no published revision, or the caller is not among the readers. The meeting page shows no card.
  - **PREPARING:** the caller is a reader, but their key has no READY book yet, or their copy is not READY. This includes FAILED: members are never told of failures; officers see them on the panel.
  - **READY.**
- **Earlier versions:** the caller's other READY copies of this meeting that `BookAccess.servesCopy(owner = caller, caller)` still serves, newest first.
- **Book policy** (new, on the committee type version, pinned per meeting like `minutes` and `voting`):
  - `members`: `READ_ONLY` | `PRINT` (default, overview Q3 (b)) | `PRINT_AND_DOWNLOAD`;
  - `idleMinutes`: 5–60, default 15.
  - Null reads as the defaults. Board preset: `PRINT`, 15.
- **Items map:** for a copy, each agenda line its book carries: `{number, itemId?, firstPage, pages, kind: ITEM | PLACEHOLDER}`, from `book_entry`. `itemId` is given only for lines the reader sees as FULL or TITLE. A hidden line's placeholder has a number but no id (§4.3).

### 1.2 Invariants
1. **Members read only their own copies.** Their current copy, plus earlier versions that `servesCopy` still serves. Another person's copy is officers-only (E02, unchanged).
2. **Print and download obey the meeting's pinned policy, and only on the caller's own current copy.** Earlier versions and officers' previews of someone else's copy are read-only.
3. **A print or download is recorded before it happens.** The print record is a POST the viewer must get 201 for. Download is audited in the streaming call.
4. **Search answers only from the copy's own book text.** Hits are page numbers and snippets of that text. The query travels in a POST body and is never logged, audited, put in a URL or echoed in errors.
5. **A late declaration or restriction ends access at once:** `mine` turns PREPARING, and requests for the withdrawn copy (content, search, print, download) answer 404. The open viewer says "no longer available".
6. One open audit per copy and session (E02's `FileServing` open audit), not per range or page.

### 1.3 The viewer's states (client)

```mermaid
stateDiagram-v2
  [*] --> Asking: open (copy=mine | copy id)
  Asking --> Preparing: mine PREPARING
  Preparing --> Asking: after 10 s
  Asking --> Reading: READY, PDF loaded
  Asking --> NotAvailable: 403/404
  Reading --> Reading: page, item, search hit, version
  Reading --> NewerVersion: mine names a newer copy (asked every 60 s)
  NewerVersion --> Asking: Open the new version
  Reading --> IdleClosed: no input for idleMinutes (or the tab hidden that long)
  IdleClosed --> Asking: Open again
  Reading --> NotAvailable: a range answers 404 (withdrawn)
  Reading --> SignedOut: 401 session-ended
  NotAvailable --> [*]
  SignedOut --> [*]
```

Closing the book means `pdf.destroy()`, cleared canvases and text layers, and the print container emptied. Nothing of the book stays in the page.

### 1.4 ERD (the only schema change)

```mermaid
erDiagram
  forum_type_version {
    jsonb book "new: {members, idleMinutes}; null = defaults"
  }
  forum_type_version ||--o{ meeting : "pinned version"
  meeting ||--|| book_meeting : ""
  book ||--o{ book_entry : "items map"
  book ||--o{ book_copy : ""
```

## 2. Modules and events
- **`forum`:**
  - `BookPolicy` (members, idleMinutes, checks `RANGE`);
  - `ForumTypePolicy.book`, pinned per meeting;
  - presets, the request and response, the changes view, the audit summary.
  - The same plumbing as `voting` (E05 T1) and `minutes`.
  - **As built (T2):**
    - `forum/BookPolicy.kt`: `BookPolicy {members, idleMinutes}` (defaults PRINT and 15, `BOARD` the Board preset's), `MemberBookUse` (moved here from `book/api`, with `mayPrint` and `mayDownload`), and `BookChecks` under `book/…`.
    - `ForumTypePolicy.book`, `ForumTypeSettings.book`, the version store (`forum_type_version.book`, null reads as the defaults), the request (absent reads as the defaults) and the response (required), the audit summary (`book=…` in the version's canonical text) and the Board preset, exactly where `voting` sits.
    - **Checks:** `book/idleMinutes` `RANGE` (5 to 60), and `ABOVE_SESSION_IDLE` when the minutes are above the organisation's "Sign out after inactivity" (`SecuritySettings` `IDLE_MINUTES`, default 30) whenever a version is checked: at create, save, submit and approval. Members cannot read the session's limit (§4.2), so this keeps the viewer's idle close within it. A later lower session limit does not reopen published versions: the server session still ends first.
    - **The seam is gone:** `book/api/BookPolicies.of(meetingId)` reads the meeting (`Meetings.find`) and its pinned version's `book` in one statement (`ForumPolicies.book(forumId, typeVersion)`), and answers it with the minutes clamped to 5–60; a meeting it cannot read has the defaults. The tests set a meeting's policy on its pinned version in the database (`BookFixture.bookPolicy`), not in memory.
- **`book`:**
  - a new `api/MemberBookController`, because `BookController` is at detekt's limit;
  - `api/MyBookReads`;
  - `api/BookSearch`;
  - `api/CopyPrints`.
  - `book` reads the pinned policy through the forum API it already uses through `meeting`.
- **Events:** none new. `BookCopyReady` → `CopyNotices` is switched on (`memo.book.copy-notices` default **true**). The notice link becomes `/meetings/{id}?copy=mine`.
- **`files`:** `FileServing` serves with `attachment` disposition for the download (check its seam; add an argument if needed, used only by `book`).

## 3. API
Base `/api/v1/meetings/{meetingId}/book`. Problem Details. 404 for a meeting the caller does not see (`MeetingViewers.of`). `Cache-Control: no-store` on every answer.

| Endpoint | Who | Answer | Budget |
|---|---|---|---|
| `GET …/book/mine` | Anyone who sees the meeting | `{state: NONE \| PREPARING \| READY, copy?: CopyDetail, versions[] {copyId, revision, issuedAt}, policy {members, idleMinutes}}`. `CopyDetail` = `{copyId, revision, issuedAt, pages, code, current: true, items[] (§1.1), changes?: {fromRevision?, items[] {number, itemId?, title?, flags, firstPage?, oldNumber?, papersRemoved?}, removed, details}}`. Change texts come from the `to` plan (E02's `BookChangeReads`, the reader's own view). | < 150 ms |
| `GET …/book/copies/{copyId}` | The owner, when `servesCopy`; officers as E02 (no `changes` titles beyond their view) | `CopyDetail` (`current` false for an earlier version) | < 100 ms |
| `GET …/book/copies/{copyId}/content` (extended) | Adds the owner: their current copy, or an earlier one `servesCopy` serves | The PDF with ranges; `book.copy.opened` once per session | first byte < 100 ms |
| `POST …/book/copies/{copyId}/search` `{q}` (a read; POST keeps the words out of URLs and access logs, `AGENTS.md §3.4`) | The owner (current or served earlier copy) | `{hits[] {page, before, match, after}, total, truncated}`: at most 100 hits, about 60 characters either side, case- and accent-insensitive (NFKC, case fold) literal match, whitespace collapsed. `q` is 2–100 characters, else 422 `QUERY_LENGTH`. Rate limit `BOOK_SEARCH_PER_USER` 60 a minute. | p95 < 500 ms at 1,500 pages |
| `POST …/book/copies/{copyId}/prints` `{from, to}` | The owner, current copy, policy `PRINT` or `PRINT_AND_DOWNLOAD` | 201 `{pages}`. 403 `PRINT_NOT_ALLOWED`; 422 `PAGE_RANGE` (outside 1..pages, or more than 300 pages); 404 not served. `Idempotency-Key` required. Rate limit `BOOK_PRINT_PER_USER` 20 an hour. | < 100 ms |
| `GET …/book/copies/{copyId}/download` | The owner, current copy, policy `PRINT_AND_DOWNLOAD` | The PDF as `attachment; filename="board-book-revision-{n}.pdf"` (no title or name). 403 `DOWNLOAD_NOT_ALLOWED`. Rate limit `BOOK_DOWNLOAD_PER_USER` 10 an hour. | first byte < 100 ms |
| `GET/PUT /api/v1/forum-types/…/versions/…` (extended) | As today (maker-checker) | `book {members, idleMinutes}`. Checks: `RANGE` on idleMinutes. | as today |

- Officers' endpoints are unchanged. The panel's "Open the book" opens `?copy=mine` once `myCopyId` is set.
- Contract regenerated (`updateContract`, `generate:api`) in T2–T4. The screen tasks change no contract.
- **As built (T3):**
  - `book/api/MemberBookController`: `getMyBook` (`…/book/mine`) and `getBookCopy` (`…/book/copies/{copyId}`). The copy's PDF stays `BookController.getBookCopyContent`, which now serves the copy's owner too (`MyBookReads.servable`); officers keep E02's path (`CopyViews.servable`).
  - `book/api/MyBookReads`: `mine`, a copy's detail and the owner's serving rule. A member's own copy is served only while `BookAccess.servesCopy(plan, view, view, false, own = true)` holds with their view now; someone else's copy is refused before anything of its owner is read. Officers' detail of someone's copy follows E02's rule.
  - The reader's book is found by `BookPlanner.readerOf` (it replaced `keyOf`): the key and the view in one go, and null for someone who is not among the meeting's readers (`BookSources.readerView`). Every caller of `keyOf` already checked the readers first, so nothing else changed.
  - The items map comes from the plan (numbers, kinds, titles) and `book_entry` grouped by item (`BookReads.places`: first page and pages over the PAPER, PLACEHOLDER and UNAVAILABLE entries). An item without papers has no `firstPage` and 0 pages. `itemId` is given when the line is not a hidden placeholder and the reader's view shows it FULL or TITLE (a recused line is FULL with the recusal, so it keeps its id).
  - Response names: `MyBookResponse` (`state`, `copy`, `versions` as E02's `CopyVersionResponse`, `policy`), `CopyDetailResponse`, `BookLineResponse`, `CopyChangesResponse`, `CopyChangedItemResponse`, `MyBookPolicyResponse` (`members`: `MemberBookUse`).
  - **The policy is a seam until T2:** `book/api/BookPolicies.of(meetingId)` answers the default (PRINT, 15) for every meeting. T2 replaces its body with the meeting's pinned committee type version.
  - `memo.book.copy-notices` is on by default (`application.yml`, `MEMO_BOOK_COPYNOTICES`); the notice links to `/meetings/{id}?copy=mine`.
- **As built (T4):**
  - `MemberBookController`: `searchBookCopy` (`POST …/copies/{copyId}/search`), `printBookCopy` (`POST …/copies/{copyId}/prints`), `downloadBookCopy` (`GET …/copies/{copyId}/download`). All three act only on the caller's own copy, through `MyBookReads.own` (owner = caller, READY, served by the rule with their view now, and `current` = the copy's book key is their key now). Anyone else's copy, an officer's preview included, is 404 before anything of its owner is read.
  - **Search** (`book/api/BookSearch`, `SearchScan`):
    - One streaming decrypt of the book's `book.text` through `FileContents`, outside any transaction. The text is fed line by line to the scan, which stops the stream after the 101st match or after 2 s.
    - Folding: NFKD; combining and enclosing marks removed, which also makes Arabic vowel marks and the hamza on alef not matter; case folded (upper, then lower, so ß matches ss); format characters (soft hyphen, ZWJ/ZWNJ) and the Arabic tatweel removed; every run of white space is one space.
    - `q` is 2–100 characters (code points, trimmed), else 422 `QUERY_LENGTH` on the field `q`, never echoed.
    - Hits are cut from the page as written, 60 characters either side, never splitting a character. `total` is the hits listed (≤ 100); `truncated` means more matches exist, or the 2 s limit stopped the scan.
    - Not audited. The Micrometer timer `memo.book.search` carries no tags.
  - **Print** (`book/api/CopyPrints`):
    - The order of answers: 404 (not theirs or not served), then 403 `PRINT_NOT_ALLOWED` (policy READ_ONLY, or an earlier version; the detail says which), then 422 `PAGE_RANGE` (field `to`: outside 1..pages, or more than 300), then 429, then the idempotent record.
    - The checks run once in a read transaction before the rate is counted, and again with the audit in one write transaction.
    - `Idempotency-Key` is required; the same key with another range gets 422.
    - `book.copy.printed` holds meetingId, bookId, ownerId, code, revision, from, to and pages.
  - **Download:**
    - The same checks with 403 `DOWNLOAD_NOT_ALLOWED` (policy not PRINT_AND_DOWNLOAD, or an earlier version).
    - `book.copy.downloaded` (meetingId, bookId, ownerId, code, revision, bytes) is recorded before the stream.
    - It streams through `BookStreams.stream(…, attachment)` as `attachment; filename="board-book-revision-{n}.pdf"`. The whole file is sent every time: `Range`, `If-Range` and `If-None-Match` are ignored, so one request is one recorded download. Reading it also counts as an open (`book.copy.opened`, once per session).
    - `FileServing.serve` gained an `attachment` argument (the files seam, used only by `BookStreams`).
  - **Rates:** `BOOK_SEARCH_PER_USER` 60 a minute, `BOOK_PRINT_PER_USER` 20 an hour, `BOOK_DOWNLOAD_PER_USER` 10 an hour. They are counted only once the copy is the caller's and the use is allowed, so a 404, 403 or 422 costs nothing.
  - **Policy:** still the seam `BookPolicies.of`. Its `pinned` map is written only by tests, until T2. `MemberBookUse.mayPrint` and `mayDownload` say what each policy allows.

### 3.1 Authorisation matrix (new cells)
| Caller | mine | copy detail: own | copy detail: someone's | search / print / download: own current | search: own earlier | print, download: earlier or someone's |
|---|---|---|---|---|---|---|
| Member, guest, item attendee in the audience | ✓ | ✓ if served | 404 | search ✓; print and download by policy (else 403) | ✓ if served | 403 earlier (own); 404 someone's |
| Member recused from an item | ✓ (their view) | ✓ if served | 404 | as above (their book has the placeholder) | ✓ if served | as above |
| Secretary, chair, `forums.manage` | ✓ (own copy if a reader) | ✓ | as E02 (✓ if ⊆ own view, unrecused) | as members, on their own copy | ✓ | 404 someone's (preview is read-only) |
| `forum.read` without a seat, outsider | NONE (sees the meeting) or 404 | 404 | 404 | 404 | 404 | 404 |
| Another tenant | 404 | 404 | 404 | 404 | 404 | 404 |

### 3.2 Audit events (ids, codes and numbers only)
- `book.copy.opened` (exists): it now also covers members.
- `book.copy.printed`: copy, owner, code, from, to, pages.
- `book.copy.downloaded`: copy, owner, code, bytes.
- Search is not audited, since reading is audited at document open (`AGENTS.md §3.3`). A metric `memo.book.search` (count and time, no query) covers it.
- `forum.type.version.*`: the existing events; their summary gains `book`.

### 3.3 RLS and migrations
- `forum/V11__book_policy.sql`: `ALTER TABLE forum_type_version ADD COLUMN book jsonb CHECK (… object, ≤ 1 KB)`. Expand only; null reads as the defaults. The number follows the voting lane's `V10__voting_policy`, and the lead renumbers at merge.
- No new table: prints and downloads live in the audit. RLS is unchanged; the existing tables' policies cover every read.

## 4. Behaviour

### 4.1 Opening
- **The address:** `?copy=mine`, or `?copy={copyId}` for an earlier version. The viewer can also open at a place with `&item={itemId}` or `&page={n}`.
  - `item` → the item's `firstPage` from the items map. An item without pages in the book ("No papers") opens at the contents with "Item 5 has no papers in your book."
  - `page` is clamped to 1..pages.
- **For E07:** `useBookViewer(meetingId).open({item})` and `goToItem(itemId)` on the open viewer. E07's `useCurrentItem` calls them later; nothing live is built here.
- **The notice** lands on `/meetings/{id}?copy=mine`: the meeting page with the book open, so Back returns to the meeting.
- While the viewer is open, `mine` is asked again every 60 s. A newer current copy shows a bar: "A new version of your book is ready (revision 4). Open it". The book is never swapped under the reader.

### 4.2 Idle and session
- **Idle:** no pointer, key, wheel or touch for `min(policy.idleMinutes, the session's idle minutes)`, or the tab hidden that long. The viewer then closes the book (§1.3) and says "The book was closed after 15 minutes without use." with "Open it again". The page under it stays.
- **Session end:** any 401 `session-ended` (from a range request or the 60 s ask) clears the book first, then the app's "You were signed out" flow runs (ADR-0023 amendment).
- **The real boundary is the server session's idle and absolute limits.** The viewer's idle protects an unattended screen.
- **As built (T5):**
  - **The address:** `copy` is the reader's own copy (`mine`, or an earlier copy's id), with `item` (else `page`) and `panel` (`bookmarks`, `changes`, `info`) read only beside it. The officers' panel's Open the book now opens `?copy=mine` in the same viewer, so E02's "· your copy" title is gone: every reader's title is "Board book · {meeting} · revision n".
  - **E07's hook:** `useBookViewer()` (`features/meetings/page/my-book.ts`) gives `open({item, page, copy, panel})`, `goToItem`, `goToPage` and `close`. `goToItem` and `goToPage` move an open viewer without touching the address.
  - **An item with no papers** opens at page 2 (the contents, after the one-page cover) and says "Item 5 has no papers in your book." politely.
  - **The idle limit** is the policy's `idleMinutes`, clamped to 5–60. The members' API does not give the session's idle minutes, so "never longer than the session" is the policy's own rule (T2 checks it), not the viewer's.
  - **Asking:** the card asks `mine` once and does not poll, so an open meeting page does not keep the session alive. The viewer asks every 10 s while the copy is being prepared and every 60 s while it is open, and stops once it has closed after idling or the copy is no longer available.
  - **The book never swaps under the reader:** the copy opened stays until the reader picks another (Open it, the versions menu, or Open it again, which takes the current copy).
  - **One document closes before the next opens:** PDF.js shares one worker per port and refuses a new document while an earlier one's `destroy()` is pending. `usePdfDocument` now waits for those first. The versions swap documents in one commit; the e2e journey found it.

### 4.3 Recusal and the items map
- Every member answer is built from the caller's own copy, whose book is their own view (ADR-0075). The changes come from the `to` plan (ADR-0078 invariant 5).
- The items map gives `itemId` only for lines the caller's agenda view shows as FULL or TITLE (`BookSources.viewOf`). A hidden line's placeholder is a number, as its page says.
- Search reads the copy's book's text file, which holds only that view.

### 4.4 Printing and downloading (ADR-0080)
- **Print** (policy allows):
  - the dialog offers "This item" (when one is in view), "Pages from–to" and "The whole book" when it has ≤ 300 pages;
  - POST `prints`, then each page is drawn to a 150 dpi JPEG `data:` URL into a print-only container, with progress and Cancel, then `window.print()`, then the container is emptied.
- **Not allowed:**
  - no Print button;
  - while the viewer is open, the browser's print shows only "This book cannot be printed. Printing is turned off for {committee}.";
  - Ctrl/Cmd+P in the viewer says the same in a dialog.
- **Download:** a link to `…/download`, shown only for `PRINT_AND_DOWNLOAD` on the current copy.
- **The policy line**, always in the viewer's information panel, in plain words:
  - "Your name is on every page. Printing is recorded."
  - or "This book can be read here only. Your name is on every page."
  - plus "No setting can stop screenshots or photos."
- **As built (T6):**
  - **Where it lives:** `components/doc-viewer/` (inside the viewer's lazy chunks): `book-search.tsx` (the panel), `search-marks.ts` (folding and the marks), `book-print.tsx` (the dialogs and the print-only container), `book-print.css`, and `book-tools.ts` (the search state, the print range rules, drawing into the container, the download's address). `DocPages` gains `marks` (the words to mark) and `draw` (a page drawn as a JPEG while the document is loaded). `BookViewer` imports no PDF.js: the drawing stays in `DocPages`' chunk.
  - **Search:** a panel of its own (`?panel=search` opens it; the words never go in the address). The field takes the focus; 2–100 characters are checked before asking (422 reads the same). The status line is polite: "12 results", "Showing the first 100 results" (with "Add words to narrow the search."), "No results for “…”." (with why scanned words may be missed). A 429 says "You have searched this book many times in the last minute. Try again in a minute."; a 404 or 401 goes the viewer's way ("no longer available", signed out).
    - The results stay while the copy is open, so the panel reopens with them. Choosing one moves the pages there (on phones the sheet closes and the pages take the focus; on desktop the focus stays in the list) and marks the words.
    - **Marks:** every match on the pages drawn, through `CSS.highlights` (`book-search`), painted see-through over the text layer (`doc-viewer.css`). The words are folded as `SearchScan` folds them (NFKD, marks, format characters and the tatweel dropped, upper then lower case, white space collapsed); a line break in the text layer counts as a space, so a match across lines is marked. Closing the Search panel clears the marks; a result chosen on a phone keeps them.
    - **Keys:** F (not while typing in a field or in a menu) and Ctrl/⌘+F open Search and focus its field (selecting its words when it was open). Escape closes the panel first. The page keys (PageUp, Home, End) and the zoom keys leave fields alone.
  - **Print** (on the current copy under PRINT or PRINT_AND_DOWNLOAD; the bar's Print, the phone's More menu, or Ctrl/⌘+P):
    - "This item" is offered when the page in view belongs to an item (from the items map, the innermost when lines nest), with "Item 5 · {title}: pages 12–30 (19 pages)", the title taken from the copy's bookmark. Otherwise "Pages" is chosen, from and to the page in view. "The whole book" is offered only up to 300 pages. A range outside the book or over 300 pages says "Give pages from 1 to 50, at most 300 at a time." under the fields, and nothing is recorded.
    - Print posts `prints` with a new `Idempotency-Key`. 429 says "You have printed from this book 20 times in the last hour. Try again later."; 403 "Printing is turned off for this book."; 404 or 401 go the viewer's way.
    - Then "Preparing to print" counts the pages ("Preparing 12 of 19 pages", a progress bar, Cancel). Each page is drawn at 150 dpi (within the canvas limit) on a canvas of its own, made a JPEG `data:` URL (quality 0.85), decoded, and put in `.book-print-pages`, a container outside the app's root; the canvas is released at once. Once all are there, `<html>` gets `book-printing` and `window.print()` runs.
    - **Afterwards:** the container is emptied on `afterprint`, or else on the reader's next pointer or key input (for a browser whose `print()` does not wait for its dialog), and always when the copy changes, the book closes after idling or the viewer closes. Cancel stops the drawing and empties it. A page that cannot be drawn says "The pages could not be prepared. Your print was recorded; try again." (a 404 or 401 goes the viewer's way).
  - **The print stylesheet** (`book-print.css`): while the viewer is open `<html>` carries `book-open`, and the printer gets only `.book-print`. Without `book-printing`, that is a sentence, never the pages, even when printing is allowed, so every print is recorded first:
    - READ_ONLY: "This book cannot be printed" and "Printing is turned off for the {committee}.";
    - an earlier version: "Earlier versions cannot be printed or downloaded.";
    - otherwise: "To print from your book, use Print in the book viewer. Each print is recorded."
    - With `book-printing`, one page image to a sheet on the named page `book-pages` (no margins, the image fitted to the sheet).
  - **Ctrl/⌘+P when printing is not allowed:** "This book cannot be printed", "Printing is turned off for the {committee}. Your name is on every page of your copy, and opening it is recorded.", Close. On an earlier version: "This version cannot be printed", "Earlier versions cannot be printed or downloaded."
  - **Download** (PRINT_AND_DOWNLOAD, current copy): the bar's Download (the phone's More menu) follows a link to `…/download` with `download="board-book-revision-n.pdf"`, and says "Downloading board-book-revision-2.pdf. The download is recorded." The server's refusals (403, 429) show only in the browser's downloads, since the file is not fetched into the page.
  - **The committee type's Board book section (B6, T6 part 2):** the last section of the editor's Meetings tab (`features/forum-types/BookSection.tsx`), reviewed with the rest of the version and read only for the reviewer and on published versions.
    - "What members may do with their copy": Read only, Print "(the usual)", Print and download, each with its hint as the radio's description.
    - "Close the book after [15] minutes without use", with the board's hint; 5 to 60 is checked before saving ("Board book, Close the book after: Between 5 and 60." in "Fix these before saving:"), and the server's `RANGE` and `ABOVE_SESSION_IDLE` show under the field.
    - "In words" and "Example" ("A member opens the book at 14:00 and leaves the desk at 14:05: the book closes at 14:20.", times in the reader's locale, 24-hour), shown while the minutes are in range; "What these settings do, and do not do" (four lines); the pinning note.
    - **Changes:** "Board book: what members may do with their copy" (Read only, Print, Print and download) and "Board book: close the book after" ("10 minutes without use").
    - Its words load with the `forumBook` catalogue part, on the committee type pages only.

## 5. Performance budgets
| What | Budget | How |
|---|---|---|
| Page 1 visible after Open (NFR P2) | **< 2 s** for a 1,500-page copy | ≤ 8 ranges, ≤ 1 MB (E01's Node check, now also run on a copy); a Playwright timing under a 20 Mbit/s, 40 ms profile on the volume copy (nightly) |
| `GET …/mine` | < 150 ms | `viewOf` (one statement), the copy by `(tenant_id, user_id, book_id)`, entries by `(tenant_id, book_id, position)`, change by id; ≤ 6 statements |
| `GET …/copies/{id}` | < 100 ms | as above, without the versions |
| Search | p95 < 500 ms at 1,500 pages | one streaming decrypt and scan of `book.text`, stopping after 100 hits; nothing cached |
| `POST …/prints` | < 100 ms | access, policy and audit in one transaction |
| First-route JS (NFR P5) | unchanged (≤ 256,000 bytes) | the viewer, search, print and idle code stay in the lazy `DocPages` chunk; the meeting card is a few hundred bytes |

No background jobs are added.

- **As built (T5), the first route (NFR P5):** the card and the viewer are chunks of their own (`BookCard`; `MyBook` with `BookViewer`; `DocPages` as before), and the meeting route gains only two `lazy()` imports. The budget spec passes: `/` 229,587 bytes, Home 239,262, `/login` 217,992 (budget 256,000). No T5 code is in the first route's chunks.
- **As built (T5), page 1 (NFR P2), local probe only:** a 1,405-page copy on the local stack, behind Chrome's 20 Mbit/s and 40 ms profile, measured from the click on Open the book to page 1's canvas. Cold (the viewer's code not yet fetched): **2.56 s**. Most of that was code: the 443 KB PDF.js chunk and its worker. The card now fetches the viewer's code once it shows a ready book (`warmViewer`, after the first route). After that: **1.42 s** cold and **0.98 s** warm. T7 keeps the timed nightly check on the volume copy.

- **As built (T3), `mine`:** p95 **40–71 ms** over four runs with more than 60 readers (budget 150 ms; `MemberBookApiIT`, on the shared dev machine), in **21 statements**, not 6. The design counted the reader's view as one statement; the real path is the meeting module's 404 (5 statements), the latest revision for the reader's plan key (6), the reader's view by the one paper rule (5), the classification levels (1), and the book's own reads (5: books, the reader's copies, their plans, the items map, the change). None of them grows with the readers. The test holds `mine` to 21 statements and to twice the budget (23 since T2: the pinned policy reads the meeting and its version).
- **As built (T4), search:** p95 **270–308 ms** (two runs) over 1,500 pages of 3,000 characters (4.5 million characters, stored encrypted as the compile stores a book's text; words on no page, so every search reads the whole text; `BookSearchPrintIT`, held to twice the budget). The scan alone is about 60 ms. Most of the rest was the object store: the files module read a whole version in 128 KiB ranged requests (36 for this text, p95 502 ms). `FileContents.write`, the owner's whole read, now asks 2 MiB a request (`Downloads.WHOLE_READ_CHUNK`). The papers fetched by the compile take the same path. Range serving keeps 128 KiB. The nightly volume run still has no search over a compiled 1,500-page copy; the synthetic text stands in for it.
- **Measured at the close (E10 T4), search over a compiled copy:** `BookVolumeIT` now searches one reader's own copy of the 1,507-page volume book, made through the jobs and SeaweedFS (3 searches to warm, then 30 counted; words on no page, so every search reads the whole text). p95 **489 ms** on the local stack (budget 500 ms), held to the budget itself in the nightly `book-volume` job (`build/book-volume/it-search.json`). It meets the budget with little room; the first nightly after the merge gives the CI figure. If that is over 500 ms, the fix is a faster read of a copy's text, not a looser budget, in the next phase's first lane (the lead, 2026-12-22).
- **Measured at the close (E10 T4), page 1 (NFR P2):** `web/e2e/perf/book-first-page.spec.ts`, in the nightly `book-volume` job on the stamped 1,500-page volume copy: Chromium behind 20 Mbit/s and 40 ms (CDP network emulation, every API call through a local server so the profile applies), from the press on Open the book to page 1's canvas, the slowest of three opens under 2 s. Locally (a generated 1,500-page PDF): 2.0–2.87 s on a machine at 100 % CPU, then **1.68 s** once the card's `warmViewer` also fetches the notes' code (`Annotate`, which the viewer had fetched only after the press), on a quieter machine (E10 `log/T04.md`). The CI figure comes with the first nightly after the merge.

## 6. Screens (boards first: owner review before T5 and T6)
The boards are drawn in T1 (`BookViewer`, `BookViewerPhone`, and additions to `Meeting`/`MeetingPhone` and `CommitteeType`/`CommitteeTypePhone`):
- **B1. "Your board book" card on the meeting page** (members; officers keep their panel):
  - Ready: "Revision 3 · 412 pages · issued 18 Nov", "Changed since your previous version: items 3 and 5", Open the book.
  - Being prepared: "Your book is being prepared. We will tell you when it is ready."
  - Earlier versions: a disclosure listing them.
  - The policy line.
- **B2. The viewer:**
  - the bar: "Back to the meeting", the title "Board book · MCC 12/2026 · revision 3", "Page n of m", zoom, Bookmarks, What changed, Search, Print and Download (by policy), and a versions menu;
  - the side panel is one of Bookmarks, What changed (the items, each jumping to its first page) or Search;
  - phones: one bottom sheet per panel and the bar's less-used commands in a ⋯ menu; 44 px targets.
- **B3. Search:** the field, "12 results" or "Showing the first 100", each result "Page 42 · …snippet…"; choosing one moves there and marks the words; "No results for …".
- **B4. Print:** the range choice, "Your name is printed on every page. Printing is recorded.", progress "Preparing 40 of 120 pages", Cancel; the not-allowed dialog; Download.
- **B5. States:** opening, being prepared, a newer version, an earlier version ("This is revision 2. Your current version is revision 3. Open it"), closed after idling, no longer available ("This book is no longer available to you. An item in it may have changed."), signed out.
- **B6. Committee type, "Board book" section:** "What members may do with their copy: Read only / Print / Print and download" and "Close the book after [15] minutes without use"; the Changes tab's lines.
- **Kit:** the existing kit; en and ar; polite announcements ("Page 42 of 412", "12 results"); the search and panels reachable by keyboard (F or Ctrl+F opens Search in the viewer; Escape closes the panel, then the viewer).

## 7. As built (T7): the close
- **Seed:** the demo's Board committee type is READ_ONLY for members (a new version drafted by the demo administrator and published by the second one). The BRC's "Quarterly risk review" (Board committee type, PRINT) gets a late change once its readers' copies are made: a demo job after start-up replaces "Risk appetite statement 2027" and publishes the next revision, so "What changed" shows on the readers' new copies without a live change (E02's gap). E04's seeded notes are made on Demo Director's copy before the change (`DemoBookSeeder`, the job `demo-book-late-change`; checked in `DemoMeetingsIT`).
- **Visual baselines, the nightly page 1 timing and the test results:** see `log/T07.md`.
- **ADR:** `adr-viewer.md` became ADR-0080 (`docs/adr/0080-book-viewer-policy.md`), accepted with its "As built" section; the amendments of ADR-0056, ADR-0062 and ADR-0078 are accepted.
- **Docs:** runbook `board-books.md` "Members' copies" (the policy, print and download and their audits, search, idle close, refusals, the honest limits); ASVS rows V7, V8, V14, V15 and V16 for E03; `demo-notes.md`.
- **Retention:** nothing deletes books, copies or their notes yet; the order Phase 7 must follow is in the runbook's "Retention".
- **Carried:** the manual keyboard and screen-reader pass by a person (overview §5), as in earlier epics.
