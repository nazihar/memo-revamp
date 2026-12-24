# Reading and marking group: handoff

Items 10 (the board book viewer's layout) and 2 (one marking tool for memos and board books), on `updates/step-3-viewer`,
started from the Memos group's branch (`d85129d4`). Built as `../plan.md` says; what differs or was decided while building is
below. No pull request: it goes in with the signatures group as step 3.

## What was built, and where
| Item | Web | Backend |
|---|---|---|
| 10 | `components/doc-viewer/`: `viewer-frame.tsx` (the two bars, side panels, sheets, phone bar, notice), `use-viewer.ts` (panels, zoom, tool, focus), `BookViewer.tsx` on them | none |
| 2, reading and marking | `features/memo/reader/` (`MemoReader`, `MemoMarks`), loaded with its page only; `pdf-search.ts` (search in the browser) | `common/marks/`, `MemoMarks`, `MemoMarksController`: `GET /memos/{id}/marks`, `POST /memos/{id}/marks/ops` |
| 2, sending | `memo/decide/SendComments.tsx` in the decision box and Write a note; `memo/notes/SentComments.tsx` on the note sheet | `commentIds` on approve, return, reject and note; `memo_sent_comment`; the final record's note sheet prints them |

## Worth knowing
- **Migration:** `V28__marks_and_sent_comments.sql` (the signatures group has V27).
- **`TaskDecisionRequest`** is the body of approve, return and reject. The name `DecisionRequest` belongs to committee
  decisions: two classes with one name share a schema in the contract, silently.
- **For the signatures group:** `MemoReader` gives `DocPages` its `PageViews` (`viewer.pageViews`) for a layer over the pages;
  `{comments.part}` sits in `DecisionDialog` between the remark and "Next task"; `DocUse` has `'memo'`.
- **Every version is read as its PDF.** The read-only ONLYOFFICE view is gone; the editor opens only with `mode=edit`. The
  Open button still shows only where a document server is set up, because the same server makes the PDF.
- **The smoke stack has no document server**, so the journey `item-02-mark-and-send.spec.ts` gives the page its PDF; the marks,
  the decision and who sees what are the server's own.
- A sent mark cannot be sent again until it is changed. A comment on an earlier version may be sent; the list says which version.
- The API's `comments` are on each entry of the note sheet. Search on the server does not look in them.
- The quote is what the sender selected, not checked against the document (accepted in the threat model).

## Not on the drawings
- A version older than the current one says so in a band, with "Open the current version", as the board book does.
- "Earlier" in the board book's Notes shows only when there are notes on an earlier version.
- Someone else's shared note, or a sent comment, opens under the words it is about; before, its card covered them.

## Security review
Done by the builder over the whole branch, against the threat model in `../plan.md`; the step 3 pull request should have one
by somebody else. Nothing to fix. Checked: every query of `memo_mark` names the signed-in person; a mark's id is unique per
person, so another's is neither refused nor revealed; the memo's read rule runs before anything else; the comments are picked
before the decision and written in its transaction; the grants and row-level security of both tables; bound parameters only;
marks reach no log, audit entry, notification, search index or browser storage; words are rendered as text on screen and in the record.

Accepted: the quote is the sender's own selection.

## Tests
- Backend: 3,690 tests of the memo, book, audit, authorization, contract and architecture packages, 2 skipped, none failed;
  detekt and ktlint clean.
- Web: all 1,844 unit tests; type check, lint and the Arabic catalogue clean. Pseudo-locale 8 of 8.
- Browser: 100 journeys of the memo pages, the board book and the app sweep: 99 passed, 1 skipped itself (no document server).
  The whole suite has not run in one go; it runs before the step 3 pull request.
- First page's scripts: Home 250,981 of 256,000 bytes, 132 more than the Memos group left.
- Reference pictures: the board book viewer's rendered again, one new for the tablet; four new for a memo's marking page and
  its Return box.
- Not seen yet: a memo marked on a PDF the document server made. That needs dev or a stack with the server.
