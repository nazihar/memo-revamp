# Every board → its route → the epic that built it (exit criterion 1)

Written at E10 T4 (2026-12-06) from `docs/design/web-ui/canvas/project/*.dc.html` (166 boards: 83 screens, desktop and phone, less the reading pane's phone board, and `Rules`), the route files under `web/src/routes/`, and the epic logs. Exit criterion 1 (`../../overview.md §8`) asks that every board has its page; how each page matches its board at every width, theme and language is checked by each epic's close and by T2's sweep.

- **Board → route.** Each desktop board `X.dc.html` and its phone board `XPhone.dc.html` (for `Main`, `Phone.dc.html`) are one row. A route with `$` is a page per object. Where a board is a part of a page (a dialog, a state, a tweak), the row says which page.
- **Epic.** The task, then its PR. Most pages were also touched by E02's sweep (#276–#285) and the E03 frame (#284–#291); those are not repeated.
- **Not yet on `master` at T4:** E06's close (T10), E08's close (T5) and E09's close (T13, #370) redraw some boards and re-render baselines. They change no route; to re-check at T5.

## Start

| Boards | Route | Built in |
|---|---|---|
| `Home`, `HomePhone` | `/` | E04 T10 (#300), T11 (#325) |
| `Main`, `Phone` (Inbox · My tasks) | `/inbox` (`?tab=tasks`, the default) | E04 T5 (#295), T6 (#318), T12 unread (#322) |
| `InboxReading` (desktop only; no phone board by design) | `/inbox?tab=tasks&task=…`, with Reading pane on at 1400 px or wider | E04 T13 (#328) |
| `InboxWatching`, `InboxWatchingPhone` | `/inbox?tab=watching` | E04 T7 (#306) |
| `InboxTeam`, `InboxTeamPhone` | `/inbox?tab=team` | E04 T8 (#307) |
| `InboxActions`, `InboxActionsPhone` | `/inbox?tab=actions` | E04 T9 (#301) |

The Inbox's Drafts, Sent and Closed tabs (`?tab=drafts|sent|closed`) have no board of their own; they use the My tasks list (E04 T5).

## A memo's life

| Boards | Route | Built in |
|---|---|---|
| `NewMemo`, `NewMemoPhone` | `/memos/new` | E05 T10 (#316) |
| `Draft`, `DraftPhone` | `/memos/$memoId`, a draft | E05 T18 (#321) |
| `Sent`, `SentPhone` | `/memos/$memoId`, in review, seen by its initiator | E05 T7 (#294), T11 (#326), T12 (#324) |
| `Memo`, `MemoPhone` | `/memos/$memoId`, in review, seen by its approver | E05 T7 (#294), T8 (#293), T11 (#326), T13 next task (#323), T14 since you last looked (#317) |
| `Returned`, `ReturnedPhone` | `/memos/$memoId`, returned | E05 T12 (#324) |
| `Approved`, `ApprovedPhone` | `/memos/$memoId`, approved (with its committee panel) | E05 T12 (#324), T11 (#326) |
| `Closed`, `ClosedPhone` | `/memos/$memoId`, closed | E05 T12 (#324) |
| `Rejected`, `RejectedPhone` | `/memos/$memoId`, rejected | E05 T12 (#324) |
| `Withdrawn`, `WithdrawnPhone` | `/memos/$memoId`, withdrawn | E05 T12 (#324) |
| `Cancelled`, `CancelledPhone` | `/memos/$memoId`, cancelled | E05 T12 (#324) |
| `Discarded`, `DiscardedPhone` | `/memos/$memoId`, a discarded draft | E05 T12 (#324) |
| `Imported`, `ImportedPhone` | `/memos/$memoId`, an imported memo | E05 T19 (#316) |
| `Document`, `DocumentPhone` | `/memos/$memoId/document` | E05 T9 (#299) |

## Memo pieces

| Boards | Route | Built in |
|---|---|---|
| `MemoParts`, `MemoPartsPhone` | Parts of `/memos/$memoId`: people with access, co-authors, interests, the note sheet, attachments, links, history, previews | E05 T15 (#305), T16 (#302), T17 (#324) |
| `MemoDialogs`, `MemoDialogsPhone` | The decision dialogs on `/memos/$memoId` (and in the reading pane) | E05 T8 (#293), T13 (#323) |
| `StepUp`, `StepUpPhone` | "Confirm it is you", on any page whose action needs a fresh code | E05 T9 (#299) |

## Finding things, organisation, account, platform

| Boards | Route | Built in |
|---|---|---|
| `Search`, `SearchPhone` | `/search` | E06 T3 (#366) |
| `Saved`, `SavedPhone` | `/search/saved` | E06 T3 (#366) |
| `Notifications`, `NotificationsPhone` | `/notifications`; on desktop also the bell's panel on every page | E06 T4 (#361); the panel E03 T4 (#286) |
| `Dashboard`, `DashboardPhone` | `/dashboards/approvals` | E06 T5 (#355) |
| `Org`, `OrgPhone` | `/org` | E06 T8 (#360) |
| `Position`, `PositionPhone` | `/org/positions/$positionId` | E06 T8 (#360) |
| `Security`, `SecurityPhone` | `/me/security` | E06 T7 (#367) |
| `Prefs`, `PrefsPhone` | `/me/notifications` (Notification settings) | E06 T4 (#361) |
| `SignIn`, `SignInPhone` | Its `screen` tweak's eleven screens, across `/login`, `/login/enrol-mfa`, `/reset-password` and `/invitation` | E06 T6 (#362) |
| `Status`, `StatusPhone` | `/status` | E06 T9 (#357) |
| `States`, `StatesPhone` | The page states on every route: page not found, no access, loading, a section's error with its reference, the offline bar, "You were signed out" | E03 T5 (#288), T6 and T7 (#290) |

## Administration

| Boards | Route | Built in |
|---|---|---|
| `AdminOverview`, `AdminOverviewPhone` | `/admin` | E07 T3 (#334) |
| `Tasks`, `TasksPhone` (Open tasks) | `/admin/workflow/tasks` | E07 T3 (#334) |
| `Users`, `UsersPhone` | `/admin/users` | E07 T4 (#335) |
| `UserDetail`, `UserDetailPhone` | `/admin/users/$userId` | E07 T4 (#335) |
| `Roles`, `RolesPhone` | `/admin/roles` | E07 T4 (#335) |
| `Classifications`, `ClassificationsPhone` | `/admin/classifications` | E07 T4 (#335) |
| `MemoTypes`, `MemoTypesPhone` | `/admin/memo-types` | E07 T5 (#331) |
| `MemoTypeEditor`, `MemoTypeEditorPhone` | `/admin/memo-types/$typeId` | E07 T5 (#331) |
| `MemoNumbering`, `MemoNumberingPhone` | `/admin/memo-numbering` | E07 T6 (#337) |
| `DistributionLists`, `DistributionListsPhone` | `/admin/distribution-lists` | E07 T6 (#337) |
| `Workflows`, `WorkflowsPhone` | `/admin/workflows` | E07 T7 (#329) |
| `WorkflowBuilder`, `WorkflowBuilderPhone` | `/admin/workflows/$key` | E07 T7 (#329) |
| `Doa`, `DoaPhone` | `/admin/workflow/doa` | E07 T8 (#334) |
| `Queues`, `QueuesPhone` | `/admin/workflow/queues` | E07 T9 (#337) |
| `Substitutions`, `SubstitutionsPhone` | `/admin/workflow/substitutions` | E07 T9 (#337) |
| `BusinessCalendar`, `BusinessCalendarPhone` | `/admin/workflow/calendar` | E07 T9 (#337) |
| `OrgSecurity`, `OrgSecurityPhone` | `/admin/security` | E07 T10 (#333) |
| `OrgEmail`, `OrgEmailPhone` | `/admin/email` | E07 T10 (#333) |
| `OrgBranding`, `OrgBrandingPhone` | `/admin/branding` | E07 T10 (#333) |
| `OrgLanguage`, `OrgLanguagePhone` | `/admin/language` | E07 T10 (#333) |
| `Audit`, `AuditPhone` | `/admin/audit` | E07 T11 (#340) |
| `Imports`, `ImportsPhone` | `/admin/imports` | E07 T11 (#340) |
| `ImportBatch`, `ImportBatchPhone` | `/admin/imports/$batchId` | E07 T11 (#340) |

## Committees

| Boards | Route | Built in |
|---|---|---|
| `Committees`, `CommitteesPhone` | `/committees` | E09 T4 (#354) |
| `Committee`, `CommitteePhone` | `/committees/$forumId` | E09 T4 (#354) |
| `Paper`, `PaperPhone` | `/committees/$forumId/submissions/$submissionId` | E09 T4 (#354) |
| `MyCommittees`, `MyCommitteesPhone` | `/me/committees` | E09 T4 (#354) |
| `MyMeetings`, `MyMeetingsPhone` | `/me/meetings` | E09 T5 (#347) |
| `Meeting`, `MeetingPhone` | `/meetings/$meetingId` | E09 T5 (#347), T6 attendance and invitations (#352), T7 decisions, declarations and actions (#348) |
| `Agenda`, `AgendaPhone` | `/meetings/$meetingId/agenda` | E09 T8 (#342) |
| `Minutes`, `MinutesPhone` | `/meetings/$meetingId/minutes` | E09 T9 (#345) |
| `MinutesEdit`, `MinutesEditPhone` | `/meetings/$meetingId/minutes/edit` | E09 T9 (#345) |
| `Resolution`, `ResolutionPhone` | `/resolutions/$resolutionId` | E09 T11 (#349) |
| `Decisions`, `DecisionsPhone` | `/decisions` | E09 T11 (#349) |
| `Declarations`, `DeclarationsPhone` | `/declarations` | E09 T11 (#349) |
| `ActionReport`, `ActionReportPhone` | `/meetings/$meetingId/action-report` | E09 T10 (#341) |
| `Action`, `ActionPhone` | `/actions/$actionId` | E09 T10 (#341) |
| `CommitteeAnalytics`, `CommitteeAnalyticsPhone` | `/analytics/committees` (`/analytics` goes there) | E09 T11 (#349) |
| `CommitteeAnalyticsDetail`, `CommitteeAnalyticsDetailPhone` | `/analytics/committees/$forumId` | E09 T11 (#349) |
| `CommitteeAttendance`, `CommitteeAttendancePhone` | `/analytics/committees/$forumId/attendance` | E09 T11 (#349) |
| `CommitteeAttendanceMember`, `CommitteeAttendanceMemberPhone` | `/analytics/committees/$forumId/attendance/$userId` | E09 T11 (#349) |
| `CommitteeTypes`, `CommitteeTypesPhone` | `/admin/committee-types` | E09 T12 (#346) |
| `CommitteeType`, `CommitteeTypePhone` | `/admin/committee-types/$typeId` | E09 T12 (#346) |
| `DocViewer`, `DocViewerPhone` | No address of its own: the full-window viewer over the meeting page (papers), the minutes (a reader's copy, the record) and the committee type (the template preview) | E09 T3 (#343) |

## Operator console

| Boards | Route (on the console's host) | Built in |
|---|---|---|
| `OpSignIn`, `OpSignInPhone` | `/platform/login` | E08 T1 (#369) |
| `OpEnrol`, `OpEnrolPhone` | `/platform/enrol` | E08 T1 (#369) |
| `OpTenants`, `OpTenantsPhone` | `/platform` (Organisations) | E08 T3 (#363) |
| `OpNewTenant`, `OpNewTenantPhone` | `/platform/tenants/new` | E08 T3 (#363) |
| `OpTenant`, `OpTenantPhone` | `/platform/tenants/$tenantId` | E08 T3 (#363) |
| `OpAudit`, `OpAuditPhone` | `/platform/audit` | E08 T4 (#364) |

## The design rules

| Board | Route | Built in |
|---|---|---|
| `Rules` | None: the rules every page follows | E01 tokens, type and density (#271, #273, #275); E02 the kit (#276–#285); E03 the frame and page states (#284–#291); each screen epic for its section (§9 admin, §10 operator, §11 committees) |

## Exceptions, and routes without a board
- **D10, the personas** (`../../overview.md §4`): the boards show made-up people (Farhana Rahman, Arif Rahman, Tanvir Ahmed and others); the app shows whoever is signed in and builds the sidebar from that person's roles. `Sent`, `Closed` and `Draft` now show their initiator (fixed at T4, `tools/e10_persona.py`). Nothing to build.
- **Parts, not pages:** `MemoParts`, `MemoDialogs`, `StepUp`, `States` and `DocViewer` are parts of other pages, as their rows say.
- **The reading pane** has no phone board: narrower screens and phones always go from the list to the page (NOTES, behaviour notes).
- **Routes with no board:** `/patterns`, the component gallery, which is for tests and is not served on dev; `/analytics`, which goes to `/analytics/committees`; the Inbox's Drafts, Sent and Closed tabs (above).
- **No board without a page** was found.
