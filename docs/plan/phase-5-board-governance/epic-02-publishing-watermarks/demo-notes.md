# E02 Book publishing and watermarked copies — demo notes (for E10's `demo.md`)

About 8 minutes, on dev or locally (`pnpm dev`), after E01's part (`epic-01-book-compiler/demo-notes.md`), with the same accounts. Phase 4's `demo.md` has their password and TOTP secret. In E02 only officers open copies; members get theirs made now and open them with E03's reader, so this part is shown from the officers' side.

| Account | Role here |
|---|---|
| `secretary@demo.example` (Demo Company Secretary) | The BRC's secretary: the copies on the panel, Open the book (her own copy), See someone's book, What changed, Compile again |
| `board.member@demo.example` (Demo Board Member) | The BRC's chair: the same panel, without Compile again |
| `director@demo.example` (Demo Director) | A BRC member recused from "Term loan, Delta Textiles": his copy has placeholder pages; no panel for him |

The meeting is the BRC's **Quarterly risk review**, as in E01. The start-up backfill made its readers' copies from its READY books. These are first copies, so nothing is marked as changed yet: step 4 makes a change live.

| # | Show | Who, where | What to point out |
|---|---|---|---|
| 1 | The copies | `secretary@` → BRC → Meetings → Quarterly risk review → Agenda | Under the book's state: "n copies made, each marked with its reader's name". Every reader has their own copy, and the officers too. Copies are made once, in the background, not each time someone opens one |
| 2 | Her copy and its mark | Open the book | The title says "your copy". At the head of every page: "Demo Company Secretary · {committee} · Revision n · {date} · Copy XXXXXXXX". Her name runs across each page in light grey. The text can still be selected and searched, the bookmarks are there, and the pages are the book's own pages: nothing is added. No download or print yet (E03) |
| 3 | Someone's copy | See someone's book → Demo Director | "Copy for Demo Director": his name and his own code on every page, and his placeholder pages for the items he is recused from. The audit shows `book.copy.opened` with him as the owner and the secretary as the actor |
| 4 | A late change | On the agenda, the item "Business continuity test" → Replace "Business continuity test" → Replace with a new version (any PDF), then Publish revision {n} with a note | The panel shows "Making copies… 3 of 7" with a bar, then "7 copies made…" without a reload. The book was compiled again first, as in E01. The paper is in every reader's book, so everyone gets a new copy |
| 5 | What changed | Open "What changed in revision n" | "New version for 7 people · 0 unchanged". One line per book: "2 people: 1 item changed", "Item n · Business continuity test: paper replaced". Each line comes only from the new book: an item that left someone's book is counted, never named |
| 6 | The change on the copy | See someone's book → Demo Director | Page 1 says "Changed since your previous version: item n". The item's first page says "Changed in this version". These are printed too, so a paper copy shows them |
| 7 | Only those whose book changed (optional) | `director@` declares an interest in "Liquidity and funding update"; then `secretary@`'s panel | About half a minute later, one new book and one new copy, for him only: "Making copies…" counts one more. Nobody else gets a copy, and his older copies holding that item are no longer served |
| 8 | Members see nothing yet | `director@` → My meetings → Quarterly risk review | No panel. His copy exists, but members open copies with E03's reader. The "your board book is ready" notice is built but switched off until then |
| 9 | Tracing a leak (talk, optional) | — | The code on any page finds the copy, its owner and every opening in the audit (runbook "Copies", "Finding a copy from a leaked page"). Be honest: a determined person can remove a mark or crop a photo. The mark is attribution and deterrence; the audit is the rest |

Point out: one copy per person and book, made only when their book changes; the mark is text drawn into each page (no layer or annotation to switch off) with the reader's name, the revision, the date and a copy code; a copy is the book's size (about 12 MB for 1,500 pages, made in seconds); copies are kept under the forum's retention. The runbook is `docs/runbooks/board-books.md`, section "Copies".

Automated evidence: `web/e2e/smoke/book/e02-t4-book-copies.spec.ts` (publish, copies made, open her copy with the code on page 1, Demo Director's copy, revision 2 with What changed, a member without a panel; 1440 px English and 390 px Arabic); `CopyStamperTest` (every page of 15 members' copies carries the right name, revision, date and code), `BookDiffTest`, `BookCopyIT`, `BookCopyApiIT`, `CopyNoticesIT`, the COPY surface of `PaperLeakIT` and `RecusalLeakIT`; nightly `book-volume` (`CopyVolumeTest` and `BookVolumeIT`: 15 copies of a 1,500-page view) and the visual and pseudo-locale specs.

On dev, check first that the meeting's copies are made: the panel says "n copies made". The demo data drifts, because seeders only fill gaps. If it says "Making copies…" for long, the copy job is waiting for storage (runbook, "Copies"). The counts in steps 4–5 depend on the meeting's readers and books on the day; the wording is the same.
