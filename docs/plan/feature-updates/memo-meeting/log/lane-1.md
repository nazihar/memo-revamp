# Lane 1: meetings without a committee

Branch `claude/project-thread-1u7f3b`, from master 5709b864. ADR-0085, meeting V15. 27 December 2026.

## Built
- One meeting record with a committee or an organiser; access, agenda, papers, replies, reminders, calendar, live updates
  and audit for a meeting without a committee.
- What was agreed: written by the organiser, shared once, then append-only with the earlier wording kept.
- Handing over, by the organiser or by an administrator once the organiser's account is closed
  or they lost the clearance for it.
- Screens: Schedule a meeting (one page for both), Meetings, the agenda builder, the meeting's page before, during and after,
  hand over, "Meetings without an organiser" on a person's page. English and Arabic.

## Left out on purpose
"Add a memo" (boards 2, 3) is lane 2's. Actions on the page (boards 5, 6, 10) and "Make it a committee meeting" (board 8)
are lane 3's.

## Different from the boards
| Board | On the page | Why |
|---|---|---|
| 5 "Started at …" | the planned time | the start is in the audit, not in the page's data |
| 6 "{name} shared it" | names the current organiser | after a hand-over it is the person to ask |
| 4 Attend | answers at once | one press fewer; "Change my answer" takes it back |
| 5 Add item | published at once, marked "Tabled at the meeting" | the same rule as for a committee |
| 1 name of a committee's meeting | "Committee — number" as today | one name everywhere |
| 6 (no Print) | Print stays after the meeting | the only paper copy of what was agreed |
| all | the blue of the owner's 2026-12-19 feedback on submit buttons | the boards drew them black |

**The menu:** everyone sees Meetings now, because anyone may schedule one. This changes a part of the feature list's item 31,
where Meetings showed only to people with a committee seat or a meeting.

## Existing tests changed
- `navigation.test.ts`, `AppSidebar.test.tsx`, `shell/menu.spec.ts`: Meetings is in everyone's menu.
- `agenda.test.tsx`, `declarations.test.tsx`, `meeting-page.test.tsx`: a meeting's pages also load the words of a meeting
  without a committee.
- `kit-guards.test.ts`: "Previous" between the items being discussed is not a list's paging.
- `e2e/focus.ts`: a field that holds chips shows its focus outline round its whole box; the check reads it there.
- `BookFixture`, `ForumTypeVotingPolicyIT`: a type that is optional now; same checks.
- `PaperSurfaceRegistry`, `PaperLeakIT`, `RecusalLeakIT`: the registries know the endpoints without a committee.
- `meetings.test.tsx`: Schedule a meeting is one page now (guests are chips, "When and where"), Meetings has "Committee or
  organiser" instead of "How", and everyone gets the button.
- Fixtures of a committee's rules have `chairAgreesAgenda` in seven web tests.
- `cycle.ts`, `meeting-agenda.spec.ts`: the page's one title.

## Independent review of the access rules (27 December 2026)
A reviewer that had not written the code found no way in for an administrator, a reader of all committees, an auditor or
another organisation. It found faults at the edges, all fixed and tested in `OpenMeetingEdgesIT`:
- A discarded draft became readable to the people on its list.
- An invitation sent again went to people removed or no longer cleared; a later cancellation too.
- The file that takes the event off a removed person's calendar carried the present title and place.
- Many meetings without a committee could take every place in the hourly sweep, so a committee's reminders waited.
- Handing over at the same moment as removing, inviting, editing the agenda or uploading.
- The limit of 100 people held only when the meeting was made.

**This also changes committees' meetings, for the better:** the second and third apply to them too, and an upload that is
still arriving when its uploader loses the right is refused.

**Installing:** this version is installed on every node before anyone uses it. An older node cannot read a meeting without a
committee (My meetings and the hourly sweep would fail there).

**The owner's decision (27 December 2026):** an administrator also passes on a meeting whose organiser lost the clearance for
it, seeing the date and the people only. Once the clearance is back, before anyone passed it on, it is the organiser's again.
A second independent review of this change found no way to the title, the place or the reason. Fixed: an administrator who lost
the clearance for their own meeting can pass it on too, and a refusal stays on the screen. Known: an administrator can work out
that such a meeting is above the organiser's level; a meeting on a level that was deleted stays closed to everyone (older gap).

## For lanes 2 and 3
- **Access:** `OpenMeetings` (port) for who may see a meeting without a committee and for `agreedOn`. `Meetings` and
  `MeetingViewers` never return one; other modules answer 409 `NO_COMMITTEE` after the visibility check, 404 to outsiders.
- **`meeting_item`:** an ITEM row may hold `memo_id` only with `memo_added_by`; the confirmation columns are there. `ItemRow`
  does not carry them yet.
- **Events:** `MeetingOrganiserChanged(tenantId, meetingId, from, to)`, `MeetingChange.ORGANISER`, `MeetingChange.AGREED`.
- **Audit:** texts of such a meeting only as hashes, through `AgendaWrites.record`.
- **A new endpoint** without a committee goes in `PaperSurfaceRegistry.open` and `u-open-meetings.yaml`; one that names a
  meeting is then probed by `OpenMeetingAccessIT`.
- **People:** change them under `MeetingGuard.lockManaged`; `AgendaPeople.audienceOf` leaves out someone taken off the meeting.
- **Files:** `FilePurpose.concealed` makes a refused file 404.
- **Web:** `committee.ts` (`hasCommittee`) decides between the pages. Lane 2 adds "Add a memo" in `schedule/FirstItems.tsx`
  and `agenda/AddItemBox.tsx`; lane 3 adds actions in `open/Running.tsx` and "Make it a committee meeting" in
  `open/OpenSteps.tsx`.
