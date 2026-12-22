# E04 Annotations — demo notes (for E10's `demo.md`)

About 8 minutes, on dev or locally (`pnpm dev`), after E03's part (`epic-03-secure-viewer/demo-notes.md`), with the same accounts. Phase 4's `demo.md` has their password and TOTP secret.

| Account | Role here |
|---|---|
| `director@demo.example` (Demo Director) | A BRC member: his copy of the Quarterly risk review carries the seeded marks; he adds, shares and prints with notes. Recused from "Term loan, Delta Textiles", which is not in his book |
| `secretary@demo.example` (Demo Company Secretary) | Receives the note shared with "the secretary": Shared with me |
| `board.member@demo.example` (Demo Board Member) | The BRC's chair, another reader a note can be shared with |
| `admin@demo.example` | An administrator who sees no one's notes |

**The seed.** On the BRC's **Quarterly risk review**, once the readers' copies of its revision are made (a demo job, a few minutes after start-up), Demo Director has on his copy: on "Liquidity and funding update" a highlight of "LCR 168 per cent." with a note and a drawing; on "Business continuity test results" a note shared with the secretary; and on "Risk appetite statement 2027" a highlight with a note. Then the secretary replaces that paper ("Version 3: climate limits tightened."), the chair agrees the late paper, and the secretary publishes the next revision ("Late change: the risk appetite paper updated"), so his new copy has the first three marks in place and the highlight on the replaced paper under "Earlier".

| # | Show | Who, where | What to point out |
|---|---|---|---|
| 1 | The marks | `director@` → BRC → Meetings → Quarterly risk review → Agenda → Open the book → Notes | "Only you see your notes unless you share one." Mine groups the marks by page with the item's title; choosing one goes to its page and opens its card ("Your note · page n", "Only you can see this note." or who it is shared with) |
| 2 | Carried forward, and Earlier | Notes → Earlier | The highlight on the replaced paper: "revision n−1 · item x", with Open revision n−1. Marks on papers that did not change moved to the new copy by themselves; a mark is never moved onto a new version of a paper |
| 3 | Highlight, note, draw | The tool row: Highlight (select words), Note (click a place, or "Add a note to this page"), Draw (Undo last stroke, Done) | Saved as you go; offline, "Not saved yet. We will keep trying." Every tool works from the keyboard (a note's marker moves with the arrow keys). Escape steps back one thing at a time |
| 4 | Share a note | The highlight's card on the liquidity update → Share → Demo Board Member → Share | Any reader of the meeting may be chosen: one who cannot see the item (recused, or not on a restricted item) is never shown the note and is not told, and nothing says so, which would reveal their declaration (PR #409 security review M1; the journey `e04-t6-share` names a recused reader). Then "Note shared with … They have been told." The notice they get names the author, the committee and the date only |
| 5 | Shared with me | `secretary@` → the bell → the notice, or the meeting → Open the book → Notes → Shared with me | The seeded note from Demo Director, grouped by author, and its marker with his initials on the page; read only ("Shared with you. Only Demo Director can change it."). The switch "Show notes shared with me on the pages" hides them |
| 6 | Stop sharing | `director@` → the card → Share → Stop sharing | Within a minute the secretary's open viewer loses the marker |
| 7 | Print with my notes | Print → This item → Include my notes → Print | The pages with the marks and numbered notes, and a last page "My notes". The audit's `book.copy.printed` says `withNotes: true`. Notes shared with you are never included |
| 8 | Nobody else sees them | `admin@` → the audit for the meeting | `book.annotations.changed` and `book.annotation.shared` with counts and ids, never a word, page or drawing. No screen shows a member's notes to an administrator |
| 9 | Download with my notes (optional) | Only under Print and download: change a committee type's policy first (E03 step 9) | "Download with my notes" prepares the copy with the notes as PDF comments; the file is kept for its owner for an hour, downloaded once |

Point out: notes are private by default; sharing reaches only readers who may see the item now, and stops by itself when either side declares an interest; nothing of a note leaves the people it is shared with, not even to administrators or search; marks follow a paper into a newer version only when that paper did not change.

Automated evidence: `web/e2e/smoke/book/e04-t5-annotate.spec.ts` and `e04-t6-share.spec.ts` (two users: share, see, withdraw; a recused reader named and never shown it; print with notes checked through the audit); `AnnotationApiIT`, `AnnotationShareIT`, `AnnotationGuardIT`, `AnnotationExportIT`, the ANNOTATION surface of `PaperLeakIT` and `RecusalLeakIT`; Vitest `book-annotate.test.tsx`, `book-share.test.tsx`, `book-notes-export.test.tsx`, `print-notes.test.ts`; nightly `AnnotationVolumeIT`.

**Not done by a person:** the manual keyboard and screen-reader pass over highlights and notes (the tools, a marker moved by keys, the card, the Notes panel, the share dialog) is carried, as earlier epics carried theirs (overview §5). axe runs at every step of the journeys and the Vitest suites.

On dev, check first that the seed has run: Demo Director's Notes show his marks and an Earlier entry. The demo data drifts (seeders only fill gaps), and the job waits for the copies.
