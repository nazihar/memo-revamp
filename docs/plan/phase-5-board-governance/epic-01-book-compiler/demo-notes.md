# E01 Book compiler — demo notes (for E10's `demo.md`)

About 8 minutes, on dev or locally (`pnpm dev`). Demo accounts and their password and TOTP secret are as in Phase 4's `demo.md`. In E01 only officers see books; members get theirs in E02 and E03, so this part is shown from the officers' side.

| Account | Role here |
|---|---|
| `secretary@demo.example` (Demo Company Secretary) | The BRC's secretary: the panel, Open the book, See someone's book, Compile again |
| `board.member@demo.example` (Demo Board Member) | The BRC's chair: the panel and the books without Compile again; the only reader of "Large exposures and concentration limits" papers |
| `director@demo.example` (Demo Director) | A BRC member recused from "Term loan, Delta Textiles", with a declaration on "Operational risk incidents" waiting for the chair's ruling: no panel |

The meeting is the BRC's **Quarterly risk review** (upcoming, revisions published). Its books were made by the start-up backfill; a meeting published later gets them within about a minute.

| # | Show | Who, where | What to point out |
|---|---|---|---|
| 1 | The panel | `secretary@` → BRC → Meetings → Quarterly risk review → Agenda | "Board book" above the agenda: the revision, the pages, "n versions for m people", the secretary's own marked "Yours". One version per distinct view: the members, the chair (who reads the restricted paper), the director (recused), the guest (no in-camera section). People with the same view share one book |
| 2 | Open the book | Open the book | Cover, contents with page numbers, a divider per section, each paper, "BRC … · Page n of N" on every page. Bookmarks beside the pages (Cover, Contents, sections, items, papers, the papers' own bookmarks); choose one. No download. Back to the meeting, or the browser's Back |
| 3 | Someone's book | See someone's book → Demo Director | His book has a placeholder page for "Term loan, Delta Textiles" and for "Operational risk incidents" (fail closed until the chair rules): "This item is not in your book", the same words for every reason. The audit shows `book.opened` with him as the reader and the secretary as the actor |
| 4 | A late declaration | `director@` declares an interest in another item; `secretary@` → See someone's book → Demo Director | At once "being prepared": his old book is never served again. About half a minute later a new book compiles for him; the others are untouched |
| 5 | Progress | `secretary@` → MCC → Credit approvals → Agenda → Publish (optional: it changes the demo data). The dialog says the book will be compiled for everyone; then the meeting's Agenda tab | "Compiling… n of N pages" with a bar, then "Revision 1 · N pages" without a reload |
| 6 | The chair | `board.member@` → the same meeting | The same panel, without Compile again |
| 7 | Members see nothing yet | `director@` → My meetings → Quarterly risk review | No panel (the endpoints answer 404 to members in E01) |
| 8 | Failures (optional, on dev only) | Set the tenant's `book.pages.max` to 500 and publish a meeting with longer papers | FAILED "The book is longer than the organisation's page limit", Compile again for the secretary; set it back and Compile again |

Point out: books are made once per distinct view and kept across revisions while a view is unchanged ("Unchanged since revision n"); active content is stripped from papers (JavaScript, launch links, embedded files; filled-in form values kept as text); the runbook is `docs/runbooks/board-books.md`.

Automated evidence: `web/e2e/smoke/book/e01-t5-book-panel.spec.ts` (publish, compile, open with bookmarks, someone's book, a member without a panel, 1440 px English and 390 px Arabic); `BookApiIT`, `BookCompileIT`, `BookPlanningIT`, the BOOK surface of `PaperLeakIT` and `RecusalLeakIT`; nightly `book-volume` (500 and 1,500 pages, heap, PDF.js page 1) and the visual and pseudo-locale specs `e2e/visual/book.spec.ts` and `e2e/pseudo/book-panel.spec.ts`.

On dev, check the meeting has books first (the demo data drifts: seeders only fill gaps). If the panel says the book is made when the agenda is published, the meeting has no published revision there; use another BRC meeting with one.
