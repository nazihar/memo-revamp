# Canvas notes

The three notes beside the screens on the canvas, kept here so they can be read and reviewed without opening it.

## API changes this design needs

Inbox (GET /api/v1/inbox/tasks)
1. Counts — total open tasks for the My tasks tab, the sidebar Inbox badge and the "x of N selected" footer. Built in redesign E04 T2 (#297) and T3 (#311): `InboxPage.total` on My tasks' first page (`POST /api/v1/inbox/tasks/query`), and `GET /api/v1/inbox/summary` (open tasks, overdue, due this week, memos in review, returned) for the badge, Home and the tab's count.
2. Action per task — DECIDE does not say whether the step is Approve or Recommend. Built in redesign E04 T2 (#297): `InboxItem.action` (APPROVE, RECOMMEND, GIVE_OPINION, ANSWER), from the step's kind.
3. Memo type — add the memo type's name to InboxMemo. Built in redesign E04 T2 (#297): `InboxMemo.type` (null on a restricted row).
4. Sender — who sent the task (previous holder or author). Built in redesign E04 T2 (#297): `InboxItem.from`, the last person to act on the memo before the task (null on a restricted row or an engine-made task).
5. Filters — text (subject or reference), memo type, due (overdue / due soon / none), working with sort and the cursor. Built in redesign E04 T2 (#297): `POST /api/v1/inbox/tasks/query` with `q` (in the body, never the address; rate limited), `types`, `due` (OVERDUE, SOON, LATER, NONE, with `dueSoonBefore` from the business calendar) and `sort` (DUE, NEWEST, OLDEST), paged by cursor.

Notifications (GET /api/v1/me/notifications)
6. Filters — unread only, and category (approvals, following, security, administration), working with the cursor. Built in redesign E06 T2 (#365, E06-a) with five categories (D7: Meeting invitations too): `GET /api/v1/me/notifications?unread=true&category=…` (one or more `NotificationCategory` names, repeated or comma-separated; an unknown name is 400), both kept across the cursor. The page keeps them in its address (`?show=unread&category=…`, E06 T4, #361).
7. Context — the second line needs a little more in params: the memo subject, a snippet of the note that mentions you, the sign-in place and browser. Built in redesign E06 T2 (#365, E06-b, ADR-0074), worked out when the list is read rather than stored in params: `NotificationView.context` (`subject`, `step`, `dueAt`, `excerpt`, `excerptBy`, `meeting`, `startsAt`, `timeZone`, `guest`, `actionTitle`, `unit`, each optional), from a source per module that checks the reader's access at that moment; nothing when the reader may not read the object now. `params` gain ids only (`noteId` on a mention, `unitId` on a role), so no text reaches the email outbox. The sign-in notice names the browser and system from its stored device line, not a place (no GeoIP; E06 decision 2).

Watching (GET /api/v1/inbox/watching)
8. Status — add the memo's status to WatchingItem, so the list can show In review / Approved / Closed without opening each memo. Built in redesign E04 T1 (#292): `WatchingItem.status`, with `total` on the first page; the Team view got `total` and `overdue` too.

Any request (all of /api/v1)
9. Session ended — when a session has ended (timed out, signed out elsewhere, or ended from My security), answer 401 with a problem reason that says so, e.g. SESSION_ENDED, so the app shows “You were signed out” instead of “Something went wrong”. Built in redesign E03 T6 (#290): `urn:memo:problem:session-ended`, reason SESSION_ENDED.

Last seen (memo view, inbox, watching)
10. Last seen — record when a person opens a memo (per person, per memo). The memo view returns lastSeenAt and what changed since: resubmission and its remark, document versions, attachments added, notes added, and the person's own last action (e.g. their return remark). Built in redesign E05 T1 (#304, ADR-0073): `POST /api/v1/memos/{id}/visits` answers `MemoVisitView` with `previousSeenAt` and `changes` (resubmissions, decisions, the document versions, attachments, a count of restricted ones, notes, the reader's own last action, closing); `memo.news_at` and `memo_last_seen`.
11. Unread — inbox task and watching items carry unread: true when the memo has news since the person last opened it. Opening the memo clears it. Built in redesign E05 T2 (#319): `InboxItem.unread` and `WatchingItem.unread` on My tasks (both lists) and Watching; the dot is E04 T12's (#322).
Next task and the reading pane need nothing new: they follow the inbox order the client already has, fetching the next page by cursor when needed.

Admin pages (/api/v1/admin)
Nothing new. Each area note says what it reads; the overview’s “Waiting for you” reads existing lists, in several calls.

Operator console (/api/v1/platform)
12. Organisations list — hasAdmin on each row (today only the single view has it), and status and hasAdmin filters, for the Administrator column and the All / Active / Suspended / No administrator tabs. Built in redesign E08 T2 and T3: `hasAdmin` on every row and on the single view (an administrator is an ACTIVE or LOCKED account holding the role), `status` (ACTIVE, SUSPENDED) and `hasAdmin` filters on `GET /api/v1/platform/tenants`, and `PlatformTenant.address`, the configured address shown as its host.
13. Platform audit — the organisation’s name with each entry that concerns one, so the Object column can name it and link to it. Built in redesign E08 T2 and T4: `objectLabel` (the organisation’s current name, or an operator’s email) and `actorName` and `actorEmail` for operators, looked up when read; the hash-chained entries are unchanged.


Committee pages (/api/v1/forums, meetings, resolutions, decisions, declarations, actions, analytics, admin/forum-types)
Nothing new: the boards show what the app reads today. Each page’s note in NOTES.md says which feature it follows.

Improvements designed on the canvas for a later version, built in redesign E11
14. My committee work — one summary for Home’s “Your committee work” (IMPROVEMENTS 58): for each committee the person runs, papers waiting for triage, changes not published on the next agenda, suggestions on draft minutes to answer, invitations not delivered, actions to verify, late papers waiting for the chair, draft actions not sent. Built in redesign E11 T2 (#380) and T7 (#387): `GET /api/v1/me/committee-work` (`getMyCommitteeWork`), for each committee where the caller holds a secretary seat today, its next meeting and eight counts (triage, unpublished agenda, suggestions to answer, invitations undelivered, actions to verify, late papers waiting for the chair, draft actions, minutes to circulate), each by the rule of the page it links to; an empty list for everyone else. Home reads it each time it opens and shows "Your committee work" (in the organisation's word) under Needs your decision for a committee with a count above zero, its chunk loaded only then.
15. Impact of a committee type draft — for “Who this affects” (IMPROVEMENTS 33, 56): the committees using the type, their next meetings and new papers deadlines, whether each stays quorate under the new rule, and the open actions affected; and the count of committees on the list of types. Built in redesign E11 T3 (#380) and T8 (#387): `GET /api/v1/admin/forum-types/{typeId}/versions/{number}/impact` on a draft or a version in review (409 `WRONG_STATE` otherwise), each cleared committee's next meeting (pinned to the current rules), papers deadline before and after with the date, whether it stays quorate and, when the actions policy changes, its open actions, with the restricted count and the warnings; `GET /api/v1/admin/forum-types/{typeId}/committees` for "Used by" on a published version; `ForumTypeResponse.committees` for the list's Committees column. The type's version panel says "Used by …" and the impact line with See the impact, and the Changes tab opens with Who this affects.

Reads the boards needed beyond items 1–13 (redesign overview §5, X1–X14; checked at redesign E10 T4)
- X1 Totals — Built: Watching and Team totals in redesign E04 T1 (#292); Home's "Returned to you" and "Your memos in review" in `GET /api/v1/inbox/summary`, E04 T3 (#311); Open tasks' `total`, `blocked` and `overdue` in E07 T2 (#330).
- X2 Open tasks: the memo type's name and blocked first — Built in E07 T2 (#330): `AdminTaskSubject.typeName`, `sort=blocked`; the page is E07 T3 (#334).
- X3 Reassign eligibility per candidate — Built in E07 T2 (#330): `POST /api/v1/admin/workflow/tasks/{taskId}/reassign-check`, on the same rule as the reassign.
- X4 The route with a committee step and its meeting — Built in E05 T3 (#303): `MemoView.progress`, every step's state, a committee step with its committee's id, by which the page finds the paper and its meeting in the memo's submissions.
- X5 A follow-up memo linked on creation — Built in E05 T5 (#315): `MemoRequest.followsUpId`, the draft and its link in one transaction.
- X6 Who the delegation of authority still needs, and acting-for in the simulator — Built in E05 T6 (#315, `DoaPreviewGroup.members`) and E07 T2 (#330, `DoaSimulationMember.substitute`).
- X7 Memo tab counts — Built in E05 T4 (#310): `MemoView.counts`, `submittedAt`, `endedAt`.
- X8 List and queue members' holder or "Vacant" — Built in E07 T2 (#330): `ListMemberView.holder`, `QueueMemberView.holder`, with job titles.
- X9 Memos running on each workflow version — Built in E07 T2 (#330): `VersionSummary.running`.
- X10 `countPer` on the numbering series — Built in E07 T2 (#330): `NumberSeriesView.countPer` and `.reset`.
- X11 Audit labels — Built as limited by the redesign's Q5: a label only where the entry carries a name, `AuditEventResponse.objectLabel` in E07 T2 (#330) and the platform audit's `objectLabel` in E08 T2 (#359). Sentences stay IMPROVEMENTS 37 and 43.
- X12 The organisation's full web address; the operator's name and email on platform audit — Built in E08 T2 (#359): `PlatformTenant.address`, `PlatformSession.tenantAddress`, `actorName`, `actorEmail`.
- X13 Who else is editing (co-editor avatars) — Not built, as decided (Q5; IMPROVEMENTS 13).
- X14 Sign-in with single sign-on — Not built: hidden until Phase 1b E01; its place on the sign-in screen is in redesign E06 `design.md §4.4`.

## Behaviour notes

• Team tab appears only for people who oversee a unit (as today); everyone else sees five tabs.
• Organisation name and logo come from tenant branding; it is a label, not a switcher.
• Under the user's name we show the email: the user record has no job title.
• Row "⋯" menu: Claim, Release, Watch for that one task (existing endpoints).
• Show more loads the next batch by cursor; 50 per batch on desktop, 25 on phones.
• Forms validate in the app (TanStack Form), never with browser HTML validation: noValidate on every form, our own messages under the field, focus to the first error, submit stays enabled.
• Page states (in the app since redesign E03): Page not found (unknown address), No access to this page (a page the person’s roles do not allow; its data is not requested), Connection lost (offline bar) and Signed out (session ended mid-task, NOTES 9). See the Page states row.
• The bell, on every board (D2; the Inbox boards draw it as a dropdown, most others as a link, and Rules §5 decides): a dot while anything is unread. On desktop it opens a dropdown of the five latest notifications with Mark all as read, See all notifications and Notification settings; on phones it opens the Notifications page.
• Next task: “Open my next task after this” sits in every decision dialog, on by default and remembered per person. It follows My tasks in its current sort and filters, and skips restricted and blocked tasks. After the last one: “That was your last task: My tasks is clear.” and back to Inbox.
• Opened from My tasks, the memo header shows “1 of 7 in My tasks” with previous and next (J and K).
• Since you last looked: shown on a memo you have opened before when something changed. It starts with what you asked for last time, then resubmission, document versions (with Compare), attachments and new notes. Notes added since your last visit carry a “New” tag on the note sheet.
• Unread: a blue dot and a heavier subject on My tasks and Watching rows; screen readers hear “Unread”. Opening the memo clears it.
• Reading pane: off by default. A “Reading pane” switch in the My tasks toolbar (shown at 1400px and wider) turns it on; the choice is remembered per person. When on, the list and the selected memo sit side by side with the same decision buttons. Links from notifications, search and Home still open the full page; narrower screens and phones always use list → page.

## Build note

Use shadcn/ui components for everything: Button, Input, InputOTP, Select, Combobox, Tabs, Table, Dialog, Drawer, AlertDialog, DropdownMenu, Popover, Badge, Skeleton, Alert, Sonner, Sidebar. These boards are hand-written HTML only because the canvas cannot run React; do not copy their inline styles. Add each one with the shadcn CLI (npx shadcn@latest add <name>) and adjust the generated file in components/ui; never hand-build a control on Radix or Base UI primitives when shadcn has it. Selects: shadcn Select for a fixed list of up to about 10 options; shadcn Combobox (Popover + Command, type to filter; a Drawer on phones) for more than about 10, or any list that grows with the organisation’s data; the people, position and unit picker is a Combobox that searches the directory as you type. The component for each pattern is listed on the Design rules page, section 1.

## Home and Dashboard

- Home is where everyone starts and acts. The Dashboard is a report for people who oversee a unit. They are not merged: Home loads on every sign-in and must stay fast and short; the report needs scope and period controls that do not belong on Home.
- Home › At a glance: the counts come from the Inbox as today. The “Oldest: 6–10 working days” line under Waiting for you is the oldest non-empty bucket of pendingByAge from GET /api/v1/dashboards/approvals?scope=me. If that call fails or is slow, show the counts without the line.
- Home › Your unit (right column; on phones after Needs your decision): shown when the person has a unit scope, that is useScopeOptions() returns a unit (a head seat from the team view, or a memo.dashboard.read grant). It calls the same endpoint with scope=unit:<first unit>; pendingByAge, overdue and pendingByPerson are figures for now, so no period is sent. Waiting = sum of pendingByAge; Over 10 days = its last bucket; Most overdue = pendingByPerson with the most overdue (then most pending, then name); with nobody overdue the line says “Nobody is overdue.”. With more units: “You also see … in the dashboard”, each a link to that scope. The card loads on its own (skeleton, then the section error from Page states); Home never waits for it.
- Links: Open the dashboard and the card go to /dashboards/approvals?scope=unit:<id>.
- Sidebar: Dashboard shows only to people with a unit scope (navigation.ts audience: a new kind computed from useTeamAccess() and the memo.dashboard.read grant, instead of signedIn). The address still works for anyone and shows Me.
- Dashboard: with no scope in the address and a unit available, open on the first unit (replace the address with scope=unit:<id>); Me is listed last. Overdue › View list goes to Inbox › Team for a unit, to My tasks for Me.
- Tweak viewer on Home: head (Farhana Rahman, Head of Credit) or approver (Imran Hossain: no card, no Dashboard in the sidebar).
- API: nothing new.
- Every sidebar’s Dashboard link, and the desktop Saved searches link, pointed nowhere; they now open the page (`tools/home_dash.py`).
- Farhana has 8 tasks waiting on Home and in the Inbox badge; the dashboard said 9 for her. It now says 8 (and “2 others” 3, so Credit Risk still has 38).


## Finding things, account and organisation

The E06 boards (Search, Saved, Notifications, Dashboard, Prefs, Security, SignIn, Status, Org, Position) were checked against the app at redesign E06's close (T10) and corrected where they drew something the app does not do (E06-D1 to E06-D23, `tools/e06_close.py`).
- Search: on desktop a filter change searches after a 300 ms pause, with no Apply button; on phones the Filters sheet keeps "Show results" without a number, since a live count would need a search per tick (E06 decision 6, E06-D2). The facets list every value with its count while one is chosen (built in E06 T2). "Amount" has no currency: the contract carries none, and a saved search names it "Minimum: …" (E06-D1). Clear filters shows only while filters are on (E06-D3).
- Saved searches: types and units are named from `SavedSearchView.labels` (E06 T2). The limit alert shows when the server refuses a 51st search (decision 8). Phones get the desktop's empty state with Go to Search (E06-D4; tweak `empty`).
- Notifications: All and Unread are tabs and the five categories chips (pills on phones, in one scrolling row after the tabs), both kept in the address and combined (E06-D5). Day groups Today, Yesterday, Earlier this week and Older, then Show more (E06-D6). Meeting invitations have their own tile and label (E06-D7). Mentions and a memo's news are Memo approvals, as the server files them; Memos you follow holds the followed memos' batched updates (decision 3, E06-D23).
- Notification settings: for Memos you follow the radios (Daily digest, At once, Never) are the email setting, and the Email cell names the choice and leads to them (decision 9, E06-D8). "Follow memos I create or act on", as the app says; Access and administration's description leaves out the account changes that are Security's (E06-D9).
- Sign in: the password minimum in every hint comes from the organisation (`GET /api/v1/auth/password-rules`); the boards' "12" is an example. Recovery codes are `XXXXX-XXXXX` (E06-D14). The invitation shows the address masked, as the lookup answers (E06-D15). The `alert` tweak (wrong, too many attempts, failed) and the `loading` tweak show the app's alerts on the sign-in, code, recovery and setup screens (E06-D13).
- My security: Set up a new authenticator asks to confirm it is you first; the server requires it since E06 T2.
- Platform status: a service the server does not have is "Not set up on this server", and Mail's line says no email is sent (E06-D16). What stops when a service is down follows the backend (the scanner refuses uploads; it does not hold them).
- Approvals dashboard on a phone: the scope is a Combobox, the period a Select in the order 4, 12, 26 weeks, with the Showing line under both and Overdue's View list (E06-D10, E06-D11); every figure has Show as table, and a tap on a bar or a point shows its tooltip (E06-D12).
- Organisation: counts are labelled values ("Positions: 5 · Vacant: 1", "Sub-units: 2"), never counted terms (ADR-0032, E06-D18). Change history shows only to someone with `audit.read`, or `org.manage` there (E06-D19; tweak `canEdit`). Move picks the new parent with a Combobox limited to the legal entity (E06-D20). A refusal that belongs to no field, a 403 included, goes in "Not done" (E06-D21).
- Position: Reports to links to that position; End is offered on current and upcoming records, as the app does; the unreachable "forbidden" alert is gone (E06-D22). The history reads in words ("Nusrat Jahan assigned from 15 Aug 2024").

## Admin · User detail

- One page for a person: account status and the account actions from the Users list, then positions, roles and clearance (today the app shows only the last three).
- Account actions sit in the header and follow the same rules as the list menu; on phones they are in the ⋯ sheet.
- Clearance opens a dialog with the levels from least to most sensitive, instead of a select on the page.
- Give a role: “Where” is offered only for roles that can be limited to a unit; otherwise it says the role applies to the whole organisation (new copy).
- Every change asks for step-up (Confirm it is you) first, as the app does. Refusals (already holds it, last administrator, changed meanwhile) show inside the dialog.
- Needs nothing new from the API: `GET /admin/users/{id}`, its assignments and access, plus the existing lifecycle endpoints.
- New copy on the Users boards: “Can manage users, memo types, workflows and settings.” (invite checkbox hint), “Open profile and access”, “You cannot deactivate or sign out your own account here.”, “Try another name, email or status.”, “{n} shown”.

## Admin · Roles and Classification

- Users, Roles and Classification share a row of section links under the top bar. The sidebar's Users entry opens the section until the full, grouped Administration menu exists.
- Roles: open a role to see its permissions; built-in roles are read-only. New and Edit list every permission in five groups (Organisation, People and access, Memos, Workflows, Records and settings) with an "Admin" tag (administrator permission: always needs two-step sign-in) and a "Per unit" tag (can be limited to a unit). Remove only works for roles nobody holds.
- Editing a role that people hold says that changes apply to them at once (new copy).
- Classification: the up and down buttons move a level one place, and the arrows point where the row goes: Move up shows the up arrow and makes the level less sensitive (D3; the app was fixed to match in E07 T4).
- A new level goes in as the most sensitive, as the API does, and the Add level dialog says so (new copy).
- Refusals show inside the dialog: name taken, still in use (with what to do first, new copy), last level, at most 20 levels, changed meanwhile.
- Web catalogue gap: `tenant.settings.manage` has no label in `access-messages.ts`; the boards call it "Manage organisation settings".
- New copy: "Choose at least one permission." (the app greys out Save instead), the permission group names, the custom role descriptions, "Least sensitive" / "Most sensitive" tags, the level descriptions, and the footer notes.

## Admin · Memos (Memo types, editor, Numbering, Distribution lists)

- Memo types, Numbering and Distribution lists share a row of section links. The sidebar's Memo types entry opens the section.
- Memo types list: "In use / Switched off" tabs and a filter by name or code, both done in the browser (the list is small). "Switch off" asks first and says that memos already written keep the type (new copy). The app switches a type off without asking.
- Editor: one page per type, with a version picker and the four tabs from the app (Settings, Form, Numbering, Changes). The `state` tweak shows a draft that was sent back (Save, Submit for review), a version in review (opens on Changes; remark, Send back, Approve and publish) and a published version (read-only, New draft). The actions sit in a bar that stays at the bottom. Only a draft can change; publishing needs a second administrator and step-up.
- Settings are grouped in four cards: Basics, Approval, Who may raise it, Records. In read-only states the controls are greyed, and the unit Remove and "Add a unit" buttons are hidden.
- Form tab: fields in order (move, edit, remove; on phones one ⋯ menu per field), fields added in this version are marked, the template with its tags, and a preview of the form as the author sees it. Edit field is a dialog.
- Numbering tab: number parts, series, restart, count, when the number is given, and an "Example" of the number's form, made by the server's rules; it does not read the counter, so it is not the next numbers (D5, built in E07 T5).
- Numbering page: series on the left; the chosen counter's register on the right, with the completeness check, void numbers and "Not visible to you". "Set a starting number" asks for a Unit only for a series counted per unit, with a unit picker instead of the app's "Unit id" text field.
- Distribution lists: members are people or positions, and a position reaches whoever holds it when a copy is sent. The app's single "A name and at least one member are required." becomes two field errors: Name "Required." and "Add at least one member." (new copy). Switch off sits in the edit dialog and the row menu.
- API: nothing new.
- New copy: the switch-off confirmation, the "New memo type" lead, "Added in this version", the template tag hint, the sample note, the read-only note for a version in review, the field help text and the list dialog lead.

## Admin · Workflows (definitions, builder, delegation of authority, queues, substitutions, business calendar)

- The five pages share a row of section links. The sidebar's Workflows entry opens the section; Open tasks keeps its own sidebar entry.
- Workflows list: All / Workflows / Sub-workflows / Changes in progress tabs and a filter by name or key, done in the browser. "Built in" and "Sub-workflow" badges. The New workflow dialog has Name, Key, Description (optional) and "Meant to be used inside other workflows".
- Builder: a version picker and the draft / in review / published states, as on the memo type editor.
  - Views: Diagram, Steps (the keyboard and screen-reader path), JSON, and Changes while a version is in review.
  - The side panel shows the selected step (Goes to, Decided when, What the holder can do with "needs a remark", deadline and escalation, Leads to, Remove) or Simulate.
  - Steps are marked Added, Changed, Reached or "1 problem" in words as well as colour.
  - Check runs the validator; Submit is refused with "Fix the problems first." while there are problems.
  - Approve, Send back and Retire are dialogs with a remark; the remark is required only to send back ("Say what needs to change.").
  - A published version shows "Memos on older versions", with the ones that can move ticked.
- Phones: no diagram ("The diagram needs a wider screen."). Steps is the default view; a step and Simulate open as sheets.
- Delegation of authority: the versions table, then the selected version (Takes effect on, rules with approval groups) beside "Who approves this?". In a draft one rule is open for editing; the others are read-only summaries with Change. "Another version takes effect on that date." shows under the date.
- Queues: like distribution lists, plus a Key that cannot change once made. Key and Name are each required on their own (the app checks them together).
- Substitutions: All / In force / Planned / Ended tabs, "Move open tasks" on in-force rows, and End today or Cancel it in the row menu. The Add substitution dialog shows the overlap refusal inside it.
- Business calendar: weekly hours (Friday and Saturday not worked), the month view of holidays and special hours with a list underneath, and "When is it due?". On phones "Add hours" is a + button.
- API: nothing new.
- New copy: the New workflow dialog lead, the send-back lead, the "Cancel it" action for planned substitutions, the substitutions footer, the calendar legend and the due-date example line.

## Admin · Organisation-wide settings (Security, Email, Branding, Language and terms)

- The four pages share a row of section links. The sidebar's Administration › Security entry opens them.
- Security, Branding: forms on the page with a Save bar that sticks to the bottom of the section it saves. The bar shows only while the form has unsaved changes (or something to say: a refusal, "Someone changed these settings meanwhile…"), with "Unsaved changes." and the page's sentence, Discard changes and Save (the kit's `SaveBar`, E07 T10). The `unsaved` tweak shows it. Saving asks for step-up on Security, as the app does; Branding does not.
- Security: each number shows the range the server allows (`SecurityLimit`: idle 5–480 minutes, longest session 1–24 hours, confirmation 1–30 minutes, password 12–128, waiting after 3–10, lock after 5–50, lock 5–1440 minutes).
  - Errors sit under the field: "Between 5 and 480." (new copy) and the server's "Lock after more failures than the waiting starts."
  - "What people will notice" sums the settings up in plain words (new copy).
  - The longer confirmation for approving memos (`security.stepup.approval.minutes`, 5–240) is not on the app's page, and not on this board either. Add it to the page if administrators should be able to change it.
- Email: the mail server is a summary card. Change opens a dialog with the server, port, encryption, sender, user name and password, where an empty password keeps the stored one.
  - "Send a test email to me" shows a failure on the card. "Use the platform's server" asks first (new copy).
  - The Change dialog says "Saving checks that the settings are complete and asks you to confirm it is you. Then send a test email to check that the server accepts them." Saving checks the format only; only the test email reaches the server (D4).
  - The delivery log has All / Failed tabs (Failed reads `status=FAILED` with its total, E07-c) and "A failed email is tried again, up to 8 attempts in all." (`MailDelivery.MAX_ATTEMPTS`, D4).
- Branding: the logo on light and dark, and both colours with the three contrast checks of `BRAND_CHECKS` in `lib/contrast.ts`, which the server enforces (D9): "Text on the colour" (4.5:1 against the primary text), "Links on the page" (4.5:1) and "On the sidebar and panels" (3:1), each shown as "Readable" or "Too little contrast" with the ratio. A preview of the top bar and sign-in in both themes. The error example uses #5b9bd5, which fails all three.
- Language and terms: Defaults (language, time zone) and Your terms each have their own Save bar ("Save the defaults", "Save your terms"), shown while that part has changes (D6). Terms per language; Arabic adds grammatical gender and right-to-left fields. An example sentence shows the English terms in use (new copy).
- API: nothing new.

## Admin · Overview, Audit, Import

- Administration overview: the full Administration menu. All 19 admin entries of `app/navigation.ts` are listed in the seven sections of `adminSections` (People and access, Memos, Committee types, Workflows, Open tasks, Organisation-wide settings, Records), each with one line on what it is for; Audit and Import are under Records (D1, D2). People see only the entries their roles allow.
  - "Waiting for you" lists what needs an administrator now: tasks waiting for reassignment, versions to review, failed email, locked accounts, imports in progress. The same counts show as small badges on the entries. Built in E07 T3 from the open tasks' totals, the version lists, the mail log's Failed total, the users' counts and the import batches.
- Sidebar: the Administration group has one entry per section, each opening the first page of its section (built in E07 T1). The boards still show the six entries they were drawn with.
- Audit: the app's filters (From, To, Action starts with, Object type). Details shows Field / Before / After for one entry. Export asks first; when filters are on, it warns that the export cannot prove that nothing is missing (new copy, from the app's hint).
- Import: the batches with their state. One batch is a six-step page (Metadata, Originals, Mappings, Dry run, Import, Report) with done steps ticked.
  - The `run` tweak shows a batch ready to import, importing, stopped, and completed with its reconciliation report.
  - "Import…" asks first, with the app's wording on what is final and cannot be undone.
  - Abandon and Close need a reason.
  - Phones say "Use a computer to send a folder."
- API: nothing new.

## Consistency pass (admin against user pages)

- Who is signed in: user boards are seen by Farhana Rahman (Head of Credit; roles Auditor and Dashboard viewer), so her sidebar and drawer show only Overview and Audit under Administration, as `app/navigation.ts` would. Admin boards are seen by Arif Rahman, organisation administrator (he is "(you)" on Users). The initiator's boards, `Sent`, `Closed` and `Draft`, are seen by Tanvir Ahmed, the credit officer who raised the memo: his account menu, and a sidebar without Dashboard, Decisions, Committee analytics or Administration (overview D10, fixed in redesign E10 T4 by `tools/e10_persona.py`; their phone boards draw neither).
- Empty states on the admin lists, each saying what to do and offering the action: Queues, Distribution lists, Substitutions, Import, Audit (the `empty` tweak), and "No … matches." with Clear the filter on Memo types and Workflows (the `noMatch` tweak).
- The numbering register now matches the user boards: credit numbers run to CR/2026/0158 (Limit increase for Rupali Foods), with 0151 Covenant waiver: Padma Textiles. Policy counters are IT and RSK. The Memo type editor's sample numbers continue from 0158.
- Dialogs are 460 or 560px wide (no 520). Filter placeholders end with "…"; an action's name never does, even when it opens a dialog (owner, 2026-12-16). Back links say "Back to …". The Workflows phone page has the filter field. Inbox phone titles are 18px.
- The boards follow the design rules where the app's wording differs: "Show more" on Audit and Import, "Built-in" on Workflows. The app items are in `IMPROVEMENTS.md` (26–30).
- Workflow diagram steps are buttons (rule: no click handlers on divs).
- `Rules` gained section 9, Admin and settings patterns, and four wording rules in section 7.

## Operator console

- A separate app for the people who run the platform. Its top bar stays dark in both themes (its own `--bar-*` colours, so it does not flip to white in dark mode) and says "Memo & Meetings · Platform administration", with its two pages (Organisations, Platform audit), the operator's name and Sign out. No organisation sidebar: an operator never works inside an organisation. Pages are full width, like the admin pages.
- Sign-in and two-step setup use the organisation sign-in frame without the organisation’s reads (`AuthFrame`, the look only; the console never calls the tenant API): language and theme at the top right, the product inside the card. The footer’s example address is a placeholder on the configured address (`your-organisation.…`), never a real organisation’s: a sign-in page anyone can open names no organisation. The `screen` tweak matches the organisation board's (`signin`, `code`; `newpw`, `enrol`, `expired`).
- Sign-in is a password, then always a 6-digit code. Operators have no recovery codes, so the code screen says who can reset two-step sign-in. “Sign in as someone else” on the code screen ends the half-finished sign-in and goes back to the password. On success the app opens Organisations, with no message.
- Two-step setup starts from a one-time link made on the server: choose a password (one field, at least 15 characters, as in the app), then the QR code beside the key (with a copy button) and a code. An expired link says what to do.
- Organisations: status tabs (All, Active, Suspended, No administrator) and search in one row, like Users; the registry table; "N shown" and Show more. `empty` shows "No organisations yet" with New organisation, `noMatch` shows "No organisations match" with Show all. Suspended is amber, like a locked account. Addresses show as the configured host without `https://` (an install’s own address template shows as configured).
- New organisation is a page (six fields is more than a dialog should hold) with "What happens" beside the form, and the web address shown as it is typed.
- Organisation detail: Rename (dialog), Suspend (type the address to confirm, new), Resume (confirm), and the first-administrator invitation only while there is none, with the app's labels. On phones these actions are in the "⋯" sheet. The address is the host with “Copy the address”, which copies the full address. “Status changed” says Never when it has not changed. “Administrator” is Yes or “No administrator yet”: a locked administrator counts. Only one first-administrator invitation is open at a time: one to a different address withdraws the earlier one, so its link stops working.
- Create, Suspend, Resume and Send invitation first ask "Confirm it is you" with a code, as the server requires (the `stepUp` dialog tweak on New organisation and Organisation detail).
- Platform audit has the organisation Audit's filters and columns: From, To, Action starts with, Clear filters; Time, Who, Action, Object; the time-zone footnote. Who is the operator’s name; “Not signed in” and “System” (the server’s own commands and jobs) are in muted italics. Object reads “Organisation · {name}” (linked to its page) or “Operator · {email}”, otherwise the type and id. Action names are the backend's. There is no “No entries yet” state: the viewer’s own sign-in is an entry and the period starts at the last seven days, so an empty list is “Nothing in this period.” with Clear filters.
- The organisation's Audit board now uses the backend's action names too (`memo.type.submitted`, `identity.login.failed`, `identity.user.invitation_resent`, `tenant.setting.changed`), and its platform-operator entry is the same rename the platform audit shows.
- API: built in redesign E08 T2 (API items 12 and 13): `hasAdmin` and the status filter on the list, the full address, names on platform audit entries.
- On phones the bar holds the product, the “⋯” sheet (Organisations, Platform audit, then language and theme) and Sign out; the two pages are not a row under the bar (the bar E03 T7 built). The `pagesMenu` tweak shows the sheet open.

## Committees on the existing screens

Committees and meetings arrived in the app after this design started (master, 2026-11-29). Their own pages are still to design; these are the changes on the screens already designed.

- Sidebar, in the app's order: Committees (everyone), Decisions and Committee analytics (a seat on a committee, or `forum.read` / `forums.manage`), Declarations of interest (`forum.read` / `forums.manage` only), between Status and Organisation; Committee types under Administration, after Memo types (`forum.types.manage` / `forum.types.approve`). Farhana Rahman sits on the Management Credit Committee, so she sees Committees, Decisions and Committee analytics; Arif Rahman (organisation administrator) sees all four and Committee types; Home's approver (Imran Hossain) sees only Committees. `navigation.ts` already has the seat rule (`seatOrAnyOf`).
- Account menu: My committees and My meetings, after My security.
- Home: My meetings (the next meetings, with the date, the committee and the meeting's number, how it is held, the agenda's state and "Will you attend?"; a guest's card says so) and My committees, in the main column, for people on a committee only. The app shows the card only while there is a meeting to come or under way.
- Inbox: My actions beside My tasks, for people with actions: To do, To verify and I'm involved with their counts; each row has its colour in words (Overdue, Due soon, At risk, On track, Done, to be verified), the reference and title, the committee and the due date with where it started; a key below; empty lists say what would appear. The `InboxActions` boards show it, with `list` and `empty` tweaks.
- Memo page: the route shows a committee step ("Management Credit Committee · Waits for the committee's decision"); once a paper exists, a Committees panel in the right column gives each paper's status, "Decided at MCC 12/2026 — Approved with conditions — MCC/2026/031" when decided, and its timeline; while the committee has it the reference reads "… · With the Management Credit Committee"; a memo raised from a committee action says "Raised from action MCC A12/2026 (Management Credit Committee)" at the top. History gains "sent the memo to the committee" and "decided" entries. See Approved and Memo page parts, section 10.
- Workflow builder: the sample's committee step is now an "Escalate to a committee" step: the committee (only active committees are listed) and whether the memo waits for the decision (yes: it waits here; no: sent for information, the route continues).
- Notifications: committee and meeting notices in the app's words (agenda changed, an action given, comments asked on draft minutes: Memo approvals; an invitation: Meeting invitations, new). Notification settings gain Meeting invitations; Memo approvals and Access and administration name the committee events they cover.
- Language and terms: the committee term (one, several; Arabic لجنة / لجان). Administration overview: a Committee types section.
- The story the samples tell: CR/2026/0142 is a large credit; after the Chief Risk Officer the workflow sends it to the Management Credit Committee, which decides it at MCC 12/2026 on Wednesday 18 November (approved with conditions, MCC/2026/031) before the Managing Director approves.
- New links go to the boards of the Committees page still to design: Committees, Decisions, Declarations, CommitteeAnalytics, CommitteeTypes, MyCommittees, MyMeetings, Meeting, Paper, Action, Minutes (each with its phone board).
- API: nothing new for these changes.

## Committee pages

On the Committees canvas page. Wording, rules and vocabularies are the app's (`features/forums`, `meetings/MeetingsTab`, `resolutions/ResolutionsTab`, `actions/officer/Tracker`).

- Committees: name, code, type, chair, members (with "1 term ends soon or has ended" when it applies), status. Farhana sees the committees she sits on; the `viewer` tweak's admin (`forums.manage`) sees every committee and New committee. Empty: "There is nothing to show yet. A committee appears here when you sit on it."
- A committee's page (the Management Credit Committee): the name and code with its status, the type, classification and reporting line, the secretaries; "Decisions of this committee"; Add member for the secretary and administrators; Clone, Edit and Dissolve for administrators. Tabs in the app's order, shown as the app does: Members, Meetings, Actions, History and Policy for everyone on it; Submissions and Resolutions for officers.
  - Members: on a date, with "Quorum today: 3 of 5 voting members" and the rule in words; person or position seats ("Now: …"), role, vote, alternate, term with "Ends in 27 days". A secretary has no menu on the chair, a secretary or their own row.
  - Meetings: Upcoming, Past, Cancelled; drafts and the row menus only for officers; Schedule a meeting for officers.
  - Submissions: Waiting, Accepted, Deferred, Closed with counts; purpose, the memo or "Restricted", sender, waiting time, flags (Waiting too long, For information only, Sent again), status; a Triage menu per open paper.
  - Resolutions: the register in number order, void numbers with their reason, "Check the register", and "Set the starting resolution number…" for administrators.
  - Actions: filters, totals that filter by colour, "Ask owners for an update", the colour in words with an icon on every row, and the key.
  - History: every term of office with its state; Policy: the type's policy to read.
- A paper: its committee, status and memo; the cover sheet as details; the timeline with "Next: …" for open papers; the triage buttons for the secretary. The `status` tweak shows queued, accepted, deferred, decided and returned.
- My committees: one card per membership, in office, standing invitee, or ended ("You no longer sit on it, so only your own membership is shown."), with the next meeting.
- Dialogs: Add member and Edit membership (side sheets), Renew term, Change role, End membership, Withdraw; New committee, Edit, Clone, Dissolve; Set the starting resolution number; and the triage dialogs: Accept (with the late-paper note), Defer, Return, Decline, Refer, Cover sheet. The `error` tweak shows field errors and the refusal inside the dialog.
- On purpose unlike the app: required fields carry the star like every other board (the app marks the optional ones only); back links say "Back to Committees".
- API: one read added in redesign E09 T2 (E09-a): `GET /api/v1/forums/{forumId}/refer-targets`, the active committees other than this one that the caller's clearance reaches, whether or not they sit on them, for the committee's secretaries and forums.manage. The Refer pickers (triage and a meeting's decision) read it, so a secretary can refer to a committee they do not sit on, as the boards draw.

## Meeting pages

On the Committees canvas page, below the committee pages. Wording, rules and vocabularies are the app's (`features/meetings` with `page`, `replies`, `attendance`, `declarations` and `agenda`, `features/decisions`, `features/minutes`). The meeting is MCC 12/2026 (Wednesday 18 November, 09:00–10:30, Board room), moved from Thursday 19 November; revision 2 of its agenda added the late credit paper CR/2026/0142 with the chair's agreement.

- My meetings: "Minutes to read" (the draft minutes of MCC 11/2026, "your comments are asked"), Coming up (MCC 12/2026, ALCO 11/2026, BRC 6/2026 as a guest with "Please reply" and the answers the meeting's mode offers), Recent (the last 30 days). The status badge is left out for scheduled meetings, as in the app.
- A meeting's page, one column in large type: the date and times in the meeting's zone, how and where (the join button only for online meetings), then exactly one of "Will you attend?" (answered, asking, or "for the old time" after the move), "At the meeting" while it runs, or "Add to my calendar" for officers. Members get no tabs: declarations of interest, then the agenda as they may see it (the revision picker, "2 changes since you last looked", papers as buttons, "— papers restricted" on item 6, consent items with "Ask to discuss this item", the decision under an item once held).
  - Officers: the ⋯ menu by state (draft: Edit settings, Change the date and time, Schedule, Discard; scheduled: Edit settings, Reschedule, Start, Cancel; in progress: Mark as held), the live quorum banner while it runs (met, or lost with the unmet condition and "No decision can be recorded until quorum is restored"), and the tabs: Agenda; Attendance and Decisions from the start (it opens on Attendance); Invitations and replies once scheduled (counts, the forecast, each person's reply, how it came and the invitation's delivery); Declarations. Then actions from the meeting, its facts, guests, and the agenda builder link.
  - Attendance: "Now: item 5", the counts, members with alternates under their member, one-press arrivals and departures while it runs, a ⋯ menu for the rest, and corrections with a reason once held. Decisions: the items with their state, the item's panel with its quorum, the decision form (outcomes from the committee type, the resolution as minuted, conditions, an optional vote, dissent and abstentions) or the decision with Correct and History, and the secretaries' notes for the minutes.
- The agenda builder (secretary and chair): the status box (papers due, the chair's agreement, unpublished changes), comments from the chair, late papers waiting for the chair, "Preview as", sections with their badges and times, items with number, purpose, memo, presenters, papers, lateness and restriction, a ⋯ menu on each (every drag is also a command), the total against the planned end, and "Ready for an agenda" beside it. "Publish revision 3" lists what changed and asks for a note. Before it starts: the standard agenda or a copy of an earlier meeting.
- The minutes (MCC 11/2026, approved by circulation): the steps; the secretary's panel by stage (making and filling the draft, sending to the chair, circulating, the deadline, asking others, ending the period, taking back), the comments with Adopt and Do not adopt; the chair's review card and approval card (with the authenticator); the reader's card (No comments, Suggest a correction, their comments and replies); the approved record with its fingerprint, approval stamp, Check and corrections. A member cannot open draft minutes before they are circulated.
- The minutes editor: the whole window (2026-12-12), one bar with "‹ Back to the minutes", the title, the save status, ⓘ and Done, then the document server's editor; item blocks are locked frames; the chair's changes show as suggestions. Leaving (Done or Back) saves a new version; a refusal stays on the page, under the bar.
- On purpose unlike the app: required fields carry the star like every other board; dates are written day month year.
- API: nothing new.

## Outcome pages

On the Committees canvas page, below the meeting pages. Wording, rules and vocabularies are the app's (`features/resolutions`, `decision-register`, `meetings/declarations/RegisterPage`, `actions` with `officer`).

- A resolution (MCC/2026/031): number and state (In force, Void), the meeting line, the outcome in capitals, the text, conditions, validity, the memo (moved on) and the minutes' state, "Back to the meeting", "In the register", and certified extracts for secretaries (issued with the authenticator; being made, ready with its fingerprint, or failed). A recused reader gets the outcome and text only. The app's page has no vote, history or void button.
- The decisions register: words (a resolution or memo number finds restricted rows too), Committee, Type, From, To, Outcome, Resolutions only, and More filters (exceptions, memo type, state); "Showing 8 decisions", the order, facets, then one line per decision (title, number and state, the outcome in capitals, exceptions, the meeting line, links). Restricted rows show their number only. Export (spreadsheet or PDF) for oversight. No match, nothing yet and refused states. No colours: states are words, as in the app.
- The register of declarations of interest, in the administrator's shell (Arif Rahman holds forums.manage; Farhana's sidebar has no Declarations of interest): Committee, From, To, Member (after a committee is chosen), State; a table of meeting, item, member and how it was made, what, the interest and the decision with Details; Export to Excel. A member is refused, as the app does.
- The action taken report of MCC 12/2026: built when the agenda was published and never changed; the revision; numbered sections (proposed to close, overdue, open, closed and cancelled since the last meeting) with the colour in words on each row, the latest update and follow-up memos; "Close what the committee agreed" and the held-back line for officers; the key. The meeting page's item 4 links to it.
- An action (MCC A14/2026, Farhana's): reference and committee, the colour in words, title, High priority, the facts (owner, also involved, due with a pending request for a new date, where it comes from, what the committee asked, details, where it stands), then what the viewer can do (owner: Post an update, I have started, Ask for a new date, Raise a memo, Link an existing memo, Mark as done; the secretary verifies once done), the officers' own section, follow-up memos and the timeline. Every owner and officer dialog is on the `dialog` tweak.
- The meeting page gains the app's "Actions from this meeting" (drafts with Edit, "Send the 2 drafts to their owners" once held, "Add an action for the meeting"), "Actions from this item" with "Make this an action" on the Decisions tab, and the new action form.
- API: nothing new.

## Committee analytics

On the Committees canvas page, below the outcome pages. Wording, rules and measures are the app's (`features/analytics`). The period is the last 12 months to the boards' today: 18 Nov 2025 – 17 Nov 2026.

- No KPI tiles, trends, arrows or rank numbers, as in the app. Each measure is a sentence first, then a table, then one-series horizontal bars that repeat the table (hidden from screen readers). Bars use the shell's chart hue (`--series-1`) on a light track with a 4px rounded end, and the value is written past the bar's end; shares are on a 0–100 scale, counts and days on the largest value.
- Overview: the period (Last 12 months, Last 2 years, Last 5 years, This year so far, Last calendar year, Choose dates with From, To and Show), "Showing …", then one card per committee: the sentence ("86% attendance at 12 meetings · 1 action overdue · decisions took a median of 41 days"), the basis, the six measures with their value linking to the detail, and the links. The committee select appears only with more than one committee. The `member` viewer sits on one committee, so the board draws no select for her; the `oversight` viewer sees every committee, so it does (overview D12: the app's rule, kept in redesign E09 T11, #349).
- A committee's detail: time from submission to decision by quarter (median and "9 in 10 within", with "Count working days" and the memo types below), items deferred by quarter, actions overdue by owner with their ageing, and papers on time per held meeting (On time, Late, No deadline; late counts for officers and oversight only).
- Attendance per member: expected, attended, of which remote, apologies (with "by alternate"), absent and the rate with its bar; Member and Rate sort; "Export for the annual report" for officers and oversight. A member sees their own row and the committee's total. Over 5 years the per-member table is replaced by a note.
- One member's attendance: each held meeting during their seat, in words ("Attended remotely (joined late)").
- Typical times need at least 5 decisions: below that the app says "Too few decisions to show a typical time".
- API: nothing new.

## Committee types

On the Committees canvas page, at the bottom, in the administrator's shell (Arif Rahman; Administration > Committee types). Wording, rules and vocabularies are the app's (`features/forum-types`, `meetings/agenda/TemplateTab`).

- Committee types, on the admin list as memo types (Rules §9; E09-D13, redesign E09 T13): tabs All, In use and Switched off with their counts, "Filter by name or code…", "No committee type matches." with Clear the filter, and the footer "5 committee types. Every change is reviewed by a second administrator before it applies."; rows of name, code, published version ("Not yet"), the version open for change ("Draft v4", "In review v4 · Nusrat Jahan" in amber) and status (Active, Switched off), with a ⋯ menu (Open; Switch off or Switch on for forum.types.manage; a bottom sheet "Actions for …" on phones). Switch off asks first ("Switch off Management committee?", "New committees cannot use this type. Those that do keep working.", Keep or Switch off; IMPROVEMENTS 57), on the `dialog` tweak; `noMatch` shows the empty filter. No Committees column until IMPROVEMENTS 56 (E11). "New committee type" (forum.types.manage) asks for the name, the code (fixed for ever) and what to start from (blank or a preset) and opens draft v1.
- A type's editor (Management committee, MGMT) in the kit's form, as the memo type editor (E07 D8, E09-D14): "Back to Committee types" above the title, the code beside the name, Switch off, and New draft only on the published version (never from a retired one); the picker "Version 4 · Draft" (no "Published: v3") with the state's line ("Started by …", "Submitted by …", "Published … by …"); "Changes apply to every committee of this type from its next meeting." on a draft or a version in review; the sent-back remark in its amber box ("Sent back by Nusrat Jahan, 16 Nov 2026"), the read-only line in its grey box; the sticky bar at the foot: Save and Submit for review on a draft (no autosave: "Unsaved changes. Save before submitting."), Remark, Send back and Approve and publish (with the authenticator) for a second administrator; "Fix these before saving:".
- Tabs (segmented, pills on phones): Policy (name, description, default classification, records, member attributes), Quorum (the rule builder, "In words", the server's example and "Try it"), Outcomes (eight fixed meanings with your labels and which are numbered as resolutions), Terms (term, consecutive terms, reminders, papers deadline and late papers), Agenda (the chair agrees, the standard agenda), Meetings (calendar title, replies, decisions without a quorum), Minutes (how they are approved, when a memo moves on, resolution numbers with an example, the Word template), Actions (amber, no recent update, new due dates, verification, evidence, default due date, asking owners, the workflow), Changes with its count (against the published version for a draft or a version in review; the app compares a published or retired version with the one before it, "What version 3 changes compared with version 2.", where the board says "No changes."). A version in review opens on Changes for every viewer.
- The template preview opens the document viewer with "Back to the committee type", no download and no DRAFT stamp (decision 3). Preview works only on a draft, for forum.types.manage: the server makes the sample from a draft and the uploaded file has no PDF of its own, so a published or in-review version says "A sample preview is made from a draft: open the draft, or start one, to preview." (E09-b, an open backend gap: a preview of any version for managers and approvers).
- Draft v4 against v3: the Independent attribute, a quorum condition on it, the Withdrawn outcome, papers due 7 working days before, evidence for done actions. v3 is what the Management Credit Committee's Policy tab shows.
- On purpose unlike the app: read-only versions are shown dimmed so the board reads as read-only at a glance; the app disables the fieldset; the version picker is drawn as a select where the app has the kit's version Combobox.
- API: nothing new. Open gap (E09-b): the template preview of a published or in-review version (above).

## Consistency pass (committee pages)

- One moment per group of boards: the committee, meeting, agenda, minutes and analytics boards show Tuesday 17 November 2026, the day before MCC 12/2026; the outcome boards (resolution, decisions register, action, action taken report) show the afternoon of 18 November, after it. Home, the Inbox and notifications are on 17 November.
- Membership dates agree everywhere: Rafiq Chowdhury's first term starts on 1 Jul 2026 and Karim Reza sat until 30 Jun 2026 (the committee's History tab), so attendance per member counts each from or to those dates; the totals stay 55 of 64 (86%).
- Home's My meetings shows the next three meetings, as the app does: MCC 12/2026, ALCO 11/2026 and BRC 6/2026, matching My meetings and My committees.
- The committee page's "Schedule a meeting" opens "New meeting of Management Credit Committee" (Save as draft or Schedule) and "New action" opens "New action for the Management Credit Committee" (Save as draft or Save and send to the owner).
- Pages only administrators, officers or oversight read use the administrator's shell (Committee types, the declarations register); pages members read use Farhana's. Boards whose `viewer` tweak shows a secretary or chair keep Farhana's sidebar, as noted on each page.

## Last round on the committee pages

- The document viewer (`DocViewer`): one full-screen viewer for a paper of the agenda ("Back to the agenda"), a reader's copy of the draft minutes (DRAFT on every page), the approved record ("Back to the minutes"), and the minutes template with a sample meeting ("Back to the committee type", no DRAFT stamp); each use has its own words for opening, being made, not available and failing. One way out, the named Back (44px; Escape is Back), and no ✕ (E09-D3). Nothing has a download, as in the app. The meeting's paper buttons, the minutes' Read buttons and the template preview open it.
- The meeting page: the chair (late papers for you to decide; the Declarations tab with Decide…), a guest, a reader who is not attending (how only: "The place and the link are shown to the people attending."), online and hybrid meetings with "Join the meeting", a declaration waiting for the chair, and a secretary who declared an interest (the decision panel says another secretary records it). New dialogs: My declaration, the chair's ruling, Record the chair's decision, Record a declaration, Withdraw a declaration, Correct an entry, Mark everyone who said yes as present, Correct the decision and its History.
- The agenda builder: `recused` shows item 6 as the app shows it to a secretary who declared an interest (no handle, no menu).
- An action as a draft: "Draft action", the dashed Draft pill, Send to the owner, Edit and Discard the draft for officers; the owner and members get "This action is not there, or it is not yours to see."
- The committee type: an uploaded minutes template with "Problems to fix in Word before the version is submitted" and "Worth changing".
- The committee page's meeting row menus open the meeting's own dialogs (Edit settings, Reschedule, Start, Cancel; for the draft MCC 13/2026, Change the date and time, Schedule, Discard).
- Design rules section 11: committees, meetings and minutes (who is looking, colour never alone, the meeting page reads like paper, numbers as sentences, records keep their history, dialogs and sheets).

## Board corrections at the close (redesign E09 T13)

The committee pages were built in redesign E09 (`docs/plan/web-redesign/epic-09-committee-pages/`, design §8). Where the build found the boards wrong, the boards were corrected (`tools/e09_close.py`, a one-time edit) or the difference is recorded here.

- **E09-D1, long forms as side sheets** (decision 4; Rules §11): on desktop a 560px sheet at the inline end, full height; on phones a tall bottom sheet. Redrawn on `Committee` (Add member, Edit membership, Edit, Clone, Cover sheet, Schedule a meeting, New action, Edit settings, Reschedule, Change the date and time), `Committees` (New committee), `Paper` (Cover sheet), `Meeting` (Edit settings, Reschedule, Change the date and time, Declare an interest, Your declaration, Record a declaration, Correct an entry, New action, Correct the decision), `Action` (Post an update, Mark as done, Record an update, Edit), `Minutes` (Ask someone else, Propose a correction) and `Agenda` (the item's Details, Papers and Who can see this), with their phone boards. Short forms stay centred (460px; 560px for lists such as the decision's History).
- **E09-D2, 44px in the room:** the meeting and minutes boards' buttons are 44px (the app's `size="room"`), as are the viewer's Back and every pill on the committee phone boards (`AgendaPhone`'s tabs were 36px). The agenda builder on desktop keeps the kit's sizes; it is a secretary's desk page, not used in the room. Retired on 2026-12-17 (the owner: the meeting page's buttons and text were too large beside the other pages; the `Meeting` boards redrawn): the meeting page, its tabs, sheets and dialogs, and the decisions, minutes and resolutions dialogs take the kit's sizes (14px text, 32px buttons, quiet buttons 28px, at least 24px), 44px on phones and touch screens. The phone toolbars keep `size="room"` for their 16px text.
- **E09-D3, the viewer:** one named Back per use, no ✕, Back on the template preview, no DRAFT on it (above).
- **E09-D4:** on the committee's History tab the chair's row has a ⋯ menu for administrators only (the app's `canActOn`); a secretary has none, as on Members.
- **E09-D5, a paper:** "Back to Management Credit Committee" for its officers and "Back to Committees" for the author, above the title; the triage buttons were already above the details.
- **E09-D6, My committees:** a former committee's card shows only the person's own membership; the chair, secretary and size line is gone.
- **E09-D7, who sees what on a committee's page** (noted, not redrawn; the `viewer` tweak has member, secretary and administrator only): Resolutions also for forum.read and forums.manage, not only officers; Submissions read-only for the chair, without the Triage menus; "Open the committee type" for forum.types.manage or forum.types.approve; the Actions tab's Export where the server says `can.export`.
- **E09-D8, circulating without the chair's review:** not refused. When no chair or vice-chair can review (a declared interest, or none), the secretary gets "Circulate without a review?" with a reason (`Minutes`, `dialog` tweak `circulateNoReview`).
- **E09-D9, the decisions register:** "By outcome" counts outcome kinds, as the Outcome filter: Approved (3), Approved with conditions (2), Noted (1).
- **E09-D10, Correct the decision:** a side sheet with every field the decision form has (outcome, resolution, conditions, valid until, the vote, dissent and abstentions, "Check the quorum again at the time the item was taken", the reason), not only outcome, resolution and reason. History is a 560px dialog (decision 5).
- **E09-D11, the declarations register:** Search applies the filters, "Show more" (not "Load more"), and Export to Excel is shown to a refused reader too, disabled, as the app does.
- **E09-D12, attendance per member:** Kamal Hasan "5 (to 31 May)" and Karim Reza "6 (to 30 Jun)", from their seats' end dates (`seatTo`; decision 11); "(from … to …)" when both fall inside the period.
- **E09-D13, E09-D14, E07 D8:** the committee type list and editor (above).
- **E09-D15:** "(from the next release: conflicts of interest)" is gone from the agenda item's "Who can see this", on the boards and in the app.
- **E09-D16:** the Management Credit Committee's row on `Committees` says "2 terms end soon or have ended".
- **E09-D17:** the analytics detail's "All committee analytics →" was right; the app now uses the board's words.
- **`AgendaPhone`:** no drag handles on rows or the tray: every drag is a menu command (Move up, Move down, Move to section…, Make a sub-item…, Move to position…, Add to agenda), the ⋯ menus are bottom sheets "Actions for …", and a row's time is under its facts.
- Also as built and not redrawn: the meeting page's reading size is 17px on desktop, 16px on phones (decision 7); a schedule that fails after the draft is saved opens the draft meeting's page with the refusal there, not a toast (decision 8); the attendance register is one card per person on phones with one-press buttons; the declarations register's phone rows are cards titled "{member} · {state}".

## Improvements designed after the committee pages

- A secretary's card on Home (IMPROVEMENTS 58): Home's `viewer` tweak gains `secretary` (Nasrin Akter, secretary of the Management Credit Committee). "Your committee work" lists, per committee the person runs, only what waits for them, each line linking to the page where it is done: papers waiting for triage, changes not published on the next agenda, suggestions on draft minutes to answer, invitations not delivered, actions to verify (and, when they exist, late papers waiting for the chair, draft actions not sent, minutes to circulate). It sits under Needs your decision; she sees no Your unit card and no Dashboard. API: one "my committee work" endpoint summarising counts the committee pages already have.
- Show the impact before publishing (IMPROVEMENTS 33), for committee types: the version panel says which committees use the type and gives the impact in one line ("Impact: 4 committees from their next meeting · 1 warning", with "See the impact"); the Changes tab opens with "Who this affects": each committee, its next meeting, its new papers deadline and whether it stays quorate under the new rule, a warning when some would not, and the other effects (open actions that will need evidence, the new outcome). The list of committee types gains a Committees column (IMPROVEMENTS 56). API: an impact endpoint for a draft version (committees, next meetings, deadlines, quorum check, open actions affected).
- IMPROVEMENTS 48 was checked against the code: not a bug; only the field name `plannedEndsAt` misleads.
