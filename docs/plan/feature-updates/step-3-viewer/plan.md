# Feature updates, Reading and marking group: plan

Items 10 (the board book viewer's layout) and 2 (one marking tool for memos and board books) of the owner's list, agreed
2026-12-23/24. Boards: `docs/design/web-ui/feature-updates/viewer.mjs`, approved as drawn on 2026-12-24. Branch
`updates/step-3-viewer`; it goes in with the signatures group as one PR. No new dependency.

## Order
1. Item 10: the shared viewer pieces (two bars, side panels, phone bar and sheets, floating instruction), then the board book on them.
2. Item 2, server: private marks on memos, sent comments on the note sheet and in the final record; contract and client.
3. Item 2, web: the memo's reading page on the same pieces; the comments list in the decision box and Write a note; the note sheet.
4. Security review of the branch, accessibility checks, end-to-end journeys.

## Item 10: the viewer

| Window | Top row | Second row | Panels |
|---|---|---|---|
| 1,024 px and wider | Back, title, version, "Now Item 5" (live meeting only); Print, Download, About | Bookmarks, What changed, Search; zoom and page; Highlight, Note, Draw, colour; Notes. All with words | Beside the pages: Bookmarks, What changed, Search and About on the start side, Notes on the end side |
| 640 to 1,023 px | The same places | The same places, icons only at 44 px, with tooltips and names | Over the pages |
| Below 640 px | Back, title, page; under it the "Now" strip | A bar at the bottom: Bookmarks, Search, Mark up, Notes, More | Bottom sheets |

- The Read button is gone: pressing the tool again, Done or Escape goes back to reading.
- A tool's instruction floats over the top of the pages, so nothing moves when a tool is pressed. On phones it takes the
  place of the bottom bar, with the colours and Done.
- One panel on each side can be open, so Bookmarks and Notes can be open together on a wide window.
- Unchanged: the reader's own watermarked copy, idle closing, print and download policy, versions, following a live meeting,
  sharing, download with notes, the keyboard (F, Ctrl+F, Ctrl+P, Escape, arrow keys on a note), director mode's sizes.

## Item 2: marks on a memo

**Private marks.** `memo_mark` holds a person's highlights, notes and drawings on a version of the memo's document. The shape
and limits are the board book's (ADR-0081), so the shape's code moves to `common.marks` and both use it.

| API | What |
|---|---|
| `GET /memos/{id}/marks` | The caller's own live marks on the memo, on every version, with whether each was sent as it stands |
| `POST /memos/{id}/marks/ops` | 1 to 100 operations (CREATE, UPDATE, DELETE), each APPLIED, DUPLICATE or REJECTED with a code; the web's queue is the board book's |

- Simpler than the board book's: the newest change wins for the whole mark (clock, device, operation id), with no stored history,
  feed or sharing. Deleting removes the words at once and keeps an empty row, so a late operation cannot bring a mark back.
- A mark is made on a version of the memo's own document. Marks stay with the version they were made on.
- Limits: 2,000 live marks and 2 MB per person and memo, and the board book's limit on batches a minute.

**Sending comments.** Approve, Recommend, Return, Reject and Write a note take `commentIds` (`TaskDecisionRequest`,
`NoteRequest`): the ids of the caller's marks to send. The server copies each mark's page, version, place, quote and words into `memo_sent_comment` in the same transaction as
the decision or note. The copy never changes; the mark stays private, and editing or deleting it does not touch the copy.

- Only marks with words can be sent. A drawing, a highlight without words, somebody else's mark, a mark on another memo and an
  unknown id all give the same 422, and then nothing is decided or posted.
- A decision without a remark may still carry comments. They belong to the decision's action, or to the note.
- Everyone who can open the memo sees them on the note sheet with "Show on the page", and they are printed in the final record's note sheet.
- The list is not ticked for the approver. Marks already sent as they stand are left out of it.

**Data:** `V28__marks_and_sent_comments.sql` (memo), two new tables, expand only.
- `memo_mark`: row-level security by organisation; read and written only by queries that name the signed-in person.
- `memo_sent_comment`: append-only (no UPDATE, DELETE or TRUNCATE for the application), like the note sheet.

**Reading page.** `/memos/{id}/document?mode=view` shows the version's PDF with the same viewer and tools: Back, title, version,
Download, About; Search, zoom, tools, Notes. Compare versions moves into the version menu. Search looks through the PDF's own
words in the browser. A version whose PDF is still being made says so and asks again; one without a PDF offers Download.
`&comment=` opens it at a sent comment, on the version and page it was made on, with the comment drawn there. The note sheet
says where, so no version or page is in the address. The editor now opens only with `mode=edit`; every reading is of the PDF.

## Threat model

| Threat | Answer | Test |
|---|---|---|
| Someone reads another person's marks: another reader of the memo, the approver before or after, an administrator, an operator, someone acting for the approver | Every query names the signed-in person; no endpoint, view, export, search or notification carries a mark or that one exists | Reader, initiator, administrator and delegate get their own empty list; operations on another's mark answer as for an unknown one |
| Reading marks after losing access to the memo | The memo is read first with the reader's rule (404); marks come back with access | Revoked share |
| Another organisation | Row-level security, forced, on both tables; 404 | Cross-tenant tests and the row-level security meta test |
| A drawing or private comment goes out by mistake | Nothing ticked; the server refuses drawings and marks without words even when asked; only the ids sent are copied; the footer says who will see them | Server refusals, and a test that nothing is ticked |
| A comment is sent in someone else's name, or by someone who may not decide or write | Same checks as the decision or the note; the marks must be the caller's; the author is taken from the session | Other person's mark, copy recipient, closed memo |
| The record is changed later | Append-only grants; the copy is independent of the mark | UPDATE and DELETE refused by the database; editing the mark leaves the copy |
| A decision counted twice, or comments sent twice | The decision's idempotency key; comments are written in its transaction | Double submit |
| Quoted words that are not in the document | The quote is what the sender selected and is shown as theirs, beside "Show on the page" so anyone can check it. Accepted: a sender could already type a false quote in a remark | None |
| Flooding | Size limits on every field, batch, mark count and bytes; rate limit | Limits |
| Script in a mark's words | Plain text, rendered as text; the page keeps the strict CSP | Component test |
| Marks in logs or the audit trail | Audit says how many and which memo, never words | Audit tests |

## Tests
Server: each endpoint's happy path, the refusals above, double submit, audit. Web: unit tests for each piece in both layouts,
nothing ticked, the list's rules, words kept when the box closes. End to end: `smoke/book` updated for the new layout; `smoke/memo-updates/item-02-mark-and-send.spec.ts`:
an approver marks a memo, returns it with one of two comments, and the initiator sees only that one; accessibility checks on both.
