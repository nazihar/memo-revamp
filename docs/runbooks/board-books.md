# Board books

**When:** an agenda is published and the secretary asks "where is the board book?", "why is it still compiling?", "why did it fail?", "why does this director's book leave an item out?" or "who opened this book?"; a copy is not made, or a leaked page must be traced to its reader (see [Copies](#copies)); or you size, deploy or troubleshoot the backend's temporary disk and the copies' storage. Background: ADR-0075 (the board book compiler), ADR-0078 (watermarked copies), ADR-0029 (generated files), ADR-0061 and ADR-0062 (who reads which paper, and recusal), Phase 5 E01 and E02 `design.md`. Agendas, papers and declarations are in [meetings-and-agendas.md](meetings-and-agendas.md); files and the malware scan in [files-and-malware-scanning.md](files-and-malware-scanning.md).

A board book is one PDF of a meeting's published agenda: a cover, the contents, a divider per section, each item's papers, page numbers "{meeting} · Page n of N" and bookmarks. Each reader's book holds only what they may read now. An item they see only by its title, or not at all because it is restricted or they declared an interest, is a placeholder page: "{n}. {title or 'Restricted item'} — This item is not in your book." Lines they do not see leave nothing.

## Who does what (Phase 5 E01 and E02)

| Who | Can |
|---|---|
| The committee's secretaries in office, and holders of `forums.manage` | See the "Board book" panel on the meeting's Agenda tab: the state, the progress and the reasons for a failure, the copies made and "What changed in revision n"; open their own copy (their book until it is made); See someone's book (their copy once made, any person of the meeting's audience); Compile again |
| The chair in office (the vice-chair when there is no chair) | The same, without Compile again |
| An officer who declared an interest in any item of the meeting | The panel with counts only (no names per book, What changed as numbers only); opens only their own copy or book, and only while its items and papers are ones they may read themselves; no See someone's book (403 `RECUSED`) and no one else's copy (404) |
| Members, guests, item attendees, `forum.read` holders, everyone else | Nothing yet (404). Members' copies are made from E02 on, but members open them only with E03's reader |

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

The panel says the reason in words. Secretaries see **Compile again**, which plans again and puts every failed book back in the queue. It takes an `Idempotency-Key` per press, answers "There is nothing to compile again" when every book is ready or on its way (409 `NOTHING_TO_COMPILE`), and is limited to 10 an hour per person (`BOOK_COMPILE_PER_USER`, 429).

| Code | Panel says | Cause | What to do |
|---|---|---|---|
| `TOO_MANY_PAGES` | The book is longer than the organisation's limit of 3,000 pages (the tenant's cap) | The plan is over the tenant's page cap (3,000 by default) | Move long annexes out of the agenda (link them from a paper), or raise `book.pages.max` (below, at most 5,000), then Compile again |
| `TIME_LIMIT` | Compiling it took longer than allowed | One book took over 15 minutes, fetching included: an overloaded node, slow storage, or pathological papers (very many pages or annotations) | Check the node's CPU and the storage's latency, then Compile again at a quieter time. If it recurs for one meeting, replace its largest scanned papers with smaller versions |
| `SPOOL_FULL` | The server ran out of working space while compiling it | The run's papers and book passed 2 GiB in the spool | The papers are very large (a 1,500-page book is about 12 MB, so this means scans at high resolution): ask for smaller files, then Compile again. Check that `/tmp` has its 4 GiB |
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
| `SPOOL_FULL` | The run's book and copies passed 2 GiB in the spool | As for books: very large scans; check that `/tmp` has its 4 GiB, then Compile again |
| `GAVE_UP` | Storage or the database failed six times (retried after 1, 2, 4, 8 and 16 minutes) | Fix storage (SeaweedFS) or the database, then Compile again |

A FAILED copy is not tried again by itself. **Compile again** (secretaries and `forums.manage`) puts every FAILED copy that is still wanted back to PENDING with its attempts reset, together with any failed books, and starts a copy run. The audit's `book.compile.requested` counts them (`copiesReset`). It answers "There is nothing to compile again" (409) only when no book and no copy was reset.

### Settings

- `MEMO_BOOK_COPYING` (property `memo.book.copying`, default `true`): `false` stops the node from asking for copy runs, for example during a storage incident. Plans still issue copies, which wait as PENDING; runs already queued still run. Turn it back on and restart: the start-up backfill asks for a run for every meeting with copies PENDING.
- `MEMO_BOOK_COPYNOTICES` (property `memo.book.copy-notices`, default `false`): tells each reader, in the app and by email, that their copy is ready ("Your board book is ready", never an item's title), once per copy, not the publisher. **Keep it `false` until Phase 5 E03** ships the members' reader: before that the notice would point at nothing.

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

3. **Read its audit:** in the audit screen, or `GET /api/v1/admin/audit?objectType=book_copy&objectId=<copy id>` (`audit.read`): `book.copy.made` (when, the owner's user id, code, hash) and every `book.copy.opened` (which officer opened it, when). Whether the owner downloaded or printed it is E03's audit.

### What the watermark does and does not do

- **It does:** name the reader on every page, on screen, in print and in a photo of a page; tie a page to one copy through the code, and a file through its `/ID` and hash; tell members that their copy is marked; and keep the text searchable and readable by screen readers (the mark is text, not an image).
- **It does not:** stop anyone from leaking. Someone who edits the PDF's content can remove the mark, and a photo or screenshot can crop it. It is attribution and deterrence; the audit (`book.copy.made`, `book.copy.opened`) is the rest. Say so when asked; do not promise more (ADR-0078).
- Names in a script the bundled font lacks (Arabic, Bengali, Chinese) print as "?"; the code still identifies the copy.

## Settings and deployment

- **Tenant:** `book.pages.max` is the page cap per book, 500 to 5,000 (3,000 when unset or out of range). There is no screen for it yet: set it as a tenant setting (`tenancy_setting`, database owner). It applies from the next compile.
- **Installation:**
  - `MEMO_BOOK_SPOOL_DIR` (property `memo.book.spool-dir`; default `<java.io.tmpdir>/memo-book`, so `/tmp/memo-book` in the image): where runs spool papers and books.
  - `MEMO_BOOK_PLANNING` and `MEMO_BOOK_COMPILING` (default `true`) switch the two jobs off, for example to stop compiles on a node during an incident.
  - `MEMO_BOOK_COPYING` and `MEMO_BOOK_COPYNOTICES` (properties `memo.book.copying` and `memo.book.copy-notices`): the copies and their notices, see [Copies](#copies).
- **The temporary disk:** the backend's `java.io.tmpdir` (`/tmp`) holds the spool and PDFBox's scratch files. A run's spool is capped at 2 GiB and a node compiles two books at once, so give `/tmp` 4 GiB:
  - Helm: `files.tmpSizeLimit` (default `4Gi`), an `emptyDir` on the node's disk. A pod that writes past it is evicted, so keep the node's ephemeral storage above it.
  - Compose (on-prem): the `tmp` volume at `/tmp`. A Docker volume has no size limit: keep 4 GiB free on the Docker disk.
- **Encryption:** while a book compiles or its copies are made, the papers, the book and each copy are **plaintext** in the spool (owner-only directory, one per run, deleted when the run ends; whatever a crash left is deleted at the next start). Put the node's or the host's Docker disk on an encrypted volume (LUKS, BitLocker or the cloud provider's disk encryption). Stored books are encrypted per tenant in object storage like every file.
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
| `book.copies.issued` | Copies were issued, revived or skipped (after a plan, a book READY, or at start) | Meeting, copy sequence, new, revived and skipped |
| `book.copy.made` | A copy is READY (actor `book-copy`) | Copy, book, owner's user id, code, pages, bytes, SHA-256, duration, attempts |
| `book.copy.failed` | A copy is FAILED | Copy, code (`TIME_LIMIT`, `SPOOL_FULL`, `GAVE_UP`), attempts |
| `book.copy.opened` | An officer opens a copy (once per open, not per page) | Copy, meeting, book, owner and copy code |
| `file.version.created` (with `generated: true`) | The book, its text and each copy are stored | The file's hash and size; scan engine `none: generated` (books are made from papers already scanned at upload) |

"Who saw what" for a director: filter the audit by `book.opened` and the meeting's books; a preview names the director as the as-user and the officer as the actor. For copies, filter by `book.copy.opened` (object type `book_copy`): the owner is in the details, the officer is the actor.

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

## Known limits

- **Books are not rescanned.** Their inputs were scanned at upload. A scanner signature added later does not reach existing books until a rescan of stored files exists (ADR-0029's follow-up).
- **Not PDF/A.** Books are reading copies; the minutes stay the record.
- **Orphan files:** a crash between storing a book and marking it READY leaves a stored file version that is never served (no purge job yet).
- **Members open their copies, download and print** with E03. Until then members get copies but cannot open them, and their notices are off.
- **Names the font cannot draw** (Arabic, Bengali or Chinese script) print as "?" in a copy's mark; the copy code and the file's id still identify the copy.
- **Nothing is deleted:** superseded copies are kept with their books until Phase 7 acts on the forum's retention.
