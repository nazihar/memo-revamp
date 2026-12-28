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

## Independent review (2026-12-27)
A reviewer that had not written the code read the access rules: 2 serious findings, 4 medium, 9 small. The normal reading of actions was sound.

Fixed, each with a test unless it says otherwise:
- **An administrator of tasks could give a private action to themselves**, and saw its reference and owner. Such tasks are now in no list of others, cannot be reassigned, released or cancelled by an administrator, and no substitute gets them. (serious)
- **A memo lost the organiser's limits on the way to a committee**: a paper taken off came back, a paper for named people opened, raised levels fell. All stay now. (serious)
- The dialog says that the committee's secretary, chair and those who manage committees read items for named people.
- A memo that stays behind is no longer named in the committee's audit.
- An action above the new organiser's level stays with the former one at a hand-over; the next hand-over takes actions whose organiser left or lost the level.
- A hand-over withdraws a pending question, and only what was there when it was asked goes along.
- A sub-item goes with its item or not at all; giving an action takes the meeting's lock (no test: a race); a repeated request answers nothing to a former organiser; the database keeps an answer that was given.

Left as they are:
- The new meeting starts with the first one's join link, as an online meeting needs one and the board keeps the place. The secretary can change it.
- An action from a memo whose giver has left keeps them as organiser; the memo's author verifies it. Nobody can answer a new date then.
- A person who closed an action keeps reading it, by design.
- A secretary who loses the level of a memo on the agenda before answering gets a refusal, not a smaller meeting.
- A follow-up memo shows the action's reference to its readers, as with a committee's actions.

## Existing tests changed
- `ActionAccessArchTest`, `ActionPlanting`, `ActionDefinitionRulesTest`, `ActionDefinitionSeedIT`, `ForumTypeActionsPolicyIT`: a second definition, and rows with an organiser.
- `PaperSurfaceRegistry`, `u-open-meetings.yaml`: the new endpoints. `test/msw.ts` and the page tests: the new requests and parts of the words.

## After the merge (2026-12-27)
The load run on master passed. The nightly and master's own checks found nothing wrong in the product, and these in the tests:
- **75 reference pictures** were from before Meetings came into everyone's menu (lane 1) and the memo page's ⋯ (lane 2). Drawn again and compared: only the menu, and on a phone the memo's bell and ⋯ now have a row of their own. After a change of the menu, draw them before the merge.
- **Invitations:** the nightly's three long shards hold more new people than one address may invite an hour. Each new person in a journey now has an address of their own (`web/e2e/people.ts`), so the note above about four people a stack no longer applies.
- **`committee-work.spec.ts`** (failed since 26 December, in Firefox or WebKit): it opened a page again while it loaded, and changed the language back at 400 % zoom.
- **`secretary.test.tsx`** failed in the ten minutes after midnight in Dhaka; **`MemoMarksIT`** when a slow machine let the rate limit refill.
