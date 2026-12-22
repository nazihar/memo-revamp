---
status: accepted
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); accepted at the E04 close (T7), 2026-12-21
---

# 0081 — Book annotations: paper-page anchors in a normalised page frame, append-only operations, private by default, shared within recusal

## Context and problem statement
Phase 5 E04 lets members highlight, write notes and draw on their book copy (ADR-0078) in the viewer (ADR-0080, E03).
- Annotations are private by default and may be shared with named members or the secretary, and the share can be withdrawn.
- They must survive a new book version where the page did not change.
- They must export into standard PDF annotations.
- The director app (6b) must reuse the same records with PDFKit and Android, and merge offline changes deterministically (`MASTER_PLAN.md §2.3`).
- Administrators never see them, they are never in search, and shared ones follow recusal (ADR-0062).

Research: `phase-5-board-governance/epic-04-annotations/research.md §2`.

## Decision drivers
- One record that PDF.js, PDFKit and Android all draw the same way, at any zoom.
- Carry-forward with no guessing: show a mark only where the page is the same.
- A deterministic merge of offline edits from several devices.
- Least privilege: the author's own, recipients only within their view, nobody else.
- No new dependency; the copy's bytes and watermark untouched by export.

## Considered options
- **Coordinates:**
  1. **Normalised upright page frame**, integers 0–10,000 (chosen);
  2. PDF user space in points;
  3. text anchors (W3C quote and position selectors);
  4. PDF.js's editor, with the PDF as the store.
- **Anchor:**
  - (a) **the paper page** `(item, paper, file version, page in paper)`, with book pages only for generated pages (chosen);
  - (b) the book page of the copy, with carry-forward by copying to new versions.
- **Storage:**
  - (i) **append-only operations with a server-side fold** (chosen);
  - (ii) mutable rows with optimistic locking.

## Decision outcome
Chosen: options 1, (a) and (i).

- **Frame:**
  - x and y are integers 0–10,000 across the page as shown: its crop box after `/Rotate`, origin at the top left, y down.
  - An ink width is in the same unit, relative to the shown width.
  - For export, with crop box (x0, y0, x1, y1), W = x1 − x0, H = y1 − y0, and u = x/10,000, v = y/10,000, the user-space point is:

    | /Rotate | x | y |
    |---|---|---|
    | 0 | x0 + u·W | y1 − v·H |
    | 90 | x0 + v·W | y0 + u·H |
    | 180 | x1 − u·W | y0 + v·H |
    | 270 | x1 − v·W | y1 − u·H |

  - PDFKit and Android apply the same table (PDFKit's page space is this user space).
- **Anchor:**
  - The server resolves the anchor from the copy and the book page the client names, using `book_entry`.
  - A copy's pages are its book's, and a paper version's pages are the same in every book (ADR-0078). So a PAPER anchor is **placed** in any copy whose book carries that file version, at `firstPage + paperPage − 1`.
  - Marks on generated pages (cover, contents, dividers, placeholders) stay on their book version and cannot be shared.
  - Nothing is copied when a version is published. A mark not placed in the reader's current copy is listed "on an earlier version".
- **Operations:**
  - The kinds are CREATE, UPDATE, SHARE (the whole audience) and DELETE.
  - Each has a client UUIDv7 id, which is the idempotency key, a Lamport clock and a device id.
  - The fold orders by (clock, device, id). Per field, the last writer wins, DELETE is final, and type and anchor come from CREATE.
  - The server keeps the folded row. The author's feed has a gapless sequence per author and meeting, for 6b.
  - As built (PR #409 review B-S7): the feed leaves out the operations of the author's hidden annotations, so a cursor alone would skip them for good once they are visible again. Each meeting has a view epoch (`book_meeting.view_epoch`), raised by a plan whenever any reader's view changes (a declaration, a withdrawal, a restriction, a change of audience). The feed answers `epoch`; a client sends the last one it saw as `epoch=`, and the answer carries `resync: true` when it differs. The client then reads the feed again from `after=0` and folds it afresh. The epoch is per meeting, not per reader: a reader may be told to resync for another reader's change, which costs a read and never a missed operation.
  - As built (PR #409 security review M6): the operations' stored payloads are counted per author and meeting (`book_annotation_log.payload_bytes`), across all of that member's copies of the meeting. A batch that would take them past 5 MB is refused `QUOTA` (422) for the whole batch; operations that free space (a DELETE, whose payloads are cleared) are always taken, so a member at the limit can make room.
- **Sharing:**
  - The audience is `{members[], secretary}`, and an empty one means private.
  - Named members must be readers of the meeting, never its author; "the secretary" is whoever is in office when read. There is no sharing with the whole meeting.
  - As built (PR #409 security review M1): any reader of the meeting may be named, whether or not they see the mark's item. Refusing a member who does not see it told the author who was recused or restricted, which a declaration of interest must not reveal. A recipient who does not see the item is never shown the mark (the placement and view rules below), and is not told of it.
  - As built (PR #409 security review M3): the recipients a member may pick are the committee's members and alternates, and the officers (the secretary option); guests and item attendees are not listed to them. Officers keep the meeting's full list of readers.
  - A recipient sees a shared mark only if all of these hold:
    - it is placed in their current copy (so within their view);
    - the author is still a reader;
    - the author is not recused from the item.
- **Never shown to others:**
  - no endpoint reads another person's annotations except as a recipient;
  - officers' previews and administrators have no path;
  - `search` never reads them;
  - audit details, logs, notices and job payloads carry ids and counts only.
- **Export:** PDF Highlight (QuadPoints in Z order), Ink and Text annotations with appearance streams, added by PDFBox `saveIncremental` to the owner's current copy. It is allowed only where the book policy allows download (ADR-0080). Printing can include the notes.
  - As built (E04 T4): a background job writes it (`AGENTS.md` §4); the file waits only for its owner, is served once through their own endpoint and is deleted after the download or an hour (its purpose `book.annotated` is the first purgeable one outside the import, ADR-0055).
  - As built at phase close (E10 T3, PR #409 security review L8): when the purge job is lost (a crash), the daily `book-purge-sweep` purges the file of a copy with notes past its hour, deleted or failed; it also purges generated book versions no row points to (`book.file`, `book.text` and `book.copy` are purgeable now). Rows and hashes stay; each purge is audited `file.version.purged`. The table above matches PDF.js 6.4.299's `convertToPdfPoint` for every rotation on a crop box off the origin.

### Consequences
- Good:
  - Carry-forward is exact and free.
  - Recusal holds through the anchor: a recused reader's copy has no pages of that paper, so it has nowhere to place the mark.
  - 6b gets a merge it can reproduce on the device.
  - The integer frame keeps folds and tests exact.
- Bad:
  - A mark on a replaced paper does not follow to the new version. It stays "on an earlier version", which is honest but may surprise.
  - One more table pair to retain with the book.
  - The 6b client must implement the same fold. It is specified here and property-tested on the server.
- Follow-ups:
  - E09 adds an anchor kind for review-room documents.
  - 6b builds the offline client on the feed.
  - Whether deleted content is cleared from the operations is the lead's E04 Q2.

### Confirmation
- `AnnotationFoldTest`: Kotest property; every permutation of the same operations gives the same state.
- `AnnotationFrameTest`: the table above, round-tripped for each rotation and checked against PDF.js `convertToPdfPoint` goldens.
- `AnnotationApiIT`, the matrix `p5-e04-annotations.yaml`, and `RecusalLeakIT`/`PaperLeakIT` with the ANNOTATION surface.
- `PaperAccessArchTest` (no `search` dependency).
- The export opened in PDFBox and checked for each annotation's type and position.

## Pros and cons of the options
### 1. Normalised upright frame
- Good, because it is renderer- and zoom-independent, integer and simple to draw.
- Bad, because export needs the page box. One table covers it.

### 2. PDF user space
- Good, because it is native to PDF annotations and PDFKit.
- Bad, because every client must apply the crop box and rotation to draw, and errors shift every mark.

### 3. Text anchors
- Good, because they survive reflow.
- Bad, because they cannot hold ink and fail on scanned papers.

### 4. PDF.js editor
- Good, because the tools are ready-made.
- Bad, because the API is internal and unstable, and the PDF as the store cannot be merged or shared per person.

### (b) Book-page anchors copied forward
- Bad, because a background copy on every version and a guess about which pages "did not change".

### (ii) Mutable rows
- Good, because they are simpler online.
- Bad, because there is no deterministic offline merge for 6b.

## More information
- Amends ADR-0062 (the ANNOTATION surface; the author's recusal hides their shares).
- Extends ADR-0080 (print with notes; export follows the download policy).
- Relies on ADR-0078 invariant 1 (a copy's pages are its book's).
- Sources: `research.md` (accessed 2026-12-21).
