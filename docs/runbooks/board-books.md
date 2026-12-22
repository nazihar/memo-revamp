# Board books

**When:** an agenda is published and the secretary asks "where is the board book?", "why is it still compiling?", "why did it fail?", "why does this director's book leave an item out?" or "who opened this book?"; a copy is not made, or a leaked page must be traced to its reader (see [Copies](#copies)); a member asks why they cannot print, download or find their book (see [Members' copies](#members-copies-phase-5-e03)); someone asks who can see a note (see [Annotations](#annotations-phase-5-e04)); or you size, deploy or troubleshoot the backend's temporary disk and the copies' storage. Background: ADR-0075 (the board book compiler), ADR-0078 (watermarked copies), ADR-0080 (the viewer and its policy), ADR-0081 (annotations), ADR-0029 (generated files), ADR-0061 and ADR-0062 (who reads which paper, and recusal), Phase 5 E01 to E04 `design.md`. Agendas, papers and declarations are in [meetings-and-agendas.md](meetings-and-agendas.md); files and the malware scan in [files-and-malware-scanning.md](files-and-malware-scanning.md).

A board book is one PDF of a meeting's published agenda: a cover, the contents, a divider per section, each item's papers, page numbers "{meeting} · Page n of N" and bookmarks. Each reader's book holds only what they may read now. An item they see only by its title, or not at all because it is restricted or they declared an interest, is a placeholder page: "{n}. {title or 'Restricted item'} — This item is not in your book." Lines they do not see leave nothing.

## Who does what (Phase 5 E01 to E04)

| Who | Can |
|---|---|
| The committee's secretaries in office, and holders of `forums.manage` | See the "Board book" panel on the meeting's Agenda tab: the state, the progress and the reasons for a failure, the copies made and "What changed in revision n"; open their own copy (their book until it is made); See someone's book (their copy once made, any person of the meeting's audience); Compile again |
| The chair in office (the vice-chair when there is no chair) | The same, without Compile again |
| An officer who declared an interest in any item of the meeting | The panel with counts only (no names per book, What changed as numbers only); opens only their own copy or book, and only while its items and papers are ones they may read themselves; no See someone's book (403 `RECUSED`) and no one else's copy (404) |
| Members, guests and item attendees in the meeting's audience (officers too, for their own copy) | "Your board book" on the meeting page: open their own copy in the viewer, earlier versions while they still may read them, What changed, Search; Print and Download as the committee type allows, on the current copy only; highlights, notes and drawings on their own copy, shared with other readers or the secretary if they choose (E03, E04). Never anyone else's copy or notes |
| `forum.read` holders without a seat, tenant administrators, operators, everyone else | Nothing (404). No screen or endpoint shows a member's notes to an administrator |

## How books are made

- **One book per distinct view.** When an agenda revision is published, the `book-plan` job works out what each reader sees (the same rule as the agenda and the papers) and turns each distinct view into a plan. Readers with the same plan share one book. Usually that means a few books: everyone's, one for the people an item is restricted to, and one per person who declared an interest.
- **A revision that does not change someone's plan keeps their book.** Its cover names the revision it was first built for, and the panel says "Unchanged since revision n".
- **Changes after publication** (a declaration, a ruling, a restriction, a guest, a reschedule, a member joining or leaving) plan again within about 35 seconds. Only the views that changed get a new book.
- **A late declaration** takes the declarant's old book away at once. Until their new book is ready they have none, and See someone's book says it is being prepared. This is deliberate (fail closed).
- **Compiling:** the `book-compile` job compiles the meeting's books, the officers' book first, then the most read. Each paper is fetched from storage, made safe and read for text once per run, however many books hold it. A 500-page book is ready in seconds to a minute after publication.
- **Papers still converting:** a Word or Excel paper whose PDF rendition is not done yet makes the book WAIT (the panel says "Waiting for 2 papers to finish converting…"). After 2 hours the book is compiled anyway, and that paper is a "could not be included" page.
- **Papers that cannot be included** become a page saying so, and the book counts them ("n papers could not be included"): an encrypted or unreadable PDF, a failed conversion, a page count that does not match, a form too large to flatten (over 2,000 fields), or a paper that takes over 30 seconds to make safe. The paper stays readable from the agenda. The panel names the papers the officer may read ("1 paper could not be included: {title}. The book shows a page in its place.") and counts the others.
- **Made safe:** JavaScript, open actions, launch and remote links, embedded files, media, and form fields are removed. Filled-in form values are kept as page text. Web and mail links and the paper's own bookmarks (two levels) stay.
- **At every start** the backend plans the open meetings that have a published revision and no books yet (for example after an upgrade), and restarts compiles left waiting.

## States

The panel shows the meeting's state; each book has its own.

| State | Meaning | What to do |
|---|---|---|
| NONE | No published revision yet | Publish the agenda |
| PLANNING | A reader's view has no book yet (just published, or a change is being planned) | Wait; the panel asks again every 2 s |
| PENDING / COMPILING | Waiting for or in a compile; the bar shows pages done | Wait |
| WAITING | Papers are still converting | Wait (at most 2 h); check renditions in [attachments-and-previews.md](attachments-and-previews.md) if it lasts |
| READY | Every wanted book is stored | — |
| PARTLY_FAILED / FAILED | Some or all books failed, or the plan was refused | See the reasons below |
| SKIPPED (per book) | No reader wants it any more (a newer plan, the meeting cancelled) | — |

A READY book never changes. A new revision that changes a view makes a new book; the old one stays stored.

## Failures and Compile again

The panel says the reason in words. Secretaries see **Compile again**, which plans again and puts every failed book back in the queue. It also asks again for the runs of books and copies still waiting, so a run that was lost (a node that died) starts again. It takes an `Idempotency-Key` per press, answers "Every book and copy is ready" when nothing failed or waits (409 `NOTHING_TO_COMPILE`), and is limited to 10 an hour per person (`BOOK_COMPILE_PER_USER`, 429).

| Code | Panel says | Cause | What to do |
|---|---|---|---|
| `TOO_MANY_PAGES` | The book is longer than the organisation's limit of 3,000 pages (the tenant's cap) | The plan is over the tenant's page cap (3,000 by default) | Move long annexes out of the agenda (link them from a paper), or raise `book.pages.max` (below, at most 5,000), then Compile again |
| `TIME_LIMIT` | Compiling it took longer than allowed | One book took over 15 minutes, fetching included: an overloaded node, slow storage, or pathological papers (very many pages or annotations) | Check the node's CPU and the storage's latency, then Compile again at a quieter time. If it recurs for one meeting, replace its largest scanned papers with smaller versions |
| `SPOOL_FULL` | The server ran out of working space while compiling it | The book's own papers and file passed its share of the run's 2 GiB spool (1 GiB: the run's two workers share it). When the other worker or other runs filled the spool, the book is retried later instead, and fails `SPOOL_FULL` only after its retries | The papers are very large (a 1,500-page book is about 12 MB, so this means scans at high resolution): ask for smaller files, then Compile again. Check that `/tmp` has its 4 GiB |
| `GAVE_UP` | The papers could not be read after several tries | Storage or the database failed six times (retried after 1, 2, 4, 8 and 16 minutes) | Fix storage (SeaweedFS) or the database, then Compile again |
| `TOO_MANY_VIEWS` | The readers see too many different versions of the agenda (more than 60) | More than 60 distinct views: many items restricted to different people, or many declarations | Restrict items to groups rather than individuals, move closed items to a separate meeting, or rule declarations so fewer people are recused. The next plan (any change, or Compile again) clears it |
| `PLAN_TOO_LARGE` | The agenda has too many papers to make a book of | The plan itself is over 512 KiB (thousands of papers) | Split the meeting's agenda |

## Copies

Every reader of a meeting gets their own **copy** of their book: the same pages, with their name, the committee, the revision, the issue date and a copy code drawn on every page (ADR-0078). Officers are readers too, so they get copies like anyone else. A copy is made once, in the background, and never changes afterwards.

- **When a copy is issued:** when a reader's book becomes READY and they have no copy of it. That happens at publication, and after any change that gives them a different book (a late paper, a declaration, a ruling, a restriction, joining the audience). It also happens when they move to a book that is already READY, for example after withdrawing a declaration: then no compile is needed. Readers whose book did not change get no new copy.
- **"What changed":** a copy made after an earlier one is compared with the reader's previous copy's book. The first page of each changed item says "Changed in this version" or "New in this version", and the cover says "Changed since your previous version: items 3 and 9" (numbers only). Officers see the same on the panel under "What changed in revision n". Lines that left someone's book are counted, never named; a recused officer sees numbers only.
- **How:** the `book-copy` job runs one meeting at a time under a lease (5 minutes, renewed after each copy). It fetches each book once into the spool, makes two copies at a time per node (officers' copies first), stores each copy encrypted like every file, and marks it READY. A 1,500-page copy takes about 6–9 s. Just before a copy is made, the job checks that the person still reads that book; if not, the copy is SKIPPED.
- **At every start** the backend issues copies for open published meetings with READY books that have none yet, and restarts copy runs left unfinished.

### States and what the panel says

| Copy state | Meaning |
|---|---|
| PENDING | Issued, waiting for the copy job (also after a transient failure, until its retry is due) |
| MAKING | Being stamped and stored |
| READY | Stored; never changes again |
| FAILED | Could not be made (code below) |
| SKIPPED | No longer wanted: the person's book changed before the copy was made, they left the audience, or the meeting was cancelled |

The panel adds up the copies of every READY book:

| Panel | Meaning |
|---|---|
| "Making copies… 9 of 15" with a bar | Copies are PENDING or MAKING; the panel asks again every 2 s |
| "15 copies made, each marked with its reader's name" | Every wanted copy is READY |
| "1 copy could not be made." with Compile again | Only FAILED copies are left |
| "Your copy is being made. Until it is, Open the book opens the book without your name." | The officer's own copy is not READY yet. Open the book opens the plain book, titled "not marked with a name" |

See someone's book opens that person's copy once it is READY ("Copy for {name}"), and their plain book until then ("their copy is not made yet").

### Failures and Compile again

| Code | Cause | What to do |
|---|---|---|
| `TIME_LIMIT` | Stamping one copy took over 5 minutes (normally seconds): an overloaded node or very slow storage | Check the node's CPU and storage latency, then Compile again |
| `SPOOL_FULL` | The copy alone passed its share of the run's spool (retried later when other work filled it) | As for books: very large scans; check that `/tmp` has its 4 GiB, then Compile again |
| `GAVE_UP` | Storage or the database failed six times (retried after 1, 2, 4, 8 and 16 minutes) | Fix storage (SeaweedFS) or the database, then Compile again |

A FAILED copy is not tried again by itself. **Compile again** (secretaries and `forums.manage`) puts every FAILED copy that is still wanted back to PENDING with its attempts reset, together with any failed books, and starts a copy run. The audit's `book.compile.requested` counts them (`copiesReset`). It answers "There is nothing to compile again" (409) only when no book and no copy was reset.

### Settings

- `MEMO_BOOK_COPYING` (property `memo.book.copying`, default `true`): `false` stops the node from asking for copy runs, for example during a storage incident. Plans still issue copies, which wait as PENDING; runs already queued still run. Turn it back on and restart: the start-up backfill asks for a run for every meeting with copies PENDING.
- `MEMO_BOOK_COPYNOTICES` (property `memo.book.copy-notices`, default `true` since Phase 5 E03): tells each reader, in the app and by email, that their copy is ready ("Your board book is ready", never an item's title), once per copy, not the publisher. The notice opens the meeting page with the book (`/meetings/{id}?copy=mine`). Set it to `false` only to silence the notices during an incident.

### Storage: how much copies take

- **A copy is about its book's size** (measured: 1.00×, 12.2 MB for a 1,500-page book). Each copy is stored once, encrypted, in object storage as purpose `book.copy`.
- **Copies are kept**, superseded ones included, with their books under the forum's retention (Phase 7 acts on it). Nothing is deleted today.
- **To size it:** per meeting, about (readers) × (book size) at publication, plus (readers whose book changed) × (book size) for each later change. Examples:
  - 15 readers of a 12 MB book: about 180 MB at publication. A late paper that changes one restricted item's book for 5 readers adds about 60 MB.
  - A full republish of a 100–300 MB book to 15 people: 1.5–4.5 GB.
- **To measure it:** the metric `memo.book.copy.bytes` (each copy's size), the `bytes` of each `book.copy.made` in the audit, or, as the schema owner:

  ```sql
  begin;
  select set_config('app.tenant_id', '<tenant id>', true);
  select meeting_id, count(*) as copies, pg_size_pretty(sum(bytes)) as size
    from book_copy where state = 'READY' group by meeting_id order by sum(bytes) desc limit 20;
  commit;
  ```

### Finding a copy from a leaked page

Every page shows "{name} · {committee} · Revision {n} · {date} · Copy {code}". The code is 8 characters (digits and capitals without I, L, O and U), unique in the organisation.

1. **Read the code** from any page (header line). If it is cropped, use the file: its trailer `/ID` is the SHA-256 of the copy's id (`printf %s <copy id> | sha256sum`), and an unchanged file's SHA-256 is the copy's `sha256`.
2. **Find the copy**, as the schema owner (row security is forced; a typed `0` may have been read as `O`, and `1` as `I` or `L`):

   ```sql
   begin;
   select set_config('app.tenant_id', '<tenant id>', true);
   select id, user_id, meeting_id, book_id, made_at, sha256 from book_copy where code = upper('<code>');
   commit;
   ```

3. **Read its audit:** in the audit screen, or `GET /api/v1/admin/audit?objectType=book_copy&objectId=<copy id>` (`audit.read`): `book.copy.made` (when, the owner's user id, code, hash) and every `book.copy.opened` (who opened it, the owner or an officer, and when), `book.copy.printed` (the pages printed, and whether with notes) and `book.copy.downloaded`. A printed page carries the same mark and code as the screen. **List every opener, always:** an officer who opened the copy received the member's marked file too, so a leaked page names the owner but may have left through an officer (PR #409 security review L2).

### What the watermark does and does not do

- **It does:** name the reader on every page, on screen, in print and in a photo of a page; tie a page to one copy through the code, and a file through its `/ID` and hash; tell members that their copy is marked; and keep the text searchable and readable by screen readers (the mark is text, not an image).
- **It does not:** stop anyone from leaking. Someone who edits the PDF's content can remove the mark, and a photo or screenshot can crop it. It is attribution and deterrence; the audit (`book.copy.made`, `book.copy.opened`) is the rest. Say so when asked; do not promise more (ADR-0078).
- Names in a script the bundled font lacks (Arabic, Bengali, Chinese) print as "?"; the code still identifies the copy.

## Members' copies (Phase 5 E03)

Members read their own copy in the web viewer (ADR-0080). The meeting page has a "Your board book" card: the revision, the pages, the date it was issued and what changed since their previous version, with **Open the book**. While their copy is being made it says so; the notice "Your board book is ready" follows.

- **What a reader opens:** their own current copy, and their earlier copies while those still lie within what they may read now (a late declaration takes them away at once). Earlier versions are read only. Nobody opens another member's copy through these screens; officers keep See someone's book (read only).
- **In the viewer:** bookmarks, What changed (the items, each opening at its first page), Search, and Print and Download as the policy allows. The bar says "Page n of m". A newer version is offered when one is made while the book is open.
- **Search** runs on the server over the copy's own text: 2 to 100 characters, at most 100 results ("Showing the first 100 results"), letter case and accents ignored. Words on scanned pages without a text layer are not found. Search is not audited (the opening is), and the words are never put in a URL, a log or the audit. Limit: 60 searches a minute per person (`BOOK_SEARCH_PER_USER`), at most 2 at once per person (429 `BUSY`) and 8 at once per backend node (503 `BUSY`, `Retry-After: 2`); a member who sees "busy" tries again a moment later.

### The policy on the committee type

Administration → Committee types → a type → Meetings → **Board book**, reviewed and published with the rest of the version (maker-checker). Each meeting uses the version it is pinned to.

| Setting | Values | Default |
|---|---|---|
| What members may do with their copy | Read only (`READ_ONLY`), Print (`PRINT`), Print and download (`PRINT_AND_DOWNLOAD`) | Print |
| Close the book after … minutes without use | 5 to 60, and never more than the organisation's "Sign out after inactivity" (`ABOVE_SESSION_IDLE`) | 15 |

Versions stored before the setting existed read as Print and 15. Print and download apply to the reader's own **current** copy only.

### Printing

- **Print** in the viewer (or Ctrl/⌘+P there) offers "This item", "Pages" from–to, or "The whole book" up to 300 pages. At most 300 pages a print, 20 prints an hour per person (`BOOK_PRINT_PER_USER`).
- **The print is recorded first** (`book.copy.printed`). Then the viewer draws each page of the watermarked copy as an image ("Preparing 12 of 19 pages", Cancel) into a print-only container outside the page, and opens the browser's print dialog. The container is emptied after printing, on the reader's next input, when the copy changes, when the book closes or when the viewer closes.
- **The browser's own print** (its menu, or Ctrl/⌘+P outside the viewer's handling) never prints the book while the viewer is open. It prints one sentence: "To print from your book, use Print in the book viewer. Each print is recorded."; under Read only, "This book cannot be printed / Printing is turned off for the {committee}."; on an earlier version, "Earlier versions cannot be printed or downloaded."
- **Print with my notes** (E04) draws the reader's marks on the page images and adds a last page "My notes". The audit's `withNotes` says so.

### Downloading

Under Print and download only, on the current copy: **Download** saves the copy as `board-book-revision-{n}.pdf` (no title or name in the file name). It is recorded before the file is sent (`book.copy.downloaded`), and the whole file is sent each time, so one request is one record. 10 downloads an hour per person (`BOOK_DOWNLOAD_PER_USER`). A refusal (403 or 429) shows only in the browser's downloads list.

### Idle close

After the policy's minutes without input the viewer closes the book: the document and everything drawn from it, the print container included, are cleared, and it says the book was closed. The session's own idle and absolute limits still apply; whichever is shorter closes the book first.

### Refusals members may report

| Answer | Meaning | What to do |
|---|---|---|
| No Print or Download in the viewer | The committee type's policy (Read only, or Print without download), or an earlier version | Check the meeting's committee type version. Changing it is a reviewed version change, for meetings created afterwards |
| "This book cannot be printed" (Ctrl/⌘+P) | Read only | As above |
| 403 `PRINT_NOT_ALLOWED` or `DOWNLOAD_NOT_ALLOWED` | The policy, or an earlier version | As above |
| 422 `PAGE_RANGE` | Outside the book, or more than 300 pages | Print in parts |
| 422 `QUERY_LENGTH` | Search words shorter than 2 or longer than 100 characters | — |
| 429 | The hourly or per-minute limit above | Wait |
| 429 or 503 `BUSY` on search | Too many searches at once: 2 per person, 8 per node | Try again in a few seconds. Many 503s mean the node is overloaded: see Monitoring |
| 429 opening the copy's address directly | More than 20 whole fetches of copies an hour (`BOOK_FETCH_PER_USER`): the address opened in a tab, a download manager or a script | Expected; reading in the viewer is not counted. Check `book.copy.fetched` for that person |
| "This book is no longer available to you" (404) | A late declaration, a restriction or leaving the audience took the copy away | Expected (fail closed). Their new copy, if any, follows in the background |

### What the controls do and do not do

- **They do:** name the reader on every page, printed pages included; record every opening, print and download with the copy's code; keep the book off the printer unless it is printed through the viewer; close an unattended book.
- **They do not:** stop screenshots, photos of the screen, the browser's "print to PDF" when printing is allowed, or someone with the technical skill from keeping the file bytes the browser receives while reading, even under Read only. Say so when asked (ADR-0080): the mark and the audit are the controls.

## Annotations (Phase 5 E04)

Readers highlight, write notes and draw on their own copy (ADR-0081). The marks are anchored to the paper's page, so they carry to a newer version where that paper did not change; marks on a paper that was replaced are listed under "Earlier" in the Notes panel.

- **Private by default.** A person's marks are theirs alone. No endpoint names another person's annotations; administrators, operators, auditors and officers previewing someone's book never see them. They are not in search.
- **Sharing:** the author may share a note on a paper page with named readers of the meeting, and with "the secretary" (whoever is secretary in office whenever it is read). A member picks from the committee's members and alternates; officers from every reader. A named reader who does not see the item never sees the note and is not told; sharing is not refused for it, so a refusal cannot reveal someone's declaration (PR #409 security review M1). Notes on the cover or contents cannot be shared (`NOT_SHAREABLE`); naming someone who no longer reads the meeting is refused (`NOT_A_READER`). At most 50 named readers. The author can change or stop sharing at any time; an open viewer picks it up within a minute.
- **Recusal both ways, at every read:** a recipient sees a shared note only in their current copy, on a page within their own view, while its author still reads the meeting and is not recused from the item. A declaration by either side ends the sharing at the next read. An author recused from an item no longer sees their own marks on its papers.
- **The notice** to someone given a note names the author, the committee and the date only, never the note, the item or the page.
- **Print with my notes:** the reader's own marks only, never notes shared with them.
- **Download with my notes** (Print and download only, current copy): a background job (`book-annotated-copy`) writes the reader's own marks into their copy as PDF annotations that PDF readers show. The file waits for its owner only, is downloaded once, and is deleted after the download or after an hour (`book-annotated-purge`). 10 an hour per person (`ANNOTATION_EXPORT_PER_USER`); two at once per node, 2 minutes each. `MEMO_BOOK_EXPORTING` (property `memo.book.exporting`, default `true`) switches the jobs off on a node.
- **Limits:** 100 changes a request and 120 requests a minute per person (`ANNOTATION_OPS_PER_USER`); 5,000 marks per person and meeting; a note of at most 4,000 characters. What a person's marks store on a meeting is capped at 5 MB across their copies (`QUOTA`, 422): deleting marks frees it.

### Codes

| Code | Meaning |
|---|---|
| `COPY_NOT_SERVED` | The copy is no longer theirs to read (a late declaration, or a newer copy) |
| `PAGE_RANGE` | A page outside the copy |
| `UNKNOWN_ANNOTATION`, `OP_CONFLICT`, `CLOCK` | A change to a mark that is not theirs, already taken, or out of order (the app retries or reloads) |
| `NOT_SHAREABLE`, `NOT_A_READER` | Sharing refused, as above |
| `TOO_MANY` | 5,000 marks reached |
| `BODY` | A mark too large or malformed |
| `QUOTA` (422, the whole request) | The person's marks on the meeting store 5 MB already; "Your notes on this meeting are at their limit: delete some first." |
| Copy with notes: `DOWNLOAD_NOT_ALLOWED`, `NOT_CURRENT`, `TIME_LIMIT`, `EXPORT_FAILED` | The policy or version changed while it was prepared, or writing it failed; "Try again" starts a new one |
| 409 `NOT_READY` | The copy with notes is not ready (or was already downloaded) |

### What annotations do and do not do

They are private working notes, not part of the record: they never reach the minutes, the decision register or search. A shared note is a copy of words for the people named; it does not stop them from writing the words down elsewhere. The audit says who shared what with whom, never the words.

## Retention

Nothing deletes a book, a copy or an annotation today: the forum's retention is stored and acted on in Phase 7. Superseded copies and their notes stay with their books. Copies with notes are the one exception: their files are purged after the download or an hour, and their rows are kept. The [purge sweep](#purge-sweep) only removes objects that nothing points to or that were due to go.

When Phase 7 purges a meeting's books, it must run as the schema owner (`memo_app` has no DELETE on these tables) and delete, in this order because of the foreign keys: `book_annotation_recipient`, `book_annotation_op`, `book_annotation`, `book_annotation_log` and `book_annotated_copy`, then `book_copy`, `book_change`, `book_entry`, `book` and `book_meeting`, with their stored files.

## Purge sweep

`book-purge-sweep` runs daily at 03:40 UTC, one task per tenant (`book-purge-sweep-tenants` fans out). It deletes only the stored **objects**, never rows or hashes, and audits each as `file.version.purged`:
- the file of a copy with notes past its hour, or deleted or failed, whose own purge job (`book-annotated-purge`) was lost;
- a version of `book.file`, `book.text`, `book.copy` or `book.annotated` stored 6 hours to 30 days ago that no row points to (a crash between storing and recording, or an earlier attempt's file). A row still at work (a book compiling, a copy pending or being made, a copy with notes being prepared) is left for the next run.

A failure is logged and counted (`memo.book.purge_sweep.failed`) and tried again the next day. There is no button to run it sooner; nothing is served from a version it would purge, so waiting is safe.

## Settings and deployment

- **Tenant:** `book.pages.max` is the page cap per book, 500 to 5,000 (3,000 when unset or out of range). There is no screen for it yet: set it as a tenant setting (`tenancy_setting`, database owner). It applies from the next compile.
- **Installation:**
  - `MEMO_BOOK_SPOOL_DIR` (property `memo.book.spool-dir`; default `<java.io.tmpdir>/memo-book`, so `/tmp/memo-book` in the image): where runs spool papers and books. The start-up sweep deletes only the `run-*` directories the spool made; a directory removed while the node runs is made again by the next run.
  - `MEMO_BOOK_SPOOL_MAX_BYTES` (property `memo.book.spool-max-bytes`, default 4294967296, 4 GiB): the most the whole spool may hold on the node, every run and PDFBox's scratch together. Runs past it are put back and retried; set it to the size of the spool's filesystem less a margin.
  - `MEMO_BOOK_PLANNING` and `MEMO_BOOK_COMPILING` (default `true`) switch the two jobs off, for example to stop compiles on a node during an incident.
  - `MEMO_BOOK_COPYING` and `MEMO_BOOK_COPYNOTICES` (properties `memo.book.copying` and `memo.book.copy-notices`): the copies and their notices, see [Copies](#copies).
  - `MEMO_BOOK_EXPORTING` (property `memo.book.exporting`, default `true`): the copy-with-notes jobs `book-annotated-copy` and `book-annotated-purge`, see [Annotations](#annotations-phase-5-e04). Off, the node schedules no preparation or purge; turn it back on after the incident.
- **The temporary disk:** the spool holds the runs' files and PDFBox's scratch files (kept beside the file they serve, inside the run). A run's spool is capped at 2 GiB, a node compiles two books at once, and the whole spool at `MEMO_BOOK_SPOOL_MAX_BYTES` (4 GiB), so give `/tmp` 4 GiB:
  - Helm: `files.tmpSizeLimit` (default `4Gi`), an `emptyDir` on the node's disk. A pod that writes past it is evicted, so keep the node's ephemeral storage above it.
  - Compose (on-prem): the `tmp` volume at `/tmp`. A Docker volume has no size limit of its own, so the application keeps the spool within `MEMO_BOOK_SPOOL_MAX_BYTES` (set in `compose.yaml`); keep 4 GiB free on the Docker disk, or mount a dedicated filesystem of that size at `/tmp` (PR #409 security review M5).
- **Encryption:** while a book compiles or its copies are made, the papers, the book and each copy are **plaintext** in the spool (owner-only directory, one per run, deleted when the run ends; whatever a crash left is deleted at the next start). The spool **must** be on a dedicated, encrypted filesystem (LUKS, BitLocker or the cloud provider's disk encryption): the node's disk, or the host's Docker disk for Compose (PR #409 security review L7). Stored books are encrypted per tenant in object storage like every file.
- **Memory:** a compile keeps its PDFs in temporary files, not on the heap (about 85 MiB live for a 1,500-page book), and a copy about 45 MiB; a node makes at most two books and two copies at once. The backend's usual memory limit is enough.

## What the audit holds

Ids, counts and hashes only; never a title or a paper's text.

| Action | When | Details |
|---|---|---|
| `book.planned` | A plan added, revived or skipped books, or was refused | Meeting, revision, plan sequence, keys wanted, new and skipped; or the refusal (`TOO_MANY_VIEWS`, `PLAN_TOO_LARGE`) and the number of views, once per new refusal |
| `book.compiled` | A book is READY | Book, content key, revision first built for, pages, bytes, SHA-256, papers that could not be included, duration, attempts |
| `book.compile.failed` | A book is FAILED | Book, code, attempts |
| `book.compile.requested` | Compile again | Who, the meeting, books reset, copies reset (`copiesReset`), whether the plan changed, plan sequence |
| `book.opened` | An officer opens a book (once per session and file version, not per page) | Book, content key, and the person "as" whom it was opened when previewing someone's book |
| `book.officer.opened` | An officer fetches a book from its start (no range, or `bytes=0-`): each such fetch, after a fresh step-up. The book carries no reader's mark, so this is who took the unmarked file (PR #409 security review M4) | Book, meeting, content key, the "as" person |
| `book.copies.issued` | Copies were issued, revived or skipped (after a plan, a book READY, or at start) | Meeting, copy sequence, new, revived and skipped |
| `book.copy.made` | A copy is READY (actor `book-copy`) | Copy, book, owner's user id, code, pages, bytes, SHA-256, duration, attempts |
| `book.copy.failed` | A copy is FAILED | Copy, code (`TIME_LIMIT`, `SPOOL_FULL`, `GAVE_UP`), attempts |
| `book.copy.opened` | The owner or an officer opens a copy (once per copy and session, not per page) | Copy, meeting, book, owner and copy code |
| `book.copy.printed` | A reader prints from their copy (recorded before the pages are drawn) | Copy, meeting, book, owner, code, revision, from, to, pages, `withNotes` |
| `book.copy.downloaded` | A reader downloads their copy (recorded before the file is sent) | Copy, meeting, book, owner, code, revision, bytes |
| `book.copy.fetched` | The whole copy is fetched other than by the viewer (no range, or a first range from byte 0 such as `bytes=0-` or a download manager's `bytes=0-1048575`, and not a page's own fetch: the address opened in the browser, a download manager, a script), recorded before it streams; 20 an hour per person (PR #409 security review L1). A client that sends no fetch metadata at all (an older browser or WebView, a proxy that strips `Sec-Fetch-*`) is recorded but never limited, so it is never locked out of the book. **Phase 6's mobile app needs its own rule** (it fetches with a bearer token and no fetch metadata), decided with its design | Copy, meeting, book, owner, code. Many of them from one person mean copies are being saved in bulk: under Read only or Print this is what the mark and the audit are for |
| `book.annotations.changed` | A batch of a reader's changes to their marks applied something | Meeting; counts by kind and type, duplicates and rejected. No page, text or drawing |
| `book.annotation.shared` | A note's audience changed (shared, changed, withdrawn, or a shared note deleted) | Annotation, meeting, the member ids added and removed, the secretary flag before and after |
| `book.annotations.exported` | A reader downloads their copy with notes | Copy, meeting, book, owner, code, revision, the export's id, the number of marks, bytes |
| `file.version.created` (with `generated: true`) | The book, its text and each copy are stored | The file's hash and size; scan engine `none: generated` (books are made from papers already scanned at upload) |
| `file.version.purged` (actor `book-purge-sweep` or `book-annotated-purge`) | A copy with notes' file after its download or hour, or a stored book file no row points to (the purge sweep) | Version, file, purpose, owner (the row id), size and SHA-256; the row and the hash stay |

"Who saw what" for a director: filter the audit by `book.opened` and the meeting's books; a preview names the director as the as-user and the officer as the actor. For copies, filter by `book.copy.opened`, `book.copy.printed` and `book.copy.downloaded` (object type `book_copy`): the owner is in the details; the actor is the owner when they read their own copy, or the officer who opened it. Search is not audited (the opening is) and is counted by the metric `memo.book.search`, without the words.

## Monitoring

| Signal | Meaning | Action |
|---|---|---|
| Panel or audit: `book.compile.failed` | A book failed | See the table above |
| Books PENDING for long, no `book.compiled` | The job is not running, or the node is busy with other meetings | Check the scheduler (`system_scheduled_task`, tasks `book-plan` and `book-compile`), and that `MEMO_BOOK_COMPILING` is not `false` |
| Metric `memo.book.papers.fetched` | Papers fetched from storage per run | Rises once per paper per run; a sudden jump with no new agendas means books are being compiled again and again |
| Copies PENDING or MAKING for long ("Making copies… n of m" does not move) | The copy job is not running, or the node's two copy slots are busy | Check the scheduler (tasks `book-copy` and `book-copy-issue`) and that `MEMO_BOOK_COPYING` is not `false`; a run waits up to a minute for a slot, then comes back |
| Audit: `book.copy.failed` | A copy failed | See [Copies](#copies) |
| Metric `memo.book.copies.fetched` | Books fetched by copy runs | Once per book per run; far more than the books READY means runs are failing and starting again |
| Metric `memo.book.copy.bytes` | Each copy's size | Its sum is the copies' storage (see [Copies](#copies), "Storage") |
| Log warning "A board book spool could not be deleted" | A run's spool stayed on disk | Delete it by hand (it is plaintext); look for a full or read-only `/tmp` |
| Log error "The book purge sweep could not purge …", metric `memo.book.purge_sweep.failed` | The daily sweep could not delete an object (storage down) | It tries again the next day; bring SeaweedFS back. Nothing is served from a purged version, so there is no hurry |
| Copies with notes stay PREPARING (the viewer's band keeps saying it is preparing) | The `book-annotated-copy` job is not running | Check the scheduler (tasks `book-annotated-copy` and `book-annotated-purge`) and that `MEMO_BOOK_EXPORTING` is not `false`; after 15 minutes the reader sees it as failed and can try again |

## Known limits

- **Books are not rescanned.** Their inputs were scanned at upload. A scanner signature added later does not reach existing books until a rescan of stored files exists (ADR-0029's follow-up).
- **Not PDF/A.** Books are reading copies; the minutes stay the record.
- **Orphan files are purged a day late:** a crash between storing a book, a copy or a copy with notes and recording it leaves a stored file no row points to. The daily `book-purge-sweep` (see [Purge sweep](#purge-sweep)) deletes its object once it is 6 hours old.
- **Names in another script:** the mark prints the reader's name when the font can draw all of it (Latin script). A name in Arabic, Bengali or Chinese script prints the reader's sign-in name instead (the part of their email before the @), never "?" (owner's decision, E10 Q1). A sign-in name the font cannot draw either prints what it can; the copy code and the file's id still identify the copy.
- **Nothing is deleted:** superseded copies and their notes are kept with their books until Phase 7 acts on the forum's retention.
- **What a browser receives can be kept.** Under any policy, a reader with the skill can keep the copy's bytes from the browser while reading, and anyone can take screenshots or photos. The name on every page and the audit are the controls (ADR-0080).
- **Search misses scanned words:** pages with no text layer are not searchable; the viewer says so when nothing is found.
- **Printing is raster** (150 dpi page images), slow for long ranges, and capped at 300 pages a print.
- **Notes do not follow a replaced paper:** a mark on a paper that was replaced stays with the earlier version (listed under "Earlier"); it is not moved to the new paper.
- **Retention is not acted on yet** (see [Retention](#retention)).
