# E09 — Review of the rooms backend: dispositions (2026-12-22)

The review (`phase5/rooms` at ef06c802, backend and lefthook.yml) found 1 blocker, 9 should-fix items and 14 nits. Each one was checked against the code before it was fixed, and every one held. The line numbers were the files' own and close enough. All are fixed except four nits, which are recorded here with the reason (N10, N12, N13, and N7's test). One more defect came up while fixing them (X1). The lead's decisions applied: S9 literally as the owner's decision of 2026-12-22; B1 by the stricter rule; S3 by whole minutes, plus a refusal from the closing time on; S6 with budget tests.

## Blocker
- **B1. The declarations register leaked review rooms: fixed.** `DeclarationRegisterStore.page` (`meeting/internal/DeclarationRegisters.kt`) now leaves out a REVIEW meeting unless the reader is an officer of its committee (`m.KIND <> 'REVIEW'` on the non-officer branch). This is the stricter rule: an invitee does not get their room's rows either, because the register is a committee's record, not a room's. The export is built on the same page query, so it follows. Tests:
  - `PaperLeakIT`'s ROOM case plants a fourth, ordinary matter ("CANARY room ordinary matter": not restricted, not hidden, at the room's level). d2 (invited) declares on it with a canary nature, and a set-up check shows that the secretary's register has both canaries.
  - `forum.read` reads `/declarations`, `/declarations/export` and `/declarations/export?forumId=…` with 200 and finds neither canary, nor the room's label or id. The guest and the alternate get 403.
  - `RecusalLeakIT`'s ROOM probe reads the committee's register as the recused officers (only their own rows of the room) and as the others (403).
- **B1 sweep of the other cross-committee readers.**
  - Only the `meeting` module reads the meeting tables.
  - Meeting lists (`MeetingStore.page`, `ofForum`, my meetings), the calendar and ICS feeds, next meetings, Home's committee work, the director's places, analytics and the hourly sweep's meeting steps filter on `sits` or `notRoom()`.
  - `MeetingNotices` and the digest go through `MeetingAccess.relations`, which is room-aware.
  - Votes, minutes, decisions and actions refuse a room (409 `REVIEW_ROOM`), so the decisions and resolutions registers and the action lists hold no room content.
  - Search covers memos only (ADR-0061).
  - The audit export is for the audit permission, which reads everything by design.
  - The one remaining exposure is pre-existing and not a `forum.read` assumption: a submission placed in a room shows its submitter and the memo's readers the meeting id and date, as it does for a draft meeting. Nothing else needed a change.

## Should-fix
- **S1. Closing counts for a recused secretary: fixed.** `RoomNotices.onClosed` sends one notice per secretary, with counts over the matters that secretary sees in full and is not recused from. `RoomNoticeReadersIT`: the recused secretary gets 0/0/0/1, the other 1/0/1/1.
- **S2. Notices not filtered by clearance: fixed.**
  - `RoomNotices.tell` (used by every room notice and by the reminders) drops anyone whose clearance rank is below the room's level.
  - `onSignedOff` also needs the paper rule's `seesItem` and no recusal for each secretary (`MeetingViewers.ofUsers`), which covers N14.
  - `RoomNoticeReadersIT`: a level-1 room created by a cleared secretary tells an uncleared secretary nothing of a sign-off or the close. An invitee whose clearance was lowered is not told of the extension.
- **S3. Sign-offs after the closing time; sub-second closing times: fixed.**
  - `closesAt` is cut to the whole minute on create (the default too), open and extend.
  - `closeAtDeadline` compares epoch seconds.
  - A room is open only while SCHEDULED and before `endsAt` (`Rooms.open`), and this is used everywhere: `MeetingAccess.relations` (invitees lose the room at the closing time), `PaperViewers`, `ReviewRooms.eligible` and `openRoomsOf`, `SignOffs` (409 `ROOM_NOT_OPEN`), the shown state (CLOSED from the closing time), "Remind now" (409 `WRONG_STATE`) and extend (N6).
  - `RoomClosingTimeIT` covers the truncation on all three writes and a room past its time while still SCHEDULED. It also checks the timer firing on the epoch second.
- **S4. "Remind now" not serialized: fixed.** `remind` locks the room's row (`ReviewRooms.locked`, FOR NO KEY UPDATE) before reading the last reminder. `RoomRunIT` runs two at once: one reminds, the other gets 409 `REMINDED_RECENTLY`, and each pending invitee is reminded once.
- **S5. A re-invited person twice: fixed.** Both the tracker and the invitees list now show one row per person: the current invitation, or else the latest removed one (`perPerson()`). The tracker's history keeps every sign-off. `RoomSignOffReadersIT` covers both.
- **S6. N+1 queries: fixed, with budget tests.**
  - `eligible` takes the caller's invitation (one query per summary, none per matter).
  - `mine` reads views, sign-offs and committees once each.
  - The committee list chooses rooms in SQL (`RoomStore.ofForum` or `ofForumInvited`: kind REVIEW, the states' statuses, newest first, at most 200) before the paper rule, and counts invitees (`RoomInviteeStore.currentOf`) and signers (`SignOffStore.signers`) in one statement each.
  - `RoomReadsIT` checks that the statement count does not grow from one matter or room to five matters or three rooms, and that the median of five runs is under 150 ms. Statements and median ms on this machine:

    | Read | Statements (1 / 5 matters or 1 / 3 rooms) | Median ms (1 / more) |
    |---|---|---|
    | Summary, secretary | 31 / 31 | 66 / 39 (the first run warms caches) |
    | Summary, invitee | 19 / 19 | 35 / 26 |
    | My rooms | 18 / 18 | 28 / 27 |
    | Committee's rooms, secretary | 18 / 18 | 26 / 29 |
    | Committee's rooms, invitee | 16 / 16 | 24 / 27 |

- **S7. The tray bypassed the 20-matter cap: fixed.** `AgendaPlacing.checked` runs `roomProblem(edit, SUBMISSION)`. `RoomTrayIT`: a 21st matter from the tray gives 422 `items:TOO_MANY`.
- **S8. Lock order on close: fixed.** The close by hand (`locked(…, submissions = true)`) and `closeAtDeadline` lock the placed submissions before the meeting row, as `MeetingLifecycle.cancel` does. Not reproduced by a test: a deadlock needs two transactions to interleave at a precise point, and no reliable test of that exists in this suite. The order now matches the documented one (design E03 §1.8).
- **S9. Who reads others' sign-offs: fixed as the owner decided.** The rule is "sign-offs visible to the secretaries and chair only; each invitee sees their own" (2026-12-22).
  - The tracker, the summary's `counts` and the committee list's `signedOff` are for a secretary in office or the chair (`MeetingAccess.chairs`: the vice-chair when there is no chair), via `ReviewRooms.seated`.
  - An officer through `forums.manage` alone gets 403 `SECRETARIES_AND_CHAIR` on the tracker and no counts. They still manage the room (`mayManage`, invitees, "Remind now", lifecycle).
  - An invitee still gets 404 on the tracker.
  - Changes: design §3.1 (matrix and a paragraph), the threat model's actor 4, `authz/p5-e09-rooms.yaml` (comments; the rule stays `signedIn`, because the 403 comes from the seat), and `RoomSignOffReadersIT`.

## Nits
- **N1. A draft answered its invitee 409: fixed.** A draft's invitee gets 404 on sign-off and summary. An officer still gets `ROOM_NOT_OPEN` (`RoomClosingTimeIT`).
- **N2. Share lock before authorization: fixed.** `SignOffs.signOff` checks the actor first (`reviewer`), then takes the share lock. `RoomStore.share` locks REVIEW rows only.
- **N3. "Remind now" on a meeting: fixed.** Instead of 404 it answers 409 `NOT_REVIEW_ROOM` for its managers (after the 404 and 403 checks), as `book-seams.md` said. The leak suites' officer probe accepts it.
- **N4. Closing "pending" against the tracker: fixed.** Pending counts the invitees the paper rule lets review the matter (seen in full, not recused), with the same test as the tracker (`RoomNoticeReadersIT`).
- **N5. One failing close rolled back the tenant's sweep: fixed.** `closeOverdue` closes each room under a savepoint. A failure rolls back that room alone and is logged, and the next sweep tries again. `RoomRunIT` covers this with a trigger that makes one room's close fail.
- **N6. Extending an overdue room: fixed.** 409 `ROOM_NOT_OPEN` once the closing time has passed (`RoomClosingTimeIT`).
- **N7. Invitee cap check-then-insert: fixed, not tested.** `RoomInvitees.add` checks the action, locks the meeting row, then checks again. A concurrency test would need two parallel adds around 100 invitees; the lock is the same one that `open` and `close` take.
- **N8. Validation pointers and code: fixed.** `userIds/{i}` indexes the request (the first time each id appears), and the code is `UNKNOWN` (`RoomRunIT`).
- **N9. No declarations prompt for a late invitee: fixed.** Adding invitees to an open room runs `DeclarationReminders.remind(…, only = added)`. `RoomRunIT`: the added person gets `MEETING_DECLARATIONS_DUE` once, and the others are not prompted again.
- **N10. Re-invitation edge cases: accepted, not changed.**
  - A removed and re-invited person is not reminded of the deadline again, because the DEADLINE row is unique per room and person. They have already had the opening notice twice and "Remind now" still reaches them.
  - They may get both `MEETING_ROOM_OPENED` and `MEETING_ROOM_PAPERS_CHANGED` when their new copy differs from their old one. That is true: the papers did change since they last had them.
  - Keying the reminder on the invitation id would need a migration for a rare case.
- **N11. `signedOff` counted recused matters: fixed.** It counts sign-offs only on the matters the caller sees in full and is not recused from (`RoomSignOffReadersIT`). It is also seated only (S9).
- **N12. Rolling deploy: recorded, not changed.** An old instance that reads a REVIEW meeting or an INVITEE audience row would fail in `valueOf`. This matters only if a room is created while instances of both releases run, during a rolling deploy of several nodes. E05's CIRCULATION shipped the same way, and shipping the enum constants a release earlier is not possible for a release that has not shipped. Release note for Phase 5: "do not create a review room until every node runs this release" (also in the "As built" section of the design).
- **N13. `Idempotency-Key` not on every POST: recorded.** Design §3 now says which POSTs take it: the sign-off. Open, extend and close rely on `If-Match`, "Remind now" on its hourly rule under the row lock (S4), and invitee add and remove on being repeatable.
- **N14. Sign-off notice recipients: fixed with S2.** A secretary is told only of a matter they see in full and are not recused from, and only if cleared for the room.

## Found while fixing
- **X1. A closed room's tracker dropped the invitees who never signed off.** After the close, the paper rule gives invitees no lines, so `seesItem` was false and they fell out of the tracker as "not pending". `MeetingViewers.ofUsers(…, asOpenRoom = true)` reads them as the open room would, for the tracker and the closing counts. `RoomClosingTimeIT` shows d2 PENDING after the closing time.

## API changes (for the screens)
- The tracker answers 403 `SECRETARIES_AND_CHAIR` to an officer through `forums.manage` alone. The summary's `counts` and the committee list's `signedOff` are absent for them, and `signedOff` leaves out recused and unseen matters.
- Invitee validation: the code is `UNKNOWN` (was `unknown`), and `userIds/{i}` points into the request.
- "Remind now" on a meeting that is not a room: 409 `NOT_REVIEW_ROOM`.
- From the closing time on, a room shows `state` CLOSED even before the close runs. Sign-off and extend answer 409 `ROOM_NOT_OPEN`, and "Remind now" 409 `WRONG_STATE`.
- `closesAt` is cut to the minute.
- The invitees list and the tracker give one row per person.
- A draft's invitee gets 404 on sign-off.

## After merging the screens (phase5/rooms-web at fb2ef88f)
The screens branch added `forumId`, `committee`, `timeZone`, `endedAt` and `reminded` to the room summary and `title` to my rooms, and let an invitee read the summary of a room withdrawn after opening. The merge kept both sides, with these changes:
- The ended-room summary for an invitee also applies from the closing time (S3). `endedAt` is the closing time from then on, even before the close runs.
- `reminded` follows the S9 rule: the secretaries' and the chair's only.
- From the screens review (`review-rooms-web.md` B1, B2, S5), three new fields:
  - `canSeeSignOffs`: the caller may read the tracker.
  - `mySignOff`: the caller is a current invitee who may sign off on a matter now or has signed off. An invited officer gets their own sign-off part; the backend already let them sign off.
  - `changedInRevision` on each matter of the summary and of the tracker: the revision in which that matter's papers last changed (an item ADDED or PAPER_ADDED, _REPLACED or _REMOVED in `meeting_revision_item.changes`), or else its first revision. It takes one statement per read.
- The statement counts of `RoomReadsIT` still do not grow with the matters. After the merge: summary 35 statements for the secretary and 22 for an invitee, my rooms 18, the committee list 18 and 16. Every median was 60 ms or less, in a run alongside a full web lint.
- `RoomSummaryFlagsIT` (new) covers the flags: an invited chair signs off and keeps their part after the close; the secretary, who is not invited, has none; an invitee cannot see sign-offs. A paper added to one matter in revision 2 moves only that matter to `changedInRevision` 2, in the summary and in the tracker.
- `PaperLeakIT` has a `forums.manage`-only probe on the planted room: the summary without `counts` or `reminded` and with `canSeeSignOffs` false, the tracker 403 `SECRETARIES_AND_CHAIR`, the committee list without `signedOff`, and d2's comment canary nowhere in their answers or notices. `RecusalLeakIT` needs no such probe: it probes people recused from a matter, and the S9 rule does not depend on recusal.
- Web:
  - The mail log names the seven `ROOM_*` mails, and the four voting mails that also showed their raw key (`BALLOT_RECORDED_FOR_YOU`, `VOTE_TO_CAST`, `VOTE_REMINDER`, `CIRCULATION_WITHDRAWN`), in English and Arabic.
  - The room header's separator now ends each part but the last, so a wrapped line never starts with "·".

## Second merge of the screens (phase5/rooms-web at e813ed80)
The screens builder had fixed the web side of the screens review against a hand-edited contract. That contract had the three summary fields above, plus `timeZone` on my rooms and on the committee's rooms (web review S14). The merge conflicted only in a test fixture.
- The backend now returns `MyRoomResponse.timeZone` and `ForumRoomResponse.timeZone`, and the contract and client are regenerated from the backend.
- One difference from the hand-edited contract: `TrackerMatterResponse` also has `changedInRevision`.
- Web review N3 (backend): a closed room's own sign-offs are listed in the agenda's order, not in the order they were given.
- Web review N4 (backend), left as is: `endedAt` of a withdrawn room is the meeting row's `updated_at`. The meeting has no withdrawal time of its own. The lifecycle refuses every action on a CANCELLED meeting, so in practice the row does not change after the withdrawal. Recording the time in a column would need a migration for no change in behaviour.
- `RoomSummaryFlagsIT` covers both: the lists' `timeZone`, and a closed room's sign-offs in agenda order after they were given in reverse.

## Tests
| Test | What | Result |
|---|---|---|
| `RoomSignOffReadersIT` (new) | S9, N11, S5 | pass |
| `RoomClosingTimeIT` (new) | S3, N6, N1, X1 | pass |
| `RoomNoticeReadersIT` (new) | S1, S2, N4, N14 | pass |
| `RoomRunIT` (new) | S4, N5, N8, N9 | pass |
| `RoomTrayIT` (new) | S7 | pass |
| `RoomReadsIT` (new) | S6 budgets and statement counts | pass |
| `RoomSummaryFlagsIT` (new) | `canSeeSignOffs`, `mySignOff`, `changedInRevision` | pass |
| `com.memo.room.*` (with `RoomBookIT`, `SignOffIT`, `RoomLifecycleIT`, `RoomNoticesIT`, `RoomKindIT`) | 39 tests | pass |
| `PaperLeakIT`, `RecusalLeakIT`, `Declaration*IT`, `Register*IT`, `AgendaPlacementIT`, `PaperAccess*` | B1 and the access changes | pass |
| `AuthorizationMatrixTest`, `EndpointCoverageTest`, `OpenApiContractTest`, `ArchitectureRulesTest`, `ModularityTest` | | pass |
| detekt, ktlint | backend | pass |
| After the merge: `com.memo.room.*`, `PaperLeakIT`, `RecusalLeakIT`, `OpenApiContractTest`, `AuthorizationMatrixTest`, `EndpointCoverageTest`, `ArchitectureRulesTest`, `ModularityTest`, `MailTemplatesTest` | | pass |
| Web: vitest for `features/rooms`, `forum-types`, `home`, `director` and `notifications`, plus `src/i18n`; `pnpm typecheck`, `pnpm lint`, `pnpm i18n` | 154 + 7 tests | pass |
| After the second merge: `com.memo.room.*` (with `RoomSummaryFlagsIT`), `OpenApiContractTest` | | pass |
| After the second merge, web: vitest for `features/rooms`, `forum-types`, `home`, `director`, `notifications`, `src/i18n`, `lib/live` and `components/ui`; `pnpm typecheck`, `pnpm lint`, `pnpm i18n` | 26 files, 358 tests | pass |
