# Lane 3: actions (item 32)

Decision: ADR-0087. Boards: `docs/design/web-ui/memo-meeting/actions/`.

## Built: actions from a memo (2026-12-27)
- **Database:** actions V7 (`forum_id` nullable, `organiser_id`, `memo_id`, `actions_open_counter`, checks and guard).
- **API:** `GET` and `POST /memos/{id}/actions`; `origin` (`MEETING`, `MEMO`) on `POST /me/actions/query`; `organiser`, `source.memoId`, `sourceTitle` on the answers; `forumId` and `committee` may be absent.
- **Workflow:** definition `action-item-organiser`, seeded with the committees' one.
- **Web:** `web/src/features/actions/open/` (new action form, the memo page's card, the two answers, where from); the Actions page's "Where from" column and filter; the action page's banner, About and own-action wording. New catalogue part `openActions`; `/memos` also loads `actions` and `actionsOfficer`.
- **Emails:** neutral subjects, no source.

## Tests
- `MemoActionsIT` (given, sent back, closed, one's own, date request, the giver has left, who sees it, clearance lost, refusals, double submit, numbers at once, database guard), `m-actions.yaml`, `ActionAccessArchTest`, `RecusalLeakIT` registry.
- `open.test.tsx`; `e2e/smoke/memo-actions.spec.ts` (the whole journey, and one's own action at 1280 and 390 px, with axe).

## Different from the plan or the boards
- Whoever closed or sent back an action keeps seeing it; otherwise a memo's author who verified for a giver who has left would lose it at that moment.
- The timeline leaves out "Drafted by" for these actions, as there is no draft.

## Left for this lane
- Giving an action at a meeting without a committee, and handing a meeting's actions over (both need lane 1's `OpenMeetings` and its organiser event). `GiveActionDialog` takes any source: pass `from` and `give`.
- Making a meeting formal.
- When stacking on lane 2: `MemoParties` should use `ParticipantKind.shares` in place of `MemoShares.SHARERS`, which that lane removes; then regenerate the contract.
