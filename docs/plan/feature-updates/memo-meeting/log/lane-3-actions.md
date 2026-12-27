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

## Tests
- `MeetingActionsIT` (given, done, closed; who gives and when; double submit; who sees what; handed over, also to the owner), `u-open-meetings.yaml`, `OpenMeetingAccessIT` probes both endpoints; `open-meeting.test.tsx`.
- `MemoActionsIT` (given, sent back, closed, one's own, date request, the giver has left, who sees it, clearance lost, refusals, double submit, numbers at once, database guard), `m-actions.yaml`, `ActionAccessArchTest`, `RecusalLeakIT` registry.
- `open.test.tsx`; `e2e/smoke/memo-actions.spec.ts` (the whole journey, and one's own action at 1280 and 390 px, with axe).

## Different from the plan or the boards
- Whoever closed or sent back an action keeps seeing it; otherwise a memo's author who verified for a giver who has left would lose it at that moment.
- The timeline leaves out "Drafted by" for these actions, as there is no draft.

- After the meeting, Add an action shows while "Edit what was agreed" is open; the board draws it only during the meeting.
- An invited person counts only the actions they may open, where board 6 shows the same count to everyone: the owner's rule that nothing of a private action reaches others.

## Left for this lane
- Making a meeting formal.
- When stacking on lane 2: `MemoParties` should use `ParticipantKind.shares` in place of `MemoShares.SHARERS`, which that lane removes; then regenerate the contract.
