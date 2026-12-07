# Web redesign demo — a tour of "Memo & Meetings" on dev

A tour of the redesigned web app for someone who has not seen it, on dev (`https://dev.memo-revamp.naziharitsolution.com`; the operator console at `https://admin.dev.memo-revamp.naziharitsolution.com`). About 20 minutes, by role. It shows how the pages look and behave now; what each feature does is in the phase demos (`../../phase-3-memo-efile/demo.md`, `../../phase-4-forums-meetings/demo.md`).

## Before you start
- **Sign-in.** Every demo account uses one password and one authenticator secret (`MEMO_DEMO_PASSWORD`, `MEMO_DEMO_TOTP_SECRET`). Neither is in the repository. On dev they are in `/opt/memo/dev/.env` on the dev VM, and the VM's administrator gives them to you. Add the secret to an authenticator app once; it gives the 6-digit codes.
- **Windows.** Use two private browser windows, so you can be two people at once. A desktop window at least 1400 px wide shows the reading pane. For the phone parts, use a phone, or the browser's device mode at about 390 px.
- **Data.** Dev keeps its data and the demo seeders only fill gaps, so some lists differ from a fresh seed; journey runs leave memos and meetings whose titles start with "E2E". The Phase 4 demo's §10 lists what differs on dev.
- If a page looks wrong, `../../phase-4-forums-meetings/demo.md` §11 says where to look.

| Account | Role in this tour |
|---|---|
| `head.credit@demo.example` (Demo Head of Credit) | An approver with tasks waiting, the head of a unit, vice-chair of the Management Credit Committee (MCC) |
| `user@demo.example` (Demo User) | A credit officer who raises memos |
| `admin@demo.example`, `reviewer@demo.example` | Two organisation administrators: one changes, the other reviews |
| `secretary@demo.example` (Demo Company Secretary) | The secretary of every demo committee |
| `director@demo.example` (Demo Director) | The managing director; chair of the MCC |
| Your own operator account | The operator console (operators are not demo accounts) |

## 1. The frame (2 minutes) — `head.credit@`
1. Sign in: password, then the 6-digit code. The sign-in page has the language and the theme at the top right.
2. **Home** opens. Point out the frame every page shares:
   - the **sidebar** on the left: it collapses to icons with the button at the top left, and on a narrow screen it becomes a drawer;
   - the **top bar**: "Search memos…" (or ⌘K / Ctrl K), the **bell** (a panel of the five latest notifications on desktop, the Notifications page on a phone) and the **account menu** (your name);
   - the account menu holds Language (English, العربية) and Theme (Light, Dark, System), My security, Notification settings, My committees and My meetings.
3. Switch to Arabic and to Dark in the account menu: the whole page turns right to left and dark at once. Switch back.

## 2. Home and the Inbox (5 minutes) — `head.credit@`
1. **Home:** At a glance (open tasks, overdue, due this week, with the age of the oldest), **Needs your decision** (the five most urgent tasks, with Approve or Recommend in words), Your memos, **Your unit** (for heads of a unit: waiting, overdue, the most overdue person; it links to the dashboard), My meetings and My committees, the latest notifications and saved searches.
2. The sidebar's **Inbox** has a badge with the number of open tasks. Open it.
3. **My tasks** is a table, most urgent first. Show the toolbar: the filter box, Memo type, Due and the sort. A blue dot and a heavier subject mean something changed since you last opened that memo ("Unread").
4. The other tabs: My actions (committee actions), Drafts, Sent, Closed, Watching, and Team (only for people who oversee a unit). Each tab is its own address, so a reload or a link lands on the same list.
5. On a wide window, turn on **Reading pane** in the toolbar: the list and the selected memo sit side by side, with the decision buttons. J and K (or the arrow keys) move through the list. Turn it off again; the choice is remembered.

## 3. A memo and the next task (4 minutes) — `head.credit@`
1. From My tasks, open a memo. The header says **"1 of N in My tasks"**, with previous and next (J and K).
2. The page: the header with the reference and status, the outcome bar, the tabs (Overview, Note sheet, Attachments, Linked memos, History), and the right column with **Your decision**, the **Approvers** and their progress, committees and the people with access.
3. On a memo you opened before, **Since you last looked** lists what changed: a resubmission, new document versions (with Compare), attachments, notes ("New" on the note sheet).
4. Press **Approve** (or Recommend). The dialog has **"Open my next task after this"**, on by default. Approving asks you to confirm it is you (a code). After it, the next task opens; after the last one, "That was your last task: My tasks is clear."
5. Optional: as `user@`, open **New memo**: the type chooser, then the draft page with its sections (Document, Approvers, Details) and the checklist that says what is still needed before Submit.

## 4. Phones (2 minutes) — any account
1. Open Home and a memo at about 390 px. The sidebar is a drawer behind the menu button; tables become lists of cards; a memo's decision buttons sit in a bar at the bottom; dialogs open as sheets from the bottom.
2. Every button is at least 44 px high on a phone; nothing needs a swipe or a long press.

## 5. Administration (4 minutes) — `admin@`, then `reviewer@`
1. As `admin@`, open **Administration** in the sidebar. The **Overview** lists every administration page in its section, with **Waiting for you** at the top (tasks waiting for reassignment, versions to review, failed email, locked accounts, imports in progress).
2. Open **Memo types** and a type. Pages of one area share a row of **section links** under the top bar. The editor has a version picker, tabs (Settings, Form, Numbering, Changes) and a bar at the bottom with the actions for the version's state.
3. To show maker-checker: **New draft**, change a field's help text on the Form tab, **Save**, **Submit for review**. As `reviewer@`, the Overview now says there is a version to review; open it, read the **Changes** tab, then **Approve and publish** (it asks for a code). If you prefer not to change dev, show the steps without saving.
4. **Who this affects** (E11): open **Committee types**. The list's Committees column says how many committees use each type. Open the Management committee type: under the version picker, "Used by 3 committees: …" names them. Start a **New draft**, set Quorum → "Never fewer than" to 20 and **Save**: the version panel turns amber, "Impact: 3 committees from their next meeting · 3 warnings". **See the impact** opens the Changes tab on **Who this affects**: each committee's next meeting (it keeps the current rules), its papers deadline before and after, and that none of them could be quorate under this rule. As `reviewer@`, a version in review opens on the same tab, so the reviewer sees it before deciding. Put the minimum back (or send the draft back) so no committee loses its quorum on dev.
5. Other pages worth a glance: Users and a person's page, Security (a Save bar appears only while there are unsaved changes), Audit.

## 6. Committees and meetings (4 minutes) — `secretary@`, then `director@`
1. As `secretary@`, start on **Home** (E11): under Needs your decision, **Your committee work** says what waits for the secretary on the Management Credit Committee, one line each (papers to triage, the next agenda to publish, actions to verify, draft actions not sent, …), with the next meeting. Each line opens the page where the work is done; open the draft actions line. On dev there is always at least the seeded draft action "Review the security cover of the watch-list accounts". A member or the chair gets no such card.
2. Open **Committees** → Management Credit Committee: the tabs Members, Meetings, Submissions, Resolutions, Actions, History, Policy.
3. Open a meeting. It reads like paper, in larger type: when, how and where, then the agenda. For the secretary the tabs Agenda, Attendance, Decisions, Invitations and replies, and Declarations; the ⋯ menu changes with the meeting's state.
4. Open a paper from the agenda: the **document viewer** fills the window, with zoom and Fit width, the page count and one Back.
5. As `director@` on a phone: **My meetings** (account menu) → the next meeting → "Will you attend?" → a paper.
6. Optional: **Decisions** (the register of every decision, with filters and export for those allowed) and **Committee analytics** (a sentence first, then a table, then bars).

## 7. The operator console (1 minute) — your operator account
1. At `https://admin.dev.memo-revamp.naziharitsolution.com`, sign in. The sign-in uses the same frame as the organisation's.
2. **Organisations**: the tabs All, Active, Suspended and No administrator, search, and Show more. Open one: Rename, Suspend (you type the organisation's address to confirm; do not suspend the demo organisation) and Resume.
3. **Platform audit**: the same filters as the organisation's Audit, with the organisation's name on its entries.

## What is not in this version
- Single sign-on and passkeys on the sign-in page (Phase 1b).
- Ideas still marked "Idea" in `docs/design/web-ui/IMPROVEMENTS.md`.
