# Web UI redesign (design canvas)

A redesign of the web app: every route of the organisation app (user and administration pages) and of the operator console, desktop and phone side by side, in light and dark. Committees and meetings, added to the app after this design started, appear on the existing screens (sidebar, account menu, Home, the Inbox's Committee actions, the memo page, the workflow builder, notifications, settings, terms, the administration overview); their own pages (committees, meetings, minutes, resolutions, decisions, declarations, actions, committee analytics and committee types) are designed on the Committees canvas page. It is a **design**, not code. The app is built from it with shadcn/ui components (see "Building from this design" below).

- Live canvas: a private claude.ai Design artifact, `https://claude.ai/artifact/VRTQYT81opA8eMovd2rDo6`. It needs to be shared before others can open it.
- Snapshot in this folder: 2026-12-14, canvas version 215 (`1797249155-5431`).

## What is here

```
canvas/project/      The design itself: what the live canvas holds
  canvas.json        Board positions, sizes, titles, the side notes and the canvas pages
  *.dc.html          One board each: 168 boards. 84 screens, each desktop and phone (InboxReading has no phone board), plus Rules.dc.html (the design rules page)
tools/               Python scripts and HTML fragments that produced or changed the boards
NOTES.md             The canvas side notes as text: the API changes the design needs (user, admin and operator), behaviour notes, build note, one section per admin area and the operator console
IMPROVEMENTS.md      UX improvement backlog: ideas to design and build later, with what each needs from the API
```

The `.dc.html` files are the source of truth. Each is an HTML template for the Design artifact type: markup with `{{holes}}`, `<sc-for>`/`<sc-if>`, and a `class Component extends DCLogic { renderVals() … }` script that supplies the data and the interactions. The `data-props` attribute declares the tweaks a board offers, for example `theme`, `errors`, `dialog` or `state`. Boards load `./support.js` and render only inside the Design artifact; opened in a browser on their own they show raw template text.

Start with `Rules.dc.html`. It holds the principles, colour tokens, type, spacing, layout and breakpoints, component rules, wording and accessibility rules every board follows, then the admin and settings patterns (section 9) and the operator console's (section 10). The shadcn/ui component for each pattern is listed in its first section.

## Boards on the canvas

On the **Screens** page, in canvas order (`tools/layout.py`):

| Group | Boards |
|---|---|
| Start | Home (tweak `viewer`), Inbox · Waiting for you (`Main`, `Phone`), Inbox with reading pane (`InboxReading`, desktop only), Inbox · Ongoing (`InboxProgress`, `InboxProgressPhone`), Inbox · Ended (`InboxDone`, `InboxDonePhone`), Inbox · Team, Inbox · Committee actions (`InboxActions`) |
| A memo's life | New memo, Draft, Your memo in review (`Sent`), Memo in review for an approver (`Memo`), Returned, Approved, Closed, Rejected, Withdrawn, Cancelled, Discarded, Imported, Document |
| Memo pieces | Memo page parts (`MemoParts`), Memo dialogs (`MemoDialogs`), Confirm it is you (`StepUp`) |
| Finding things | Search, Saved searches (`Saved`), Notifications, Approvals dashboard (`Dashboard`) |
| Organisation | Organisation (`Org`), Position |
| Account | My security (`Security`), Notification settings (`Prefs`), Sign in (`SignIn`) |
| Platform | Platform status (`Status`), Page states (`States`) |

The **Admin** canvas page holds every administration screen of the app, desktop and phone: the Administration overview (`AdminOverview`, at the top; it is also the grouped Administration menu), Open tasks (`Tasks`), Users, User detail, Roles, Classification (`Classifications`), Memo types, the memo type editor (`MemoTypeEditor`), Memo numbering, Distribution lists, Workflows, the workflow builder (`WorkflowBuilder`), Delegation of authority (`Doa`), Queues, Substitutions, Business calendar, Security, Email, Branding and Language and terms (`OrgSecurity`, `OrgEmail`, `OrgBranding`, `OrgLanguage`), Audit, Import (`Imports`) and one import batch (`ImportBatch`). Pages of one area share a row of section links: People and access, Memos, Workflows, Organisation-wide settings, Records. The **Committees** canvas page holds the committee pages: Committees, a committee's page (`Committee`), a paper with its triage (`Paper`), My committees (`MyCommittees`), My meetings (`MyMeetings`), a meeting's page (`Meeting`), the agenda builder (`Agenda`), the minutes (`Minutes`), the minutes editor (`MinutesEdit`), a resolution (`Resolution`), the decisions register (`Decisions`), the register of declarations of interest (`Declarations`), the action taken report (`ActionReport`), an action (`Action`), committee analytics (`CommitteeAnalytics`), a committee's analytics (`CommitteeAnalyticsDetail`), attendance per member (`CommitteeAttendance`) and one member's attendance (`CommitteeAttendanceMember`), Committee types (`CommitteeTypes`), a committee type's editor (`CommitteeType`, in the administrator's shell) and the full-screen document viewer for papers, minutes and the record (`DocViewer`), desktop and phone. The **Operator** canvas page holds the operator console, desktop and phone: Operator sign-in (`OpSignIn`), two-step setup from the invitation link (`OpEnrol`), Organisations (`OpTenants`), New organisation (`OpNewTenant`), Organisation detail (`OpTenant`) and Platform audit (`OpAudit`). The **Design rules** page holds `Rules`.

Each desktop board `X.dc.html` has a phone board `XPhone.dc.html`, except `Main` (its phone board is `Phone`) and `InboxReading` (wide screens only; a note stands in its phone column).

## Changing the design

**Small changes:** edit the `.dc.html` file and publish it (below). Keep the token names from `tools/tokens.css` (`var(--bg)`, `var(--fg)`, `var(--border)` …) rather than colours, so light and dark both work.

**Check a board** after any edit: tags must balance, `renderVals()` must run, and every `{{hole}}` must resolve. Run this from this folder (needs Python 3 and Node):

```bash
python3 tools/smoke.py Memo.dc.html '{}' '{"props":{"errors":true}}'
```

Each extra argument is a JSON object `{"props": {...}, "state": {...}}` to render with. Reports of `false,true` are the template's own placeholder hints; other names listed as missing are worth a look. A hole inside a closed `<sc-if>` can show as missing harmlessly.

**Add a board:** for admin pages, write a script like `tools/access.py` on top of `tools/kit.py` (its `canvas_add` adds the boards and title notes, and takes the page off the Admin to-do note). Otherwise add its entry to `canvas/project/canvas.json` (`boards`, a title note in `notes`, and `order`), add its row to `ROWS` in `tools/layout.py` (use `'note:<key>'` in the phone slot for a desktop-only board), then run `python3 tools/layout.py`.

## Regenerating

Most scripts in `tools/` were one-time edits applied in sequence while the design was made, for example "add Status to every sidebar" or "swap in the People with access panel". They are kept as a record. **Do not rerun them**: each expected the boards as they were at that moment, and several read copies of earlier boards that are not kept here. Rerunning one would undo later changes.

These can be rerun safely, and reproduce the committed boards exactly:

| Script | Rebuilds | Then run |
|---|---|---|
| `tools/dialogs_gallery.py` | `MemoDialogs`, `MemoDialogsPhone` (the dialog specs and copy are in `SPECS`) | `tools/otp.py`, `tools/card_surface.py`, then `tools/layout.py` |
| `tools/parts.py` | `MemoParts`, `MemoPartsPhone` | `tools/card_surface.py`, then `tools/layout.py` |
| `tools/otp.py` | Turns the code fields in the step-up, memo dialog and sign-in boards into six boxes (shadcn InputOTP); skips boards already done | — |
| `tools/card_surface.py` | Adds the `--card` colour and puts cards, tables, dialogs, menus, sheets and toasts on it; skips what is already done | — |
| `tools/layout.py` | Canvas order and spacing in `canvas.json` | — |
| `tools/users.py` | `Users`, `UsersPhone`, `UserDetail`, `UserDetailPhone` (from the Open tasks and Position shells; copy from `UsersPage.tsx` and `UserDetailPage.tsx`); also points every sidebar's Users link at them | `tools/card_surface.py` |
| `tools/kit.py` | Nothing on its own; the shared pieces `users.py`, `access.py`, `memo_admin.py`, `workflows.py`, `settings.py` and `records.py` import (icons, dialogs, fields, shells, section links, adding boards to `canvas.json`) | — |
| `tools/access.py` | `Roles`, `RolesPhone`, `Classifications`, `ClassificationsPhone` (copy from `RolesPage.tsx`, `ClassificationsPage.tsx`; permission flags from the backend's `Permissions.kt`) | `tools/card_surface.py` |
| `tools/memo_admin.py` | `MemoTypes`, `MemoTypeEditor`, `MemoNumbering`, `DistributionLists` and their phone boards (copy from `features/memo-types/*` and `DistributionListsPage.tsx`); also points every sidebar's Memo types link at them | `tools/card_surface.py` |
| `tools/workflows.py` | `Workflows`, `WorkflowBuilder`, `Doa`, `Queues`, `Substitutions`, `BusinessCalendar` and their phone boards (copy from `features/workflows/*`); also points every sidebar's Workflows link at them. Its pieces are in `tools/wf_parts.py` and `tools/wf_builder.py` | `tools/card_surface.py` |
| `tools/settings.py` | `OrgSecurity`, `OrgEmail`, `OrgBranding`, `OrgLanguage` and their phone boards (copy from `features/admin/*`, `MailSettingsPage.tsx`; ranges from the backend's `SecurityLimit`; contrast checks from `lib/contrast.ts`); also points every sidebar's Administration › Security link at them | `tools/card_surface.py` |
| `tools/records.py` | `AdminOverview`, `Audit`, `Imports`, `ImportBatch` and their phone boards (copy from `AdminHomePage`, `AuditPage`, `app/navigation.ts`, `features/imports/*`); also points every sidebar's Administration › Overview link at them | `tools/card_surface.py` |
| `tools/persona.py` | Who is signed in on the boards: trims the Administration group on user boards to what Farhana Rahman's roles allow (Overview, Audit), puts Arif Rahman in the admin shell's top bar, and sets the Inbox phone titles to 18px. Skips what is already done | — |
| `tools/op_console.py` | `OpSignIn`, `OpEnrol`, `OpTenants`, `OpNewTenant`, `OpTenant`, `OpAudit` and their phone boards, the operator console on the Operator page (copy from `features/platform/*` and `features/auth/StepUpProvider.tsx`; audit actions from the backend; the sign-in frame from `SignIn`). Not named `operator.py`, which would hide Python's own `operator` module | — |
| `tools/rules_admin.py` | Adds section 9 (admin and settings patterns) and four wording rules to `Rules`. Skips it when already there | — |
| `tools/states_access.py` | Adds the No access to this page state to `States` and `StatesPhone`, and to the behaviour note. Skips it when already there | — |
| `tools/rules_operator.py` | Adds section 10 (operator console patterns) to `Rules`, after `rules_admin.py`. Skips it when already there | — |
| `tools/home_dash.py` | Home and the Approvals dashboard with one job each: the age line and the Your unit card on `Home`/`HomePhone` (tweak `viewer`: head or approver), the dashboard's unit-first scope and View list, the dead Dashboard and Saved searches sidebar links on every board, and the implementation note beside Home. Skips what is already done | — |
| `tools/e06_close.py` | The E06 close (redesign E06 T10): the defects E06-D1 to E06-D23 (without D17) fixed on the Search, Saved, Notifications, Prefs, Dashboard, SignIn, Status, Org and Position boards, desktop and phone, to match the app; adds the `empty` tweak to `SavedPhone` and the `alert` and `loading` tweaks to `SignIn`/`SignInPhone` (see NOTES, "Finding things, account and organisation"). Skips what is already done | `tools/smoke.py` |
| `tools/combobox.py` | Turns the long or growing lists (time zones, memo types, workflows, roles, units, versions) on 17 boards into a searchable select (shadcn Combobox): a popover on desktop, a bottom sheet on phones, a `combobox` tweak to show each open. Run after the scripts that build those boards and before `card_surface.py`. Skips boards already converted | `tools/card_surface.py` |
| `tools/rules_select.py` | The select rule and "use the shadcn component, never hand-build on Radix or Base UI" on `Rules` (section 1) and in the build note. Skips what is already there | — |
| `tools/committee_nav.py` | Committees reach the sidebar (Committees, Decisions, Declarations of interest, Committee analytics; Committee types under Administration) and the account menu (My committees, My meetings) on every board, by who may see them. Run after every script that builds boards | — |
| `tools/committee_home.py` | My meetings and My committees on `Home`/`HomePhone`, for people on a committee | — |
| `tools/inbox_actions.py` | The Inbox's My actions tab on every Inbox board, and the `InboxActions` boards | `tools/layout.py` |
| `tools/committee_memo.py` | The committee step on the memo's route (`Memo`), the committee panel and history on `Approved` | `tools/layout.py` |
| `tools/committee_notifications.py` | Committee and meeting notifications and the Meeting invitations filter (`Notifications`), the Meeting invitations category (`Prefs`) | — |
| `tools/cm_kit.py` | Nothing on its own; the shared pieces of the Committees canvas page: the user shell (Farhana Rahman's sidebar, from the Approvals dashboard boards), buttons, row menus, tabs, tables, form controls, dialogs and their script, page assembly and canvas rows | — |
| `tools/mt_data.py` | Nothing on its own; the sample meeting (MCC 12/2026 and its agenda) shared by the meeting boards | — |
| `tools/committees.py` | `Committees`, `Committee` (the Management Credit Committee: Members, Meetings, Submissions, Resolutions, Actions, History, Policy, with every member, committee and triage dialog), `Paper` and `MyCommittees`, desktop and phone, on the Committees canvas page (copy from `features/forums`, `meetings/MeetingsTab`, `resolutions/ResolutionsTab`, `actions/officer/Tracker`). Run after `committee_nav.py` | — |
| `tools/meetings.py` | `MyMeetings` and `Meeting` (MCC 12/2026: the reply, declarations, the agenda as each reader may see it; for officers the quorum banner, Attendance, Decisions, Invitations and replies, Declarations, and every meeting dialog), desktop and phone (copy from `features/meetings`, `meetings/attendance`, `decisions`). Run after `committees.py` | — |
| `tools/agenda.py` | `Agenda`, the agenda builder of MCC 12/2026 for the secretary and the chair, desktop and phone (copy from `meetings/agenda`) | — |
| `tools/outcomes.py` | `Resolution`, `Decisions`, `Declarations`, `ActionReport` and `Action`, desktop and phone (copy from `features/resolutions`, `decision-register`, `meetings/declarations/RegisterPage`, `actions`) | — |
| `tools/analytics.py` | `CommitteeAnalytics`, `CommitteeAnalyticsDetail`, `CommitteeAttendance` and `CommitteeAttendanceMember`, desktop and phone (copy from `features/analytics`; one-series bars in the shell's chart hue) | — |
| `tools/ctypes.py` | `CommitteeTypes` and `CommitteeType` (Management committee: version picker, review, and the Policy, Quorum, Outcomes, Terms, Agenda, Meetings, Minutes, Actions and Changes tabs), desktop and phone, in the administrator's shell (copy from `features/forum-types`, `meetings/agenda/TemplateTab`) | — |
| `tools/viewer.py` | `DocViewer`, the full-screen document viewer of papers, minutes copies, the record and the template preview, desktop and phone | — |
| `tools/voting.py` | Voting (Phase 5 E05 boards B1–B7) and the live meeting (E07, B8) on the Committees page, desktop and phone: `VotingPolicy`, `VotePanel`, `VoteMember`, `LiveMeeting`, `VotesWaiting`, `Circulation`, `VoteDecision`, `StayNoVote`, their titles and the Voting note (see NOTES, "Voting (Phase 5 E05)"). Rewrites only its own boards | `tools/smoke.py` |
| `tools/book_viewer.py` | The secure book viewer (Phase 5 E03 boards B1–B6) on the Committees page, desktop and phone: `BookCard`, `BookViewer`, `BookSearch`, `BookPrint`, `BookStates` (one viewer, four starting tweaks) and `BookPolicy`, their titles and the Board book note (see NOTES, "Book viewer (Phase 5 E03)"). Uses `voting.py`'s pieces; `viewer(…, ext)` takes the parts E04 adds; rewrites only its own boards | `tools/smoke.py` |
| `tools/annotations.py` | Annotations in the book viewer (Phase 5 E04 boards A1–A7) on the Committees page, under the book viewer, desktop and phone: `BookNotes`, `BookNotesPanel`, `BookNoteShare`, `BookNotesPrint`, `BookNotesStates` (one viewer, five starting tweaks), their titles and the Board book notes note (see NOTES, "Annotations (Phase 5 E04)"). Draws E03's viewer through `book_viewer.viewer`'s `ext` hooks; run after `book_viewer.py`; rewrites only its own boards | `tools/smoke.py` |
| `tools/director.py` | Director mode (Phase 5 E08 boards D1–D7) on the Committees page, under the annotation boards, desktop and phone: `Director` (the frame, the four places, My account and the intro card; tweaks `place`, `home`, `viewer`, `choice`, `loadError`), `DirectorBand` (the band over a full-app page), and the pages that opt in at director scale: `DirectorMeeting`, `DirectorBook` (with the book following the meeting), `DirectorCirculation`, `DirectorMinutes`, `DirectorAction`; their titles and the Director mode note (see NOTES, "Director mode (Phase 5 E08)"). Recomposes the agenda, outcomes, voting, book viewer and annotation pieces; run after `annotations.py`; rewrites only its own boards | `tools/smoke.py` |
| `tools/rooms.py` | Review rooms (Phase 5 E09 boards R1–R6) on the Committees page, under the director boards, desktop and phone: `ReviewRooms` (the committee's Review rooms tab), `ReviewRoom` (set-up, the invitee's page with sign-off and step-up, the officers' tracker; tweaks `role`, `state`, `panel`, `signOff`, `others`, `recusedOfficer`), `RoomsToReview` (Home's To review card and the notices), `RoomPolicy` (the committee type's Review rooms tab); their titles and the Review rooms note (see NOTES, "Review rooms (Phase 5 E09)"). Uses `voting.py`'s pieces; run after `director.py`; rewrites only its own boards | `tools/smoke.py` |
| `tools/rules_committees.py` | Section 11 of `Rules` (committees, meetings and minutes patterns). Run after `rules_select.py` | — |
| `tools/minutes.py` | `Minutes` (MCC 11/2026, per person and stage) and `MinutesEdit`, desktop and phone (copy from `features/minutes`) | — |
| `tools/api_notes.py` | Adds the admin and operator items to the API changes note and to `NOTES.md`. Skips them when already there | — |
| `tools/smoke.py` | Nothing; checks a board | — |
| `tools/preview.py` | Nothing; renders a board to a PNG outside the canvas, for checking it by eye (`python3 tools/preview.py Users.dc.html out.png '{"props":{"dialog":"invite"}}'`; needs Node and the Playwright Chromium) | — |

Run them from this folder, for example:

```bash
cd docs/design/web-ui
python3 tools/dialogs_gallery.py && python3 tools/otp.py && python3 tools/card_surface.py && python3 tools/layout.py
```

To rebuild everything that can be rebuilt, in the order the scripts depend on each other (each skips what is already done, so the boards come out the same):

```bash
cd docs/design/web-ui
for s in persona users access memo_admin workflows settings records rules_admin op_console states_access rules_operator api_notes home_dash committee_nav committee_home inbox_actions committee_memo committee_notifications committees meetings agenda minutes outcomes analytics ctypes viewer voting book_viewer annotations director combobox rules_select rules_committees parts card_surface layout; do python3 tools/$s.py || break; done
```

The one-time scripts, roughly in the order they ran: `theme.py` (tokens and dark mode), `tabs.py`, `bell.py`, `phoneshell.py`, `tasks.py`, `dialogs.py`, `savedialog.py`, `auth.py`, `orgnav.py`, `orgfix.py`, `orgphone.py`, `position.py`, `ended.py`, `sent.py`, `closed.py`, `inbox_tabs.py`, `states.py`, `access_swap.py`, `review_fix.py`, `ux_next_unread.py` (next task, “Since you last looked”, unread markers), `reading_pane.py` (builds `InboxReading` from the Inbox board), `pane_toggle.py` (the reading-pane switch), `dark_options.py` and `dark_preview.py` (the temporary dark-palette comparison, since removed), `apply_dark.py` (made palette A, Crisp neutral, the dark theme everywhere), and a one-time no-wrap fix to the Open tasks table headers and Approver column (done inline, not kept as a script). The `*-body.html`, `*-fields.html` and `*-logic.js` files are fragments they assembled.

## Publishing to the canvas

The canvas is a claude.ai Artifact of the Design type. Publishing is done from a Claude session with the Artifact tool, not from this repository:

1. Copy this folder's `canvas/` somewhere the session can read.
2. Publish to the canvas URL with `root` set to that `canvas` folder, `file_path` set to `canvas/project/canvas.json`, and `files` mapping each changed `project/X.dc.html` to itself.
3. Only send the `project/` files. The Design type's own files (`index.html`, `SKILL.md`, `artifact-type/…`) are fixed.

If someone changed a board on the canvas since this snapshot, read it from the canvas first and merge, rather than overwriting it with the copy here.

## Building from this design

- The guide is the **Design rules** page on the canvas (`Rules`): principles, colour tokens, type, spacing, layout and breakpoints, components (with the shadcn component for each pattern), words, dates and numbers, accessibility (WCAG 2.2 AA), admin patterns (section 9), the operator console (section 10), and committees, meetings and minutes (section 11). The Build note beside the Screens page sums up the component rules below.
- Use shadcn/ui components in `web/src/components/ui` for every control. Add missing ones with `npx shadcn@latest add <name>`, and never hand-build a control on Radix or Base UI primitives when shadcn has it. The boards are hand-written HTML only because the canvas cannot run React; do not copy their inline styles.
- Choosing from a list: shadcn Select for a fixed list of up to about 10 options; shadcn Combobox (Popover + Command, type to filter; a Drawer on phones) for longer lists or lists that grow with the organisation's data; the people, position and unit picker is a Combobox that searches the directory as you type.
- Validation is done by the form (TanStack Form), never by the browser: `noValidate` on forms, our own messages under the field, focus moves to the first error, and the submit button stays enabled. Refusals from the server show inside the dialog or form, above its buttons.
- Wording on the boards comes from the app's message catalogues where they exist. Copy the boards introduced is marked on the boards themselves (for example "New, not in the app yet") and in `NOTES.md`, which also lists, page by page, what each board follows and where it differs from the app on purpose.
- Each board's tweaks (`viewer`, `state`, `dialog`, `error` and so on) show its roles, states, dialogs and errors; the canvas notes beside each group of boards say which tweaks exist.
- `NOTES.md` lists the API changes the design needs (items 1–13 for this version; the committee pages need nothing new) and two for a later version (14–15, for improvements already designed), and the behaviour the boards assume.
- `IMPROVEMENTS.md` is the backlog of ideas (1–60) with their status; those not designed are for later versions.
