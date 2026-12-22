# E09 — Room ↔ board book seams (2026-12-22)

The seams T3 and T4 planned but could not build while the book lane was not in the branch (`T03.md`, `T04.md`). phase5/rooms now holds book (#409's lane), voting part 2 and director E08. Backend only: the room screens (T6, T7) still wait for the owner's board review. Design: `design.md` "As built", book seams.

## What was built
- **Readers** (`meeting`): `PaperViewers` makes an invitee a member of a room only while it is SCHEDULED (before, an INVITEE row made them a member in every state and only `open` was false, so a closed room's invitees stayed among `BookSources.readers` and would have been planned an empty book and a copy, and told of it). Now `readers`, `readerView`, `readerViews` and `committeeReaders` of a room are its current invitees while open and its officers always. `BookPlanScheduler` re-plans on `INVITEES`, `ROOM_EXTENDED` and `ROOM_CLOSED`.
- **Cover** (`book`): `BookRevision.kind`; a room's cover prints "Review room · Closes {day, date, time} ({zone})" in place of the mode, and carries `kind` "REVIEW" in the plan, written to the canonical form only when set (meetings' keys unchanged).
- **Copy notices** (`book`): a room's copy is told as `MEETING_ROOM_PAPERS_CHANGED` (new kind; mail template `ROOM_PAPERS_CHANGED`, English and Arabic: committee, room number, closing time, link with `?copy=mine`; in the app also the revision), and only when the lines or papers of the reader's book changed since their previous copy. A first copy (the design's rule) and a copy that only moved the closing time tell nobody; both are still claimed. `AgendaNotices` now skips rooms: a room's later revision reached its invitees as "the meeting's agenda has changed" in the meeting's words besides the copy notice.
- **Sharing notes**: no code change; `committeeReaders` documented for rooms.
- **Leak suites**: `com.memo.room` in `PaperSurfaceRegistry.modules` and in `PaperLeakIT`'s modules; the ROOM surface (room page, tracker, sign-off, my rooms, the committee's rooms) in `endpoints`, "Remind now" in `officersOnly` with an officer probe (409 `NOT_REVIEW_ROOM` on the suite's meeting); recusal columns for the sign-off endpoint in `p5-e09-rooms.yaml` (404: the suite's planted meeting is not a room). `RoomPlanter` (test) plants an open room for both suites. `PaperLeakIT`'s ROOM probe: d1 and d3 invited, the guest, forum.read and the alternate not; canaries in the room's title (non-invitees), a matter restricted to d2 with its title hidden, a confidential matter (d3 not cleared) and d2's comment; the room page, tracker, sign-off, lists, agenda, the papers they may not read, their notices and every email. `RecusalLeakIT`'s ROOM probe: the room is planted before the meeting (so its declarations' notices precede the IN_APP baseline), the four viewers declare on its canary matter, the control declines it with a canary comment; the room page (the matter as RECUSED, no title, not reviewable), sign-off 403, the officers' tracker without the matter, "Remind now", the agenda, the matter's paper (404) and each viewer's book of the room.

## Decisions where the design was silent
- **Who an invitee may share a note with:** the room's officers only (the conservative reading). `committeeReaders` takes seated rows (MEMBER, ALTERNATE) and a room has none, so a non-officer invitee is offered the officers and "the secretary"; the officers are offered every current reader. Offering other invitees would tell each invitee who else was invited, which the room's screens never do (Q5: officers only see others' sign-offs).
- **What "first copy" means:** a person's first copy in the room (no earlier READY copy: the copy has no change), whether at opening or when invited later; the officers' first copies are quiet too.
- **"Later versions use room wording":** only when papers or lines changed; a copy that only changed the cover (an extension) is quiet, since `MEETING_ROOM_EXTENDED` already told the invitees. A new kind rather than a parameter on `MEETING_BOOK_READY`, so the email names the room and its closing time, not a meeting date.
- **The cover line** keeps the label "Mode" (the design: "in place of the mode") and the "When" line (opened – closes).
- **No meeting agenda notices for rooms** (`AgendaNotices`): fewer notices, in the room's words only.

## Tests
| Test | What | Result |
|---|---|---|
| `RoomBookIT` (4, new) | readers while open, after invite, removal and close (books, `mine`, copy content 404); the room's cover and kind, a meeting's without; first copies and an extension quiet, a late paper told once in room words (in the app and by email, no title), no agenda notice; sharing recipients | 4 pass |
| `PaperLeakIT`, `RecusalLeakIT` | the ROOM surface and the meta-tests | 2 + 5 pass |
| `com.memo.room.*`, `com.memo.book.*`, `AgendaNotificationsIT`, `RecusalRuleIT`, `MailTemplatesTest`, `AuthorizationMatrixTest`, `EndpointCoverageTest`, `OpenApiContractTest`, `ArchitectureRulesTest`, `ModularityTest` | one run, 3,496 tests | pass, 6 skipped (volume checks); `BookApiIT`'s status p95 was 344 ms against 300 under the full parallel load, and 63 ms when run again on its own (8 pass) |
| detekt, ktlint | backend | pass |
| `lefthook run pre-commit --all-files --job web-format` | prettier through node on every web file (lefthook chunks the list) | pass |

`RoomPlanter` invites before it restricts a matter: a restriction must name people in the room's audience (`RESTRICTION_AUDIENCE`).
