# Lane 3: actions (item 32)

Decision: ADR-0087. Boards: `docs/design/web-ui/memo-meeting/actions/`.

## Built: actions from a memo (2026-12-27)
- **Database:** actions V7 (`forum_id` nullable, `organiser_id`, `memo_id`, `actions_open_counter`, checks and guard).
- **API:** `GET` and `POST /memos/{id}/actions`; `origin` (`MEETING`, `MEMO`) on `POST /me/actions/query`; `organiser`, `source.memoId`, `sourceTitle` on the answers; `forumId` and `committee` may be absent.
- **Workflow:** definition `action-item-organiser`, seeded with the committees' one.
- **Web:** `web/src/features/actions/open/` (new action form, the memo page's card, the two answers, where from); the Actions page's "Where from" column and filter; the action page's banner, About and own-action wording. New catalogue part `openActions`; `/memos` also loads `actions` and `actionsOfficer`.
- **Emails:** neutral subjects, no source.

## Built: actions in a meeting without a committee (2026-12-27)
- **API:** `GET /meetings/{id}/given-actions` (organiser and invited; each sees the actions they may open, nothing tells of the others) and `POST /meetings/{id}/items/{itemId}/given-actions` (the organiser, from the start on, Idempotency-Key).
- **Handing over:** `ActionHandOver` listens to `MeetingOrganiserChanged` in the same transaction; timeline entry `ORGANISER_CHANGED`, audit `actions.action.organiser_changed`.
- **Web:** `MeetingItemActions` under what was agreed, during the meeting and after it; "1 action, open" in From this meeting; the action page links the meeting to those who may open it.

## Built: making a meeting formal (2026-12-27)
Decision: ADR-0088. Board: `docs/design/web-ui/memo-meeting/meetings/` 8.
- **Database:** meeting V17, table `meeting_committee_request` (one pending request a meeting).
- **API:** `GET /meetings/{id}/committee-terms`, `GET /meetings/{id}/committee`, `POST /meetings/{id}/committee-requests` (Idempotency-Key), `POST /meetings/{id}/committee-request/withdraw`, `GET /me/committee-requests`, `POST /committee-requests/{id}/accept` and `/decline` (If-Match).
- **Before the invitation went out** the meeting itself becomes the committee's: its number, its level never below the committee's, invited people kept as guests if their level allows it. **After it** a new committee meeting carries the chosen items and their papers; the two meetings link to each other for those who may open them.
- **Memos** (`CarriedMemos`): each goes as a submission for discussion in the organiser's name (`CommitteeMemos.sendFor`), or as the one the committee has waiting. It stays behind when never submitted, withdrawn, not the organiser's to share, or on another agenda there; the dialog says which.
- **The committee's own secretary** asks nobody: it happens at once.
- **Code:** `com.memo.meeting.internal.formal`; six audit actions; three notices with emails in both languages.
- **Web:** `web/src/features/meetings/formal/` (catalogue part `formalMeeting`): the dialog from ⋯, the organiser's banner, the secretary's card on Meetings, the links in About this meeting.

## Tests
- `CommitteeRequestsIT`, `CommitteeMemosIT`, `u-open-meetings.yaml`, `PaperSurfaceRegistry`; `formal-meeting.test.tsx`; `e2e/smoke/make-formal.spec.ts` (declined, asked again and accepted; an action given, the meeting handed over, the action closed, then carried on by a committee).
- `MeetingActionsIT` (given, done, closed; who gives and when; double submit; who sees what; handed over, also to the owner), `u-open-meetings.yaml`, `OpenMeetingAccessIT` probes both endpoints; `open-meeting.test.tsx`.
- `MemoActionsIT` (given, sent back, closed, one's own, date request, the giver has left, who sees it, clearance lost, refusals, double submit, numbers at once, database guard), `m-actions.yaml`, `ActionAccessArchTest`, `RecusalLeakIT` registry.
- `open.test.tsx`; `e2e/smoke/memo-actions.spec.ts` (the whole journey, and one's own action at 1280 and 390 px, with axe).

## Different from the plan or the boards
- The plan lets every submitted memo go along. One the organiser may only read stays behind, or asking a committee would get round the sharing rule of ADR-0086.
- The dialog before the invitation also says which memos come off the agenda; the board has none on it.
- Whoever closed or sent back an action keeps seeing it; otherwise a memo's author who verified for a giver who has left would lose it at that moment.
- The timeline leaves out "Drafted by" for these actions, as there is no draft.

- After the meeting, Add an action shows while "Edit what was agreed" is open; the board draws it only during the meeting.
- An invited person counts only the actions they may open, where board 6 shows the same count to everyone: the owner's rule that nothing of a private action reaches others.

## Found by the journeys
- **Director mode on a phone:** the five places' bar covered a page's own bar (`decision-bar`), so a director could not press the buttons of a meeting, its minutes, an action or a resolution. `styles/index.css` now puts the page's bar on top of the places. The journey holds it: a board member asks a committee from a phone.
- New people in the journeys: links in invitations are read ten times an hour from one address, two reads a person. Reset the stack between runs on one machine. In CI the specs that invite people are on different shards.
- **Committee types** could name the workflow of actions without a committee (`action-item-organiser`) for their actions, where nobody of the committee verifies. It is no longer offered and is refused (`UNKNOWN_DEFINITION`).
