# Lane 2: memos at meetings and committees

Branch `claude/project-thread-h6tj09`, on top of lane 1. ADR-0086, forum V14, meeting V16. 27 December 2026.

## Built
- The names of committees within one's level, for everyone; a submitted memo sent to one for discussion, its approvals untouched.
- A memo on the agenda of a meeting without a committee: from the memo's page, the agenda, or "Schedule a meeting".
- "Shall they see this memo?" for people who cannot read it, a reminder once a day, and the same question for someone invited later.
- A memo that changed or was withdrawn after the invitation went out: shown on the item, told to the people concerned.
- The memo's page: the meetings it is on, and what was agreed where the organiser allows it.

## Different from the boards
| Board | On the page | Why |
|---|---|---|
| 1 "Meetings of a committee you are secretary of are here too" | only for those who may send the memo there | on a committee's agenda a memo is its submission |
| 3, 7 people's units | names only | the memo's page gives no units to people who may not see them |
| 4 paper count in the suggestions | number and status | the search does not know the count |
| 4 suggestions | for meetings without a committee | a committee's come from its waiting papers |
| 4 "Rent comparison" | the file's own title | one name everywhere |
| 5 Keep, Remove | go on in the agenda | the change goes out with "Send the changes" |
| 7 shorter words on a phone | the computer's words | one text for both |
| all | the blue and green buttons of the rest of the product | as in lane 1 |

A changed memo's own revision has no note of the organiser's.

## Found while testing
- A paper whose PDF could not be made holds back the invitation; it now says so in words.
- A memo's item took its section's usual purpose ("For decision"); it now comes for discussion.
- A reload of what was agreed could answer after the next save and put the earlier state back (`use-agreed.ts`, lane 1's file).

## Existing tests changed
- `send-to-committee.test.tsx` and `.spec.ts`: the button opens "Take this memo to a meeting" first, for every reader.
- `RecusalNarrowsProperties`, `PaperSurfaceRegistry`: the memo's condition and the new endpoints.

## For lane 3
- `MemoShares.SHARERS` is gone: use `ParticipantKind.shares`.
- `ItemRow.memoId` without `submissionId` is a memo on a meeting without a committee. Continuing such a meeting in a committee
  goes through `AgendaMemos.taken`, which sends the memo there.
- `meeting_revision.note` may be null for a revision that told nobody.
- The browser journeys need six invitations an hour with lane 1's, of the ten one address may use. On a local stack run
  again within the hour, `pnpm stack:reset` first.

## A committee in the approvals
In its own commits at the end of the branch, so that it can be left out. Migrations memo V29 and forum V15, which were not
reserved. Left out with them: "Add a committee" on a draft, "Ask a committee to decide", and "For a decision" when sending.
