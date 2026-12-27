# Memos and meetings together: test plan

## 1. Meetings without a committee

| Layer | What | Where |
|---|---|---|
| Access | the organiser, invited, invited without the level, removed, former organiser, `forums.manage`, `forum.read`, auditor, another organisation, on every endpoint naming a meeting | `OpenMeetingAccessIT`, `u-open-meetings.yaml` |
| Behaviour | the whole life, refusals, double submit, lost updates, two hand-overs at once, append-only after sharing | `OpenMeetingsIT` |
| Invitations | the calendar entry and the email to the people invited, the cancellation, the event at a hand-over | `InvitationsWithoutCommitteeIT` |
| Registries | a new endpoint nobody registered fails the build | `PaperLeakIT`, `RecusalLeakIT` |
| Contract | the API file, the audit catalogue, the authorisation matrix | `OpenApiContractTest`, `AuditActionCatalogueTest`, `AuthorizationMatrixTest`, `EndpointCoverageTest` |
| Screens | scheduling, the page before, during and after, handing over, passing on | `schedule.test.tsx`, `open-meeting.test.tsx`, `left-meetings.test.tsx`, `meetings.test.tsx` |
| Browser | the journey with people of its own, on a computer and a phone, with axe | `e2e/smoke/open-meeting.spec.ts` |
| Unchanged | a committee's meetings | the existing tests of `meeting`, `live`, `minutes`, `voting`, `book`, `room`, `actions`, `files` |

## 2. Memos at meetings and committees

| Layer | What | Where |
|---|---|---|
| Behaviour and access | adding, asking, allowing, refusing, below the level, invited later, changed, withdrawn, handed over, another organisation | `MemoOnAgendaIT`, `SendMemoToForumIT` |
| Rule | a memo's condition only ever takes papers away, for random answers, levels and states | `MemoAtMeetingAccessIT` |
| After the review | what outlives its reason: levels, shares, grants, answers, titles, records | `MemoAtMeetingAccessIT` |
| Registries and contract | as in part 1 | the same tests |
| Screens | the dialog, the question, the Meetings card, the item for the organiser and for the invited, scheduling from a memo | `take-to-meeting.test.tsx`, `send-to-committee.test.tsx`, `item-memo.test.tsx`, `schedule.test.tsx` |
| Browser | the journeys, on a computer and a phone, with axe | `e2e/smoke/memo-meeting/` |
| Approvals | a committee planned or asked for, its outcomes, a recall, approvals neither skipped nor given twice | `ForumInRouteIT`, `ForumInRouteTest`, `ForumInRouteProperties`, `ask-committee.spec.ts` |
