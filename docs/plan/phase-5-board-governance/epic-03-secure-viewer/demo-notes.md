# E03 Secure book viewer — demo notes (for E10's `demo.md`)

About 10 minutes, on dev or locally (`pnpm dev`), after E02's part (`epic-02-publishing-watermarks/demo-notes.md`), with the same accounts. Phase 4's `demo.md` has their password and TOTP secret. From E03 on, members open their own copies; this part is shown from the members' side.

| Account | Role here |
|---|---|
| `director@demo.example` (Demo Director) | A BRC member: the "Your board book" card, the viewer, What changed, Search, Print. Recused from "Term loan, Delta Textiles", so his copy has a placeholder page for it |
| `board.member@demo.example` (Demo Board Member) | The BRC's chair: an officer, so the panel (E01, E02) with Open the book on their own copy; agrees the seeded late paper; reads the read-only Board of Directors book (step 8) |
| `secretary@demo.example` (Demo Company Secretary) | Publishes a Board of Directors meeting for the read-only step |
| `admin@demo.example`, `reviewer@demo.example` | The committee type's Board book section (maker-checker) |

**The seed.** The BRC's **Quarterly risk review** uses the Board committee type, so its policy is Print (the default). A few minutes after start-up, once the readers' copies of its current revision are made, a demo job adds Demo Director's notes (E04) and then a late change: the secretary replaces "Risk appetite statement 2027" ("Version 3: climate limits tightened."), the chair agrees the late paper, and the secretary publishes the next revision ("Late change: the risk appetite paper updated"). Every reader of that paper gets a new copy, so "What changed" shows without making a change live. The demo's **Board** committee type is **Read only** for members (a new version drafted by `admin@` and published by `reviewer@`, as the management committee's change was).

| # | Show | Who, where | What to point out |
|---|---|---|---|
| 1 | The card | `director@` → My meetings → Quarterly risk review | "Your board book": "Revision n · p pages · issued {date}", "Changed since your previous version: item n." with See what changed, Open the book, the policy line ("Your name is on every page. Printing is recorded.") and "Earlier versions (n)". The notice "Your board book is ready" in the bell opens the same place |
| 2 | The viewer | Open the book | "Board book · BRC … · revision n", "Page 1 of m", zoom, Bookmarks. His name, the revision, the date and the copy code at the head of every page, and across it. His placeholder page for "Term loan, Delta Textiles": "This item is not in your book" |
| 3 | What changed | What changed | The replaced paper's item, which opens at its first page ("Changed in this version" on the page). Earlier versions: the versions menu, "This is revision n−1. Your current version is revision n. Open it". An earlier version has no Print |
| 4 | Search | Search (or F, Ctrl/⌘+F) → "climate" | "n results", each "Page n …before **match** after…"; choosing one moves there and marks the words on the page. Searching happens on the server over his copy's text; the words are never in the address. "No results for …" mentions scanned pages |
| 5 | Print | Print (or Ctrl/⌘+P) → This item → Print | "Item n · {title}: pages a–b". The print is recorded first, then "Preparing 3 of 19 pages" and the browser's print dialog with the pages as images, his name on each. The auditor sees `book.copy.printed` with the range. The browser's own print menu prints only "To print from your book, use Print in the book viewer" |
| 6 | No download | — | Download is not offered: the Board committee type allows Print only (the default). Print and download is a committee type setting |
| 7 | Idle close (talk, or set 5 minutes) | Leave the viewer untouched | After the policy's minutes the book closes and says so; nothing of it stays in the page. The session's own idle limit still applies |
| 8 | Read only | `secretary@` → Board of Directors → schedule a meeting, add a paper, publish; then `board.member@` → that meeting → Open the book | No Print or Download. Ctrl/⌘+P: "This book cannot be printed. Printing is turned off for the Board of Directors. Your name is on every page of your copy, and opening it is recorded." The browser's print prints that sentence, not the book |
| 9 | The policy | `admin@` → Administration → Committee types → Board → Meetings → Board book | "What members may do with their copy": Read only, Print, Print and download; "Close the book after 15 minutes without use", "In words" and "Example"; "What these settings do, and do not do". A change is a new version, reviewed by `reviewer@` on its Changes tab ("Board book: what members may do with their copy") |
| 10 | Honest limits (talk) | — | Screenshots, photos and a technical user's copy of the file cannot be stopped. The name on every page and the audit of every opening, print and download are the controls (runbook "Members' copies") |

Point out: members read only their own copy, and only what they may read now (a late declaration takes the copy away at once); print and download only on the current copy, as the committee type says; every print is recorded before it happens and carries the reader's name; the book closes when left alone.

Automated evidence: `web/e2e/smoke/book/e03-t5-member-viewer.spec.ts`, `e03-t6-search-print.spec.ts` (search and jump; print with the audit checked; a read-only Board of Directors meeting) and `web/e2e/smoke/forum-types/e03-t6-book-policy.spec.ts`; `MemberBookApiIT`, `BookSearchPrintIT`, `ForumTypeBookPolicyIT`, the members' endpoints in `PaperLeakIT` and `RecusalLeakIT`; Vitest `my-book.test.tsx`, `book-search-print.test.tsx`, `book-policy.test.tsx`; the nightly page 1 timing and `book-volume`.

**Not done by a person:** the manual keyboard and screen-reader pass over the card, the viewer, Search (F, Ctrl/⌘+F, the results list) and Print (Ctrl/⌘+P, the progress bar) is carried, as earlier epics carried theirs (overview §5). axe runs at every step of the journeys and the Vitest suites.

On dev, check first that the late change has happened: the secretary's panel shows the latest revision, and Demo Director's card says "Changed since your previous version". The demo data drifts (seeders only fill gaps), and the job runs only once the copies are made; on a long-lived environment it may have run long ago. The Board of Directors has no seeded meeting, so step 8 publishes one.
