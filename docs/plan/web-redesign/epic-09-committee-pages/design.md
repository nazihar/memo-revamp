# E09 Committee pages — design

## 1. Goal
Bring the committee pages to the boards on the Committees canvas page (`docs/design/web-ui/canvas/project/*.dc.html`, desktop and phone: Committees, Committee, Paper, MyCommittees, MyMeetings, Meeting, Agenda, Minutes, MinutesEdit, Resolution, Decisions, Declarations, ActionReport, Action, CommitteeAnalytics, CommitteeAnalyticsDetail, CommitteeAttendance, CommitteeAttendanceMember, CommitteeTypes, CommitteeType, DocViewer) and to Rules §11 (committees, meetings and minutes) and §9 (the type editor's admin patterns).

The boards were drawn from these pages, so most of E09 is layout, phone patterns and the dialog-or-sheet convention. Four things hold for every page:
- **Three behaviour changes** (overview §3): one document viewer (§5); Correct and History of a decision in a side sheet and a dialog (§4.4); "Next meeting" on My committees, from `GET /me/meetings` (already built; §4.1).
- **Who sees what is the server's** (Rules §11 "Who is looking"): officers' tools are absent for others, not dimmed. Where a board shows a tool to a different role than the app, the app's rule stays (§8).
- **Refusals stay where the action was** (Rules §6): in the dialog's "Not done" alert, or on the page. No committee page toasts a refusal.
- **API first** (the owner's rule, 2026-12-05): the one contract change is T2 (§6), landed before the screens that read it. No screen task changes `contracts/openapi.json` or the generated client.

## 2. What exists and what replaces it
| Today | After E09 |
|---|---|
| Three PDF wrappers (`PaperViewer`, `CopyViewer`, `FilePreviewDialog` for the template) on `PdfViewer`, one page at a time | `DocViewer`: one full-window viewer for papers, minutes copies, the record and the template preview, continuous pages with zoom (§5). `PdfViewer` and `FilePreviewDialog` stay for the memo pages |
| Correct swaps the decision for the form in place; History expands inline | Correct the decision in a side sheet; History in a 560 px dialog (§4.4) |
| Long forms split between centred dialogs and side sheets | One rule (§3.2): a side sheet for long forms, a centred dialog for short ones, a bottom sheet on phones either way |
| Attendance and invitations as wide tables in a scroller on phones | One card per person on phones (§4.3) |
| The committee type editor with its own version panel, toasts and inline remark | `VersionedEditor`, `ChangesTable` and read-only mode from E07's admin kit; the list on `AdminList` (§4.8) |
| Analytics tables in a scroller on phones | Card lists per measure on phones; bars in `--series-1` (§4.7) |
| Back links under the title, hand-made | `staticData.back` or `BackLink` above the title (E03), on every committee page |
| The meeting page at 16–18 px | One reading column at 17 px (§3.1), 44 px buttons as today |

## 3. Shared parts (T1)
Small additions to the kit that several screen tasks need, landed first so that no two screen tasks edit `components/`.

### 3.1 The room's reading size
- A `text-room` utility (17 / 26 px) in `styles/index.css`, from Rules §11 ("one column in larger type, 17 px on desktop"); phones keep 16 px. Used by the meeting page's column (T5), the attendance and decisions panels (T6, T7) and the minutes page (T9).
- Buttons stay `size="room"` (44 px) on the meeting, minutes and attendance pages (research Q6). The boards' 32 px drawings are corrected (§8, E09-D2).

### 3.2 Dialog or sheet
Rules §11: short forms are centred dialogs, long ones side sheets on desktop and tall bottom sheets on phones (`FormDialog side`). **Long** means a file upload, a rich remark, or more than four fields:

| Side sheet | Centred dialog |
|---|---|
| New committee, Edit, Clone; Add member, Edit membership; Cover sheet; Schedule a meeting; Edit settings, Change the date and time, Reschedule; the agenda item; My declaration, Record a declaration; Correct the decision; New action, Edit action, Post an update, Mark as done, Record an update (on behalf); Ask others, Propose a correction (minutes) | Renew term, Change role, End membership, Withdraw, Dissolve; Accept, Defer, Return, Decline, Refer; Set the starting resolution number; Cancel, Start, Mark as held; the chair's ruling; Withdraw a declaration; Mark everyone who said yes as present; Verify, Change the owner, Ask for a new date, Cancel an action; the minutes' short confirmations; History of a decision (`size="list"`) |

### 3.3 Kit changes
- **`ResponsiveMenu` with a text trigger** (`components/ui/responsive-menu.tsx`): "Triage ▾" on a paper's row, a bottom sheet titled "Triage {reference}" on phones. Today it takes an icon trigger only.
- **`DataTable` phone lines** (`components/page/DataTable`): a column may say it joins a combined phone line (`phone: { line: n }`), so "ALCO · Management committee" and "Chair: X · 9 members" read as two lines on a card without new desktop columns.
- **`e2e/smoke/committee-pages.spec.ts`**: created with the shared helpers (sign in as the MCC secretary, a member, the chair, an administrator; `at(width)`; axe and the CSP fixture) and one block per page, appended by each screen task.
- **Gallery:** the patterns page gains a "Committee room" row (room text, the action pill, the quorum line, a side sheet and its phone bottom sheet), so the visual job sees the shared look once.

## 4. The pages
Each task owns its pages' files (§11). Every list uses `DataTable` with Show more; every form is a `FormDialog form` with refusals inside; every destructive confirmation says what happens and names the thing; phones follow the `*Phone` boards.

### 4.1 Committees, a committee, a paper, My committees (T4; E09-a)
- **Committees** (`forums/ForumsPage`): the table as today; on phones cards with the status badge, "{code} · {type}", "Chair: {name} · {n} members" and the term warning. New committee as a side sheet.
- **A committee** (`ForumPage`): name, code and status; type, classification, reporting line, secretaries; "Decisions of this committee". Header actions by role (Add member for the secretary and administrators; Clone, Edit, Dissolve for administrators) with the page ⋯ as `ResponsiveMenu`. Tabs in the app's order and by the app's rules (§8 E09-D7), pills on phones, kept in `?tab=`.
  - Members: rows and phone cards ("Chair · votes", "Member · votes · alternate {name}", attributes when the type has any); the row menu by `canActOn`.
  - Meetings: Upcoming, Past, Cancelled as segmented tabs; the meeting row menus open the meeting's own dialogs (`MeetingMenu`, owned by T5, used as is); Schedule a meeting.
  - Submissions: Waiting, Accepted, Deferred, Closed with counts; flags; the Triage menu (§3.3); the phone lines "From {name} · waiting {n} days".
  - Resolutions (`resolutions/ResolutionsTab`), Actions (`actions/officer/Tracker`), History, Policy: restyled; phone cards.
- **Refer** (Submissions, the paper): the committee picker reads the refer targets (E09-a, §6) instead of `GET /forums`, so a secretary can refer to any active committee they are cleared for.
- **A paper** (`SubmissionPage`): committee, status and memo; the triage buttons under the title, before the details (E09-D5); the cover sheet as details; the timeline with "Next: …"; "Accepted for the meeting of {date}" from `meetingDate ?? targetDate`.
- **My committees** (`MyForumsPage`): one card per membership with the next meeting; "Next meeting" skips drafts; a former committee's card shows only the person's own membership (E09-D6).

### 4.2 The meeting page and My meetings (T5)
- **One reading column** (`MeetingPage`), up to 1000 px, `text-room`: the date and times in the meeting's zone (with "Your time" when it differs), how and where (Join the meeting only for online and hybrid; "The place and the link are shown to the people attending." for others), then exactly one of Will you attend? / At the meeting / Add to my calendar, then "Declarations of interest", then the agenda as the reader may see it, then "About this meeting" (kind, classification, guests).
- **The agenda as read** (`page/MeetingAgenda`, `AgendaView`, `WhatChanged`): the revision picker, "{n} changes since you last looked", papers as buttons that open `DocViewer` (T3), "— papers restricted", consent items with "Ask to discuss this item", the decision under an item once held.
- **Will you attend** (`replies/WillYouAttend`, `CardReply`, `ApologiesDialog`): answered, asking, "for the old time" after a move.
- **My declarations** (`declarations/MyDeclarationSheet`, `DeclareSheet`, `DeclarationsPanel`, `ItemDeclaration`).
- **Officers:** the ⋯ menu by state (`MeetingDialogs`: draft, scheduled, in progress), the frame of the tabs (Agenda; Attendance and Decisions from the start, opening on Attendance while the meeting runs; Invitations and replies once scheduled; Declarations), the live quorum banner's place above the tabs. The tab panels are T6 and T7.
- **My meetings** (`MyMeetings`): Minutes to read, Coming up, Recent; Home's `MyMeetingsCard` keeps its export (E04).

### 4.3 Attendance, invitations and the quorum (T6)
- **Attendance** (`attendance/AttendancePanel`): "Now: item {n}", the counts, members with alternates under their member, one-press arrivals and departures while the meeting runs, a ⋯ menu for the rest, struck-through entries with their correction and reason once held. "Declared an interest in item {n}" from the meeting's declaration register (research, "Not gaps"). On phones one card per person, no table.
- **Quorum:** the banner (met, or lost with the unmet condition and "No decision can be recorded until quorum is restored"; "since {time} (during item {n})"), Quorum by item, the override.
- **Invitations and replies** (`replies/InvitationsPanel`, `RecordDialog`, `ResendDialog`, `attendance/ForecastLines`): counts, the forecast, each person's reply, how it came and the invitation's delivery; Mark everyone who said yes as present. Phone cards.

### 4.4 Decisions, declarations and actions at the meeting (T7)
- **Decisions** (`decisions/DecisionsPanel`, `DecisionForm`, `History`, `NotesBox`, `ConsentDialog`): the items with their state, the item's panel with its quorum, the decision form, the secretaries' notes for the minutes. **Correct the decision** opens `DecisionForm` in a side sheet with every field as today (the time, the "send back to draft" choice), not the board's three (E09-D10). **History** opens a `size="list"` dialog. Refer as an outcome reads the refer targets (E09-a).
- **Declarations, officers** (`declarations/OfficerDeclarations`, `RulingDialog`, `RecordSheet`, `ReviewSheet`, `LateRequests`): the register of the meeting, the chair's ruling, Record the chair's decision, Record a declaration, Withdraw, the chair's late papers; a secretary who declared an interest sees that another secretary records it.
- **Actions from the meeting** (`actions/officer/MeetingActions`): drafts with Edit, "Send the {n} drafts to their owners" once held, "Add an action for the meeting", "Actions from this item" and "Make this an action". The new action form is `ActionForm` (T10's file, used as is).

### 4.5 The agenda builder (T8)
`meetings/agenda/*` except `TemplateTab`: the status box (papers due, the chair's agreement, unpublished changes), the chair's comments, late papers waiting for the chair, Preview as, sections with badges and times, items with number, purpose, memo, presenters, papers, lateness and restriction, a ⋯ menu on each (every drag is also a command), the total against the planned end, "Publish revision {n}" with what changed and a note, the standard agenda or a copy of an earlier meeting. A recused secretary's item has no handle and no menu. The stale "(from the next release: conflicts of interest)" goes (overview §3). Phones: one column, menus as bottom sheets, no drag.

### 4.6 Minutes, resolution, registers and actions (T9, T10, T11)
- **Minutes** (T9, `features/minutes/*`): "Back to the meeting" above the title; the steps; the secretary's panel by stage; comments with Adopt and Do not adopt; the chair's review and approval cards; the reader's card; the approved record with fingerprint, stamp, Check and corrections. A refused reader keeps the title and stage with "This copy is not available to you." under them. Read buttons open `DocViewer` through `CopyViewer`'s props (T3 keeps them). The editor page (`MinutesEditorPage`) keeps "← Back to the minutes" in view on phones too.
- **Resolution** (T11, `resolutions/ResolutionPage`): number and state, the meeting line, the outcome in capitals, text, conditions, validity, the memo, the minutes' state, certified extracts for secretaries. A recused reader gets what the server sends (`full`).
- **Decisions register** (T11, `decision-register/*`): as today, with Export in the page header; the "By outcome" facet keeps the outcome kinds (E09-D9); chips, sorts, By year and the number check stay.
- **Declarations register** (T11, `meetings/declarations/RegisterPage`): phone cards titled "{member} · {state}" with the meeting and item line; Search and Show more stay (E09-D11).
- **An action and the action taken report** (T10, `features/actions/*`): "What you can do" as a visible heading; the owner's buttons; the officers' section ("Change the date" stays where `can.changeDue` puts it); follow-up memos; the timeline; the draft state ("Draft action", the dashed pill, Send to the owner, Edit, Discard the draft). Post an update, Mark as done and Record an update become side sheets (§3.2). The report: the built-on line, the revision, numbered sections with the colour in words, the latest update, follow-up memos, Close what the committee agreed, the held-back line, the key.

### 4.7 Committee analytics (T11)
`features/analytics/*`: the sentence first, the table, then one-series horizontal bars with the value past the bar's end, in `--series-1` on a light track (the `.memo-bar` rule moves off `--chart-1`). The committee select keeps the app's rule (overview D12). Detail: "All committee analytics" at the top. Attendance: the rate's bar after the value as the board; "(from {date})" and **"(to {date})"** from `seatFrom` and `seatTo` (E09-D12). On phones every table becomes a card list (the measure, Value, Detail), bars kept on the overview and detail; sections keep `figure` semantics (`meeting-analytics.spec` reads them). `features/dashboard/Figure.tsx` (E06's dashboard) is not changed; the phone cards are analytics' own.

### 4.8 Committee types and the editor (T12)
- **List** (`forum-types/ForumTypesPage`) on `AdminList`, as memo types (E07 T5): tabs All / In use / Switched off with counts, the filter by name or code, rows with name, code, published version ("Not yet"), the open version (amber in review, with its submitter) and status; the row menu (Open; Switch off, or Switch on); `AdminEmpty` and "No committee type matches." (E09-D13). No Committees column (E11).
- **Switch off** asks first (`SwitchOffDialog`, as memo types): "Switch off {name}?", "New committees cannot use this type. Those that do keep working.", Keep / Switch off (IMPROVEMENTS 57; log/plan.md decision 6).
- **Editor** (`ForumTypePage`) on `VersionedEditor`: the picker ("Version 4 · Draft"), the state's line, the sent-back remark, the read-only note, the sticky bar, Send back and Approve and publish as dialogs (approve through the shell's step-up), "Fix these before saving:" with the tabs' labels (E07 D8; research Q5). The notes line: "Changes apply to every committee of this type from its next meeting." A version in review opens on Changes for every viewer (as memo types).
- **Tabs** (segmented, pills on phones): Policy, Quorum, Outcomes, Terms, Agenda (`meetings/agenda/TemplateTab`), Meetings, Minutes, Actions, Changes with `TabCount`. Read-only through `ReadOnlyFieldset`, `useEditable` for Base UI controls, `EditOnly` for add, move and remove; Try it, the template Preview, List of tags and Open in the builder stay usable. `TemplateTab`'s separate read-only summary becomes the greyed form; on phones one ⋯ menu per section or item.
- **Changes** on `ChangesTable`: against the published version for a draft or a version in review, against the version before for a published or retired one. No `aside` ("Who this affects" is E11).
- **The template**: upload only on a saved draft (the shell's `dirty`); problems, warnings and refusals as today; the version query refreshed after an upload so the next Save's If-Match is current. **Preview** opens `DocViewer` (§5), enabled while there are problems, with the 422 inside the viewer.

## 5. The document viewer (T3)
`web/src/components/doc-viewer/` (`DocViewer.tsx`, `use-pdf-document.ts`, `doc-viewer-messages.ts`), lazy with PDF.js; R7 in `research.md`.
- **Frame:** a full-window `Dialog size="full"`; the top bar holds one exit, Back with the use's words ("Back to the agenda", "Back to the minutes", "Back to the committee type" for the template), the title, "{n} / {m}" (a live region announcing changes only on request), zoom −, Fit width and + on desktop. 44 px targets on phones. Focus goes to the page column and returns to the opener (the paper's button, the Read button).
- **Pages:** a scrolling column on `--muted`; canvases rendered near the viewport at `devicePixelRatio`, released when far; the text layer if T3 proves it under the CSP, else `role="img"` "Page {n} of {m}". Keys: PageUp, PageDown, Home, End, +, −, 0 (fit), Escape (Back).
- **Uses** (`use`: `paper` | `copy` | `record` | `template`), each with its own words for opening, being made, not available and failing:

  | Use | Bytes | Being made | Not available |
  |---|---|---|---|
  | A paper | `GET /meetings/{m}/papers/{p}/content?revision=&kind=PDF` (range; `?paper=` in the address as today) | 409 `PAPER_NOT_READY`: the sentence, and Try again | 403, 404 |
  | A reader's copy, an officer's preview as | `GET …/minutes/document`, `…/minutes/preview?as=` (range; DRAFT stamped by the server) | 202 with `Retry-After`: "opens by itself", polled (at most every 30 s) | 403, 404 |
  | The record | `GET …/minutes/record?version=` (range) | 409 `RECORD_PENDING`, polled; `RECORD_FAILED` with the officer's words | 403, 404 |
  | The template preview | `POST …/minutes-template/preview` then `GET /files/{f}/versions/{v}/renditions/pdf` | polls `getFileVersionRenditions` until the PDF is ready | 403, 404; 422 `TEMPLATE_PROBLEMS` inside the viewer |

- **What moves:** `meetings/page/PaperViewer` and `minutes/CopyViewer` become thin wrappers that keep their props, so the meeting page (T5) and the minutes page (T9) need no change to open it; `meetings/page/closable.ts` stays shared. The template preview moves in T12. `PdfViewer` and `FilePreviewDialog` are not changed.
- **No download, no print** in the viewer. The meeting's agenda keeps its own Print.

## 6. API changes (T2), all expand-only
| # | Change | Endpoint / view | Who may call | Audit |
|---|---|---|---|---|
| E09-a | Refer targets | `GET /api/v1/forums/{forumId}/refer-targets` → `ReferTargetView[] {id, name, code}`: the active committees other than `forumId` whose classification the caller is cleared for (`ForumAccess.cleared`), sorted by name. One query over `forum` (tens of rows), reusing what `ForumEscalationTargets.list()` reads | Whoever may triage the committee's papers or record its decisions: `forums.manage`, or a secretary of `forumId` (the rule of `SubmissionSupport.triageable`). Others 403; a committee the caller may not see 404, as `GET /forums/{id}` | None (a read) |

- **The write is unchanged:** `refer` and the meeting decision's refer still check the target is active and not the same committee (`SubmissionTriage.referred`). Nothing else on the server changes.
- **Tenancy and RLS:** no new table; the read runs in `readInTenant`. **Migrations:** none.
- **Authorisation:** a new matrix `backend/src/test/resources/authz/r-e09-committees.yaml` (the secretary of MCC 200, a secretary of another committee 403, a member 403, `forums.manage` 200, another tenant's committee 404).
- **Contract:** regenerated with `./gradlew updateContract` and `pnpm --filter web generate:api`; no screen reads it until T4 and T7.

## 7. Performance budget
| What | Budget | Volumes | How |
|---|---|---|---|
| `GET /forums/{id}/refer-targets` | p95 ≤ 50 ms | 200 committees | One indexed read of `forum` by tenant; clearance compared in memory |
| `DocViewer`, a paper | First page painted ≤ 1 s after the first range response on dev; scrolling at 60 fps on a 100-page, 20 MB paper; at most about eight canvases alive | Papers up to the upload limit | Range loading without auto-fetch; render near the viewport only; `MemberPaperResponse.pages` for the placeholders' count before PDF.js knows it |
| The committee pages | First route unchanged (NFR P5 ≤ 250 KB gzip); each committee route's chunk recorded in the close's log; the viewer chunk lazy | — | No new catalogue part; `meetings.*` additions measured (also on Home) |
| The meeting page while it runs | No more polling than today | — | The live views keep their intervals |

## 8. Design defects (fixed in the boards or NOTES at the close, T13; recorded in the log)
Numbered for this epic. Overview D11 (long forms as side sheets) and D12 (the analytics select) apply as written; E07 D8 (the version bar's form) applies to `CommitteeType`.

| # | Where | Problem | Fix |
|---|---|---|---|
| E09-D1 | Every committee board | Every form drawn as a centred 460 or 560 px dialog | §3.2: side sheets for long forms (overview D11) |
| E09-D2 | `Meeting`, `Minutes`, `Agenda`, `DocViewer` | Buttons drawn at 32–36 px, pills at 36 px on phones | 44 px (`size="room"`), as Rules §11 and `smallTargets` |
| E09-D3 | `DocViewer` | Back and ✕ on every use; no Back on the template; DRAFT on the template preview | One named Back per use; no stamp on the template preview (research Q4) |
| E09-D4 | `Committee` (History) | A ⋯ menu for the secretary on the chair's row | The app's `canActOn`: the administrator only |
| E09-D5 | `Paper` | Back link "All papers of the committee", none for the author | The app's "Back to {committee}" / "Back to Committees", above the title; the triage buttons above the details as drawn |
| E09-D6 | `MyCommittees` | A former committee's card shows chair, secretary and size, beside "only your own membership is shown" | The line removed |
| E09-D7 | `Committee` | Resolutions and Submissions for officers only; "Open the committee type" for administrators; Export for everyone | The app's rules (Resolutions also for `forum.read` / `forums.manage`, Submissions read-only for the chair, the type link for `forum.types.*`, Export by `can.export`) |
| E09-D8 | `Minutes` | Circulating without the chair's review is refused | The app's "Circulate without a review?" with a reason |
| E09-D9 | `Decisions` | The "By outcome" facet counts type labels ("Sanctioned", "Approved") | Outcome kinds, as the Outcome filter |
| E09-D10 | `Meeting` (Correct the decision) | Only outcome, resolution and reason | Every field, as the app (§4.4) |
| E09-D11 | `Declarations` | "Load more"; no Search button; Export hidden from a refused member | Show more; Search kept; Export follows the app |
| E09-D12 | `CommitteeAttendance` | Kamal Hasan's 5 expected meetings without a seat date; Karim Reza without "(to 30 Jun)" | Sample fixed; "(to {date})" shown from `seatTo` |
| E09-D13 | `CommitteeTypes` | No tabs, filter, row menu or footer, against Rules §9 "Admin lists" | `AdminList` as memo types |
| E09-D14 | `CommitteeType` | "v4 · Draft", "Published: v3", the inline remark, New draft in the header and from a retired version | The kit's form (E07 D8) |
| E09-D15 | `Agenda` | The stale "(from the next release: conflicts of interest)" | Removed from the board and the catalogue (overview §3) |
| E09-D16 | `Committee` (sample) | One term warning where the sample has two ending terms | "2 terms end soon or have ended" |
| E09-D17 | `CommitteeAnalyticsDetail` vs the app | "All committee analytics →" vs "Back to Committee analytics" | The board's words (`amt.toOverview`) |

## 9. What the boards leave out, kept
- **Committee:** the dissolved state; "Secretary: none yet"; a vacant position seat; "Quorum on {date}"; "Ends today"; open-ended terms; member attributes; the consecutive-terms warning; "Show earlier meetings"; the viewer's own times; the chair's read-only Submissions; the for-information leads in triage; Accept-and-place's states; the partial-failure messages of Schedule (shown on the new draft's page, not as a toast: log/plan.md decision 8).
- **Meeting:** "Your times", Remove guest, "Stepped out for this item", "Changed to in person", the decision time, defer and refer targets, ratification and drift lines, `recordFailedOfficer`, the officer's "preview as a reader", the record's versions, the agenda's Print, `?paper=` with focus back on the paper.
- **Agenda builder:** break and sub-item rules, the copy report.
- **Minutes:** Make the draft, the progress lines, undecided items, the structure banner with Restore item, "Circulate without a review?", approval at the next meeting, the record's versions and Retry, the chair's decision on a correction.
- **Resolution, registers:** the extract refusal reasons; the register's chips, Reset, Best match and Number order, By year, the number check, the restricted-filters note; the declarations register's "choose another committee" and correction lines.
- **Actions:** CORRECTIONS and MORE sections of the report; overdue in working days, the override words, the recused note, the originally-due line, reopen count, warnings for the secretaries, "Take away the colour set by hand".
- **Analytics:** the 404 and 422 states, `aria-sort`, the section anchors, the empty sentences, "Owner (holder)".
- **Committee types:** Switch on, the switched-off line, the 412 reload, "The file was refused", tags with Copy, deprecated-tag notes, the number clamps.

## 10. Tests and guards
- **Component:** each page's states (empty, loading, failed, refused, read-only, by role), its dialogs' validation and refusals inside, focus to the first error, axe on each; `DocViewer` (each use's four states, polling with `Retry-After`, zoom, keys, focus return, page tracking) with PDF.js mocked at `getDocument`; the kit additions (§3.3).
- **Backend:** `ReferTargetsIT` (active only, the same committee left out, clearance, a dissolved committee, a second tenant), `authz/r-e09-committees.yaml`, `OpenApiContractTest`.
- **E2E:** `committee-pages.spec.ts` (new, T1; each page at 1280 and 390 px with axe and the CSP fixture, by role); the existing journeys updated where labels or structure move: `committee-cycle`, `committee-escalation`, `committee-actions`, `action-items`, `meeting-page`, `meeting-agenda`, `meeting-attendance`, `meeting-decisions`, `meeting-replies`, `meeting-analytics`, `minutes-approval`, `declarations`, `home` (My meetings), `shell` (account menu); `admin-pages.spec.ts` gains the committee types block (shared with E07).
- **Visual:** `e2e/visual/minutes.spec.ts` and `actions.spec.ts` re-rendered, and a new `e2e/visual/committees.spec.ts` (the committee page, the meeting page for a member and a secretary, the decisions register, the analytics overview, the type editor; desktop and phone, light and dark, English and Arabic) at T13 (mode `all`). The nightly visual job fails on those pages until then.

## 11. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `components/ui/responsive-menu.tsx`, `components/page/DataTable.tsx`, `styles/index.css` (`text-room`) | T1 owns; T11 changes only the `.memo-bar` colour | A change a screen needs goes in that task's PR with a kit test; no restructuring |
| `components/doc-viewer/*` | T3 owns; T12 opens it for the template | — |
| `components/admin/*` (E07) | T12 uses | Changes only with a kit test, merged after E07's open branches (T3/T8 change `VersionedEditor`, T10 adds `SaveBar`) |
| `meetings/page/PaperViewer.tsx`, `minutes/CopyViewer.tsx`, `meetings/page/closable.ts` | T3 | Props kept, so T5 and T9 do not touch them |
| `meetings/MeetingPage.tsx`, `meetings/MeetingDialogs.tsx`, `meetings/shared.ts` | T5 | T4 (MeetingsTab) and T6, T7 (tab panels) use them as they are; a needed prop is one line |
| `meetings/MyMeetings.tsx` | T5 | Keeps `MyMeetingsCard` and `NextMeeting` exports (Home, E04; My committees, T4) |
| `meetings/messages.ts` (also loads on Home) | T5 owns; T4, T6 append | Append under own prefixes; record core and Home sizes |
| `meetings/replies/messages.ts` | T5 (Will you attend), T6 (invitations) | Append |
| `meetings/declarations/messages.ts`, `officer-messages.ts`, `officers.ts` | T5 (member's), T7 (officers'), T11 (the register) | Append; `officers.ts` also read by `AgendaList` (T8): keep its exports |
| `meetings/agenda/TemplateTab.tsx`, `template-messages.ts` | T12 | T8 does not touch them |
| `forums/*` | T4 | `papers.ts`, `papers-messages.ts`, `papers-decision-messages.ts`, `PaperTimeline.tsx` keep their exports (E05's memo page); `submissions.ts` `triageRefusal` (T8's `PlaceOnAgenda`) and `MemberSheet` `FieldPicker` keep theirs |
| `forum-types/messages.ts`, `labels.ts`, `quorum-words.ts`, `settings.ts` | T12 | `forums/PolicyTab` and `MembersTab` (T4) read them: keep the keys they use |
| `actions/officer/ActionForm.tsx`, `actions/officer/messages.ts`, `actions/messages.ts`, `RagBadge.tsx` | T10 | T4 (Tracker) and T7 (MeetingActions) use them; `actions/messages.ts` and `RagBadge` are read by the Inbox (E04): keep the keys and exports |
| `actions/officer/MeetingActions.tsx` | T7 | — |
| `minutes/MinutesCard.tsx`, `MinutesToRead.tsx` | T9 | Shown by T5's pages unchanged |
| `decisions/*` | T7 | `MemberDecisions` (the decision under an item) is read by T5's agenda view: keep its props |
| `resolutions/ResolutionsTab.tsx`, `register.ts` | T4 | `ResolutionPage.tsx` and `messages.ts` are T11's; append |
| `decision-register/links.tsx` | T11 | Read by `ForumPage` (T4): keep exports |
| `contracts/openapi.json`, `web/src/api/generated/**` | **T2 only** | Never hand-merged: after merging `master`, regenerate |
| `backend/src/test/resources/authz/r-e09-committees.yaml` | T2 | — |
| `e2e/cycle.ts` | T4 (`acceptPaper`, `scheduleNowAndPlace`), T6, T7, T9, T10 (their helpers) | Each edits its own helpers |
| `e2e/smoke/committee-pages.spec.ts` | T1 creates; T4–T12 append | Append, don't reorder |
| `e2e/smoke/committee-cycle.spec.ts` | the task that moves a leg's labels | Edit only that leg |
| `e2e/smoke/admin-pages.spec.ts` | T12 (with E07's tasks) | Append |
| `i18n/messages/en.json`, `ar.json` (and the pseudo-locales) | all web tasks | `pnpm --filter web i18n` after merging; `ar.json` by unioning keys |
| `e2e/visual/*` and baselines, `docs/design/web-ui/**` | T13 only | — |
| This folder's `log/` | all | One file per task (`log/TNN.md`) |
