# Meetings group: handoff

Items 24, 6 and 30, built as `../plan.md` says, on top of the shared look and the joined Memos and Administration work. No
pull request: the lead opens one for step 2.

## What was built, and where
| Item | Web | Backend |
|---|---|---|
| 24 | `meetings/MyMeetingsPage.tsx`, `StatusBadge.tsx`, `time.ts` | none |
| 6 | `voting/VotesTable.tsx`, `home/VotesToCast.tsx`, `minutes/MinutesToRead.tsx` | none |
| 30 | `meetings/agenda/`: `AddItemBox`, `ItemPanel`, `Steps`, `Tray`, `AgendaList`, `useBuilder`; the committee type's Agenda tab (`TemplateTab`) | section purpose, `POST /meetings/{id}/agenda/chair-request`, notice `MEETING_AGREEMENT_ASKED`, migration meeting V14 |

## Differs from the drawings
- A waiting paper in the box shows its reference, not its page count: the API has no count for it.
- **Undo** covers adding, changing, moving, time and purpose. Removing an item or a paper asks first instead, and "Who can see this" has
  Save instead.
- "Add a section" also asks the usual purpose; "Add a break" asks after which item and how long.
- The chair may agree before being asked: the button is outlined then, and the step says "You have not been asked yet".
- Under 1280 px the waiting papers come after the agenda. On phones Undo and Preview are in the ⋯ menu of the bottom bar.
- Once the meeting has started, items and papers can only be added, without Undo.
- Review rooms keep the side sheet they had (`ItemSheet.tsx`).
- The sidebar marks Meetings on `/me/meetings` only, as before, not on a meeting's own pages as drawn.

## Worth knowing
- **Words:** "Ready for an agenda" is "the papers waiting for a meeting" and "consent section" is "approved together" on the agenda pages. "Decide
  the consent items together" on the Decisions tab is unchanged.
- **E2E helpers** (`e2e/meetings.ts`): `agendaRow`, `openAgendaItem`, `publishAgenda`, `leaveMemoDocumentOut`. The rows have no ⋯ menu
  any more. In unit tests `media.beside = true` gives a window with room for the open item.
- `POST /api/v1/search/memos` (Memos) was missing from the tests' `PaperSurfaceRegistry`; it is there now.

## Tests
- Backend: `AgendaAskChairIT`, `AgendaBuilderIT`, `AgendaPublishIT`, `ForumTypesIT`, `RecusalLeakIT`, `AuthorizationMatrixTest`,
  `OpenApiContractTest`, the mail, notification and architecture tests: passed.
- Web: 962 unit tests around the changes, passed; type check, lint and the Arabic catalogue clean.
- Browser, on the joined code: 9 new journeys in `e2e/smoke/meeting-updates/`, and 233 of the committee, meeting, voting, book, room,
  committee type, home and sweep journeys: 160 passed, 65 skipped themselves, 8 failed. Six were two faults of this group, fixed and
  run again (the agenda row's focus outline; a vote's link without a name while its meeting loads). The other two are the
  patterns gallery's page headings, from the Administration work, with the lead.
- Reference pictures: home, director, patterns and voting unchanged (30). First page's scripts: within budget.
