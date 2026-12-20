# Board books

**When:** an agenda is published and the secretary asks "where is the board book?", "why is it still compiling?", "why did it fail?", "why does this director's book leave an item out?" or "who opened this book?"; or you size, deploy or troubleshoot the backend's temporary disk. Background: ADR-0075 (the board book compiler), ADR-0029 (generated files), ADR-0061 and ADR-0062 (who reads which paper, and recusal), Phase 5 E01 `design.md`. Agendas, papers and declarations are in [meetings-and-agendas.md](meetings-and-agendas.md); files and the malware scan in [files-and-malware-scanning.md](files-and-malware-scanning.md).

A board book is one PDF of a meeting's published agenda: a cover, the contents, a divider per section, each item's papers, page numbers "{meeting} · Page n of N" and bookmarks. Each reader's book holds only what they may read now. An item they see only by its title, or not at all because it is restricted or they declared an interest, is a placeholder page: "{n}. {title or 'Restricted item'} — This item is not in your book." Lines they do not see leave nothing.

## Who does what (Phase 5 E01)

| Who | Can |
|---|---|
| The committee's secretaries in office, and holders of `forums.manage` | See the "Board book" panel on the meeting's Agenda tab: the state, the progress and the reasons for a failure; open their own book; See someone's book (any person of the meeting's audience); Compile again |
| The chair in office (the vice-chair when there is no chair) | The same, without Compile again |
| An officer who declared an interest in any item of the meeting | The panel with counts only (no names per book); opens only books whose items and papers they may read themselves; no See someone's book (403 `RECUSED`) |
| Members, guests, item attendees, `forum.read` holders, everyone else | Nothing yet (404). Members get their books in E02 and the reader in E03 |

## How books are made

- **One book per distinct view.** When an agenda revision is published, the `book-plan` job works out what each reader sees (the same rule as the agenda and the papers) and turns each distinct view into a plan. Readers with the same plan share one book. Usually that means a few books: everyone's, one for the people an item is restricted to, and one per person who declared an interest.
- **A revision that does not change someone's plan keeps their book.** Its cover names the revision it was first built for, and the panel says "Unchanged since revision n".
- **Changes after publication** (a declaration, a ruling, a restriction, a guest, a reschedule, a member joining or leaving) plan again within about 35 seconds. Only the views that changed get a new book.
- **A late declaration** takes the declarant's old book away at once. Until their new book is ready they have none, and See someone's book says it is being prepared. This is deliberate (fail closed).
- **Compiling:** the `book-compile` job compiles the meeting's books, the officers' book first, then the most read. Each paper is fetched from storage, made safe and read for text once per run, however many books hold it. A 500-page book is ready in seconds to a minute after publication.
- **Papers still converting:** a Word or Excel paper whose PDF rendition is not done yet makes the book WAIT (the panel says "Waiting for papers to finish converting"). After 2 hours the book is compiled anyway, and that paper is a "could not be included" page.
- **Papers that cannot be included** become a page saying so, and the book counts them ("n papers could not be included"): an encrypted or unreadable PDF, a failed conversion, a page count that does not match, a form too large to flatten (over 2,000 fields), or a paper that takes over 30 seconds to make safe. The paper stays readable from the agenda.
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
| `TOO_MANY_PAGES` | The book is longer than the organisation's page limit | The plan is over the tenant's page cap (3,000 by default) | Move long annexes out of the agenda (link them from a paper), or raise `book.pages.max` (below, at most 5,000), then Compile again |
| `TIME_LIMIT` | Compiling it took longer than allowed | One book took over 15 minutes, fetching included: an overloaded node, slow storage, or pathological papers (very many pages or annotations) | Check the node's CPU and the storage's latency, then Compile again at a quieter time. If it recurs for one meeting, replace its largest scanned papers with smaller versions |
| `SPOOL_FULL` | The server ran out of working space while compiling it | The run's papers and book passed 2 GiB in the spool | The papers are very large (a 1,500-page book is about 12 MB, so this means scans at high resolution): ask for smaller files, then Compile again. Check that `/tmp` has its 4 GiB |
| `GAVE_UP` | The papers could not be read after several tries | Storage or the database failed six times (retried after 1, 2, 4, 8 and 16 minutes) | Fix storage (SeaweedFS) or the database, then Compile again |
| `TOO_MANY_VIEWS` | The readers see too many different versions of the agenda (more than 60) | More than 60 distinct views: many items restricted to different people, or many declarations | Restrict items to groups rather than individuals, move closed items to a separate meeting, or rule declarations so fewer people are recused. The next plan (any change, or Compile again) clears it |
| `PLAN_TOO_LARGE` | The agenda has too many papers to make a book of | The plan itself is over 512 KiB (thousands of papers) | Split the meeting's agenda |

## Settings and deployment

- **Tenant:** `book.pages.max` is the page cap per book, 500 to 5,000 (3,000 when unset or out of range). There is no screen for it yet: set it as a tenant setting (`tenancy_setting`, database owner). It applies from the next compile.
- **Installation:**
  - `MEMO_BOOK_SPOOL_DIR` (property `memo.book.spool-dir`; default `<java.io.tmpdir>/memo-book`, so `/tmp/memo-book` in the image): where runs spool papers and books.
  - `MEMO_BOOK_PLANNING` and `MEMO_BOOK_COMPILING` (default `true`) switch the two jobs off, for example to stop compiles on a node during an incident.
- **The temporary disk:** the backend's `java.io.tmpdir` (`/tmp`) holds the spool and PDFBox's scratch files. A run's spool is capped at 2 GiB and a node compiles two books at once, so give `/tmp` 4 GiB:
  - Helm: `files.tmpSizeLimit` (default `4Gi`), an `emptyDir` on the node's disk. A pod that writes past it is evicted, so keep the node's ephemeral storage above it.
  - Compose (on-prem): the `tmp` volume at `/tmp`. A Docker volume has no size limit: keep 4 GiB free on the Docker disk.
- **Encryption:** while a book compiles, the papers and the book are **plaintext** in the spool (owner-only directory, one per run, deleted when the run ends; whatever a crash left is deleted at the next start). Put the node's or the host's Docker disk on an encrypted volume (LUKS, BitLocker or the cloud provider's disk encryption). Stored books are encrypted per tenant in object storage like every file.
- **Memory:** a compile keeps its PDFs in temporary files, not on the heap (about 85 MiB live for a 1,500-page book); the backend's usual memory limit is enough.

## What the audit holds

Ids, counts and hashes only; never a title or a paper's text.

| Action | When | Details |
|---|---|---|
| `book.planned` | A plan added, revived or skipped books, or was refused | Meeting, revision, plan sequence, keys wanted, new and skipped; or the refusal (`TOO_MANY_VIEWS`, `PLAN_TOO_LARGE`) and the number of views, once per new refusal |
| `book.compiled` | A book is READY | Book, content key, revision first built for, pages, bytes, SHA-256, papers that could not be included, duration, attempts |
| `book.compile.failed` | A book is FAILED | Book, code, attempts |
| `book.compile.requested` | Compile again | Who, the meeting, books reset, whether the plan changed, plan sequence |
| `book.opened` | An officer opens a book (once per session and file version, not per page) | Book, content key, and the person "as" whom it was opened when previewing someone's book |
| `file.version.created` (with `generated: true`) | The book and its text are stored | The file's hash and size; scan engine `none: generated` (books are made from papers already scanned at upload) |

"Who saw what" for a director: filter the audit by `book.opened` and the meeting's books; a preview names the director as the as-user and the officer as the actor.

## Monitoring

| Signal | Meaning | Action |
|---|---|---|
| Panel or audit: `book.compile.failed` | A book failed | See the table above |
| Books PENDING for long, no `book.compiled` | The job is not running, or the node is busy with other meetings | Check the scheduler (`system_scheduled_task`, tasks `book-plan` and `book-compile`), and that `MEMO_BOOK_COMPILING` is not `false` |
| Metric `memo.book.papers.fetched` | Papers fetched from storage per run | Rises once per paper per run; a sudden jump with no new agendas means books are being compiled again and again |
| Log warning "A board book spool could not be deleted" | A run's spool stayed on disk | Delete it by hand (it is plaintext); look for a full or read-only `/tmp` |

## Known limits

- **Books are not rescanned.** Their inputs were scanned at upload. A scanner signature added later does not reach existing books until a rescan of stored files exists (ADR-0029's follow-up).
- **Not PDF/A.** Books are reading copies; the minutes stay the record.
- **Orphan files:** a crash between storing a book and marking it READY leaves a stored file version that is never served (no purge job yet).
- **The panel** does not say how many papers are still converting, which papers could not be included, or the page cap's number (the status does not carry them; E02 or E03 may add them).
- **Members, copies, notices, download and print** come with E02 and E03.
