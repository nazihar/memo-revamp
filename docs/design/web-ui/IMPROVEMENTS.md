# UX improvement backlog

Ideas for making the web app easier to use, collected while redesigning it (2026-11-18). Each says what it is, why it matters, and what it needs from the backend. Some go beyond what the API offers today; those say what would have to be added.

Status:
- **Designed**: on the canvas (see `README.md`), with notes in `NOTES.md`.
- **Built**: in the app; the status names the task that built it.
- **Idea**: not designed yet. Pick it up when there is time, design it, then plan and build it as usual (`AGENTS.md` §5).

Priority: **High** = do first; **Medium** = worth doing; **Low** = nice to have.

## Approvers

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 1 | **Approve and go to the next task.** Decision dialogs offer "Open my next task after this" (remembered per person). The memo header shows "1 of 7 in My tasks" with previous and next. | Approvers clear a queue in one flow instead of going back to the list after each decision. | Frontend only. Uses the Inbox order the client already has. | High | Built (redesign E05 T13, on E04’s My tasks queue) |
| 2 | **"Since you last looked"** at the top of a memo opened before. Shows what you asked for last time, the resubmission and its remark, document versions (with Compare), attachments added and new notes. | Re-reviewing a returned memo is where approvers lose the most time. | API item 10: record when each person opens a memo and return what changed since. Version comparison already exists. | High | Built (redesign E05 T1 and T14) |
| 3 | **Unread markers.** A blue dot and a heavier subject on My tasks and Watching rows with news since you last opened the memo, and a "New" tag on notes added since your last visit. | You see at a glance what moved. | API items 10–11: last seen, and `unread` on inbox and watching items. | High | Built (redesign E05 T1, T2 and T14; the dot E04 T12) |
| 4 | **Approve straight from a notification on the phone.** A notification opens the decision sheet directly, and step-up uses Face ID or fingerprint. | Senior approvers approve on the go instead of waiting until they are at a desk. | **Web:** decision links such as `/memos/<id>?decide=approve` (frontend only); passkey step-up with Phase 1b E02. **Mobile app:** push notification to the decision screen with biometric step-up; needs the mobile token issuer (Phase 1b E03). Push may only say "1 memo is waiting for your decision". | High | Idea |
| 5 | **Reading pane on wide screens.** At 1400px and wider, Inbox shows the list and the selected memo side by side, with the decision bar. | Scan and act without leaving the list. | Frontend only. | High | Built (redesign E04 T13, #328): a per-person switch, off by default |
| 6 | **Inline document preview** on the memo page (first pages of the PDF rendering). | Most approvers never need to open the full viewer. | Frontend only; renderings exist. | Medium | Idea |
| 7 | **Keyboard shortcuts:** J/K move in Inbox, Enter opens, A / R / X open Approve / Return / Reject, / searches, ? lists them. | Faster for people who approve many memos a day. | Frontend only. | Medium | Idea; J and K between tasks on the memo page are built (redesign E05 T13, #323) and in the reading pane (E04 T13, #328) |
| 8 | **Saved remarks:** pick from your own common return reasons. | Less retyping of the same reasons. | New: per-person remark snippets. | Low | Idea |
| 9 | **"Why am I on this route?"** On the task card: the delegation-of-authority rule and amount band that put this person on the route. | Builds trust in automatic routing. | The route entry needs to carry the rule that matched. | Medium | Idea |

## People who send memos

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 10 | **Expected timeline** on Draft and on your memo in review: who acts when, from each step's time limit ("likely with the MD by 24 Nov"). | Sets expectations; fewer "where is it?" calls. | Expose the step time limits (they exist in the workflow timers). | Medium | Idea |
| 11 | **Send a reminder** to the person holding an overdue step. Rate-limited and recorded in the history. | Replaces chasing people by phone. | New endpoint. | Medium | Idea |
| 12 | **Start from this memo:** copy subject, type, details and route into a new draft. | Recurring memos, and the follow-up after a rejection. | New endpoint, or done in the browser from data it can already read. | Medium | Idea |
| 13 | **Co-author presence:** "Nusrat is editing the document" on the draft. | Co-authors don't overwrite each other. | Expose who is in the editing session (the editor already knows). | Low | Idea |

## Finding things and keeping up

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 14 | **⌘K for actions:** jump to a page, start a new memo, open a recently viewed memo. | One place to go for anything. | Frontend only; recently viewed can be kept in the browser. | Medium | Idea (⌘K searches memos and keeps recent searches since redesign E03; pages, actions and recently viewed memos are not built; E06 left it out) |
| 15 | **Alerts on saved searches:** "tell me when a new memo matches". | Keep up without searching again. | New. | Low | Idea (left out of redesign E06: needs new API) |
| 16 | **Notifications grouped by memo** ("3 updates on CR/2026/0142"), and a **daily digest** with quiet hours. | Less noise. | Grouping: frontend only. Digest and quiet hours: backend. | Medium | Idea (redesign E06 T4 groups notifications by day, not by memo; followed memos already have a daily digest; quiet hours not built) |
| 17 | **Snooze a task:** "remind me tomorrow at 9" hides it from My tasks until then. | Keeps My tasks to what you can act on now. | New. Must not change the step's due date. | Low | Idea (left out of redesign E06: needs new API) |

## Away and acting for others

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 18 | **Self-service out-of-office:** dates and a delegate from the account menu, and a banner while it is on ("You're away until 25 Nov; tasks go to Nusrat Jahan"). | People set it themselves instead of asking an administrator. | Phase 1b E04 (out-of-office) plans the backend. | Medium | Idea |
| 19 | **"Acting for" filter** in Inbox: your own tasks vs tasks you hold for others. | Clear separation when covering for someone. | Frontend only; the field exists. | Low | Idea |

## Occasional and older users

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 20 | **Text size and a comfortable density setting**, plus a high-contrast theme. | The compact default suits daily users but not occasional senior readers (`AGENTS.md` §3.7). | Frontend only. | Medium | Idea (left out of the redesign, overview R7) |
| 21 | **Explain every blocked state** with a next step and a contact ("Your administrator, Arif Rahman, can reassign it"). | No dead ends. | Partly frontend; needs who to contact. | Medium | Idea |

## Small wins

| # | Improvement | Needs | Status |
|---|---|---|---|
| 22 | **Undo for reversible actions** (Claim, Release, Stop watching, Revoke): a five-second Undo in the toast instead of a confirm. Decisions keep their confirm dialog; the record cannot change. | Frontend; the undo calls the reverse action. | Idea |
| 23 | **Optimistic updates** for Watch, Claim and mark-as-read, so the app feels instant. | Frontend only. | Idea |
| 24 | **Remember last choices:** the Inbox tab, sort and filters per person. | Frontend only (browser storage). | Idea |
| 25 | **Relative dates for recent things** ("2 hours ago"), absolute for older, applied the same way on every screen. | Frontend only. | Idea |

## Admin

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 26 | **Warn about look-alike numbers.** The Numbering tab checks the other series and warns when two can produce numbers that read the same. Example: a Policy series counted per unit, from a unit coded HR, gives HR/2026/0012, like the HR request series. | Two memos can carry the same-looking number, and people quote numbers. | Frontend check over the series list (`GET` numbering series), or a server validation on save. | Medium | Idea |
| 27 | **One spelling of "Built-in".** Roles say "Built-in", Workflows say "Built in". | The same idea reads the same everywhere. | Frontend messages (`access-messages.ts`, `workflow-messages.ts`). | Low | Built (redesign E07 T7, #329: "Built-in" on Workflows too) |
| 28 | **Show more instead of Load more** on Audit and Import, like every other list. | One word for one action. | Frontend messages (`admin-messages.ts`, `imports/messages.ts`). | Low | Built (redesign E07 T11, #340: Show more on Audit and Import) |
| 29 | **One success word per kind of action:** "Saved." after a change is saved, "Done." after an action that is not a save. Today both appear for similar actions (for example "Done." after creating a substitution, "Saved." after editing a queue). | Predictable feedback. | Frontend messages. | Low | Idea |
| 30 | **Approval confirmation on the Security page:** "Approving memos: a confirmation lasts (minutes)", 5–240. The server has the setting (`security.stepup.approval.minutes`) but no page shows it. | Administrators can tune how often approvers confirm it is them. | Add the field to the security settings API and page. | Low | Idea |

## Administration redesign

Bigger changes to how the admin pages work, proposed after the consistency pass (2026-11-18). Each one changes a pattern rather than polishing it.

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 31 | **Administration as its own area.** Administrators switch into it and get their own grouped sidebar with all 18 admin pages; everyone else's sidebar stays about memos. Replaces the section links and the overview-as-menu. | Admin pages stop crowding the work sidebar, and every admin page is one click away. | Frontend only. | High | Idea |
| 32 | **Admin work in the Inbox.** Versions to review, tasks waiting for reassignment and locked accounts arrive as tasks in My tasks, instead of a separate "Waiting for you" box. | Administrators already check My tasks; one place for everything that waits for them. | An API that returns these as inbox items, or a combined admin-work endpoint. | High | Idea |
| 33 | **Show the impact before publishing or saving.** "This delegation of authority would change the approvers of 6 of the last 50 credit proposals." "37 people will have to set up two-step sign-in." "14 running memos stay on version 6." | Today administrators publish without seeing what changes for people. | Simulation and count endpoints; some exist (delegation simulator, memos on older versions). | High | Built for committee types (redesign E11 T3, #380, and T8, #387: “Who this affects” first on the Changes tab of a draft or a version in review, and the impact line with its warnings and See the impact in the version panel); memo types, workflows and security still an idea |
| 34 | **One review screen for everything versioned** (memo types, workflows, delegation of authority). Reviewers comment on a specific change instead of one remark for the whole version, and decide the way approvers decide on a memo. | A consistent, precise review; fewer rounds of "send back". | Comments per change in the API. | Medium | Idea |
| 35 | **A setup checklist for a new organisation** on the overview: branding, email, invite people, classification, memo types, workflows, delegation of authority, ticked as each is done. | New organisations know what to do next and in which order. | Frontend, from existing reads. | Medium | Idea |
| 36 | **Users: resend invitation, bulk actions, CSV invite, filter by role.** | Onboarding a department one person at a time is slow; expired invitations cannot be resent today. | Resend and CSV invite need endpoints; bulk actions call the existing ones. | Medium | Idea |
| 37 | **Audit in plain sentences.** "Arif Rahman gave Farhana Rahman the Dashboard viewer role for Credit Risk", with links to the user and the role; the action code becomes secondary. | Auditors read what happened without decoding action names. | Mostly frontend (a sentence per action); links need object ids, which the entries carry. | Medium | Idea |
| 38 | **Phone admin as review mode.** On phones: review, approve, unlock and reassign; editing builders and settings stays on desktop, with a short "Open on a computer to change this" note. | Honest about what works on a phone; fewer cramped editors. | Frontend only. | Low | Idea |

## Operator console

Proposed while designing the operator console (2026-11-18).

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 39 | **Status tabs on Organisations:** All, Active, Suspended, No administrator, like the tabs on Users. | The two states an operator has to act on are one click away, with a pattern people already know. | `hasAdmin` on each row of the list (today only on the single view) and a status filter on the list API. | High | Built (redesign E08 T2 and T3: `status` and `hasAdmin` filters, the tabs in `?tab=`) |
| 40 | **Type the address to suspend.** The confirmation asks for the organisation's address, like deleting a repository. | Suspending signs out a whole organisation at once; a click on the wrong row should not do that. | Frontend only. | High | Built (redesign E08 T3: compared trimmed and lower-cased in the browser, then step-up) |
| 41 | **Invitation status for the first administrator:** when it was sent, to whom, whether it expired, and "Send again". | Today the page only says "No administrator yet"; the operator cannot tell a waiting invitation from a lost one. | The invitation's sent time, address and expiry in the tenant view. | Medium | Idea |
| 42 | **A reason when suspending, shown to the organisation and in the audit.** | Suspensions are rare and serious; the next operator, and the organisation, need to know why. | A reason field on suspend; it goes in the audit entry. | Medium | Idea |
| 43 | **Platform audit: filter by organisation and operator, and entries as sentences** ("Tahmid Chowdhury invited the first administrator of Rupsha Cooperative"). Date filters are designed: the API already takes From and To. | "Action starts with" needs the operator to know the action codes. | Organisation and operator filters on the platform audit API, and the organisation's name with each entry; the sentence is frontend. | Medium | Idea |
| 44 | **New organisation checks the address while typing** ("meghna-leasing is taken") instead of after "Create and invite". | The address is the one field that is often taken. | An availability check endpoint. | Low | Idea |
| 45 | **A recovery route for operators.** Operators get no recovery codes, so a lost phone locks them out until someone with server access resets them. Recovery codes at setup, or a second operator able to reset two-step sign-in (with step-up and an audit entry). | The console is the one place that cannot be locked out of. Today the code screen can only say who to ask. | Backend: recovery codes for operators, or an operator-resets-operator action. | Medium | Idea |

## Home and dashboard

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 46 | **One job each for Home and the Approvals dashboard.** Home is where everyone starts and acts; its counts gain the age of what waits, and people who oversee a unit get a “Your unit” card (waiting, overdue, over 10 days, most overdue) linking to the dashboard for that unit. The dashboard shows in the sidebar only to people with a unit scope and opens on their first unit. | Most people never need the report, but everyone needs to know how old their own work is; heads see their unit without opening a report. | Frontend only: the existing dashboard endpoint with `scope=me` and `scope=unit:<id>`, and a new navigation audience from the team view and the dashboard grant. | High | Built (redesign E03 T2, #289, the sidebar's audience; E04 T10 and T11, #300 and #325, Home; E06 T5, #355, the dashboard on the first unit) |

## Components

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 47 | **shadcn Select and Combobox instead of the native select.** `components/ui/form-controls.tsx` exports a `Select` that wraps the browser’s `<select>`; 42 screens use it. Replace it with shadcn Select for fixed lists of up to about 10 options, and add shadcn Combobox (Popover + Command, type to filter; a Drawer on phones) for longer lists and lists that grow with the organisation’s data: time zones, memo types, workflows, roles, units, versions. Rebuild `PeoplePicker` (people, positions, units) on the same Combobox, searching the directory as you type. Add each with the shadcn CLI; do not hand-build them on Radix or Base UI. | One look and one behaviour for every choice; long lists become searchable; the boards already show it. | Frontend only: `npx shadcn@latest add select popover command drawer`, then swap the 42 uses (the boards and `tools/combobox.py` list which lists become a Combobox). | Medium | Built (redesign E02, #276–#285: Select and Combobox on Base UI, every native select gone, the directory picker on Combobox) |

## Committees and meetings

| # | Improvement | Why | Needs | Priority | Status |
|---|---|---|---|---|---|
| 48 | **Checked: the agenda’s total line is right; only a field name misleads.** `plannedEndsAt` is the agenda’s computed end (the server fills it from the item times) and `endsAt` the meeting’s scheduled end, so “ends {computed} · planned end {scheduled}” reads correctly. Renaming `plannedEndsAt` (for example `agendaEndsAt`) would stop the next reader making the same mistake. | The field name says the opposite of what the line means. | API and frontend: rename the field. | High | Checked: not a bug |
| 49 | **“Now: item n” for members too.** While the meeting runs, the members' agenda marks the item in progress (the secretaries already set it) and scrolls to it. | In a long meeting members lose their place, above all those joining online. | The current item in the member's meeting view. | Medium | Idea |
| 50 | **Fewer buttons on the secretary's minutes panel.** While circulated it shows six buttons in a row; keep Open in the editor and Read my copy, and put the others (See the copy for, Ask someone else, End the comment period, Take back to draft) in a ⋯ menu. | The two everyday actions get lost among rare ones; on a phone the row is six full-width buttons. | Frontend only. | Low | Idea |
| 51 | **The reply deadline on My meetings.** The card says “Please reply” without the date the meeting page shows (“Please reply by …”). | People sort what to answer first by the deadline. | Frontend only. | Low | Idea |
| 52 | **The resolution page shows the vote and the dissent** to those who may see them, and the history of corrections. Today it has only the outcome and text; the meeting's decision panel already holds the rest. | The resolution is the page people link to and print; it should answer “how was this decided?” without going back to the meeting. | The vote, dissent and corrections in the resolution view, by the same rules as the decision. | Medium | Idea |
| 53 | **The action's evidence in one place.** Files sit inside timeline entries; add an “Evidence” list under the facts with every file attached so far. | The verifier and the auditor look for the evidence first. | Frontend only (the timeline already carries the files). | Low | Idea |
| 54 | **Export the declarations register behind a dialog** like the decisions register (filters summary, the row count and that the export is recorded). | It is the most sensitive export of the committees and it starts on one click today. | Frontend only. | Low | Idea |
| 55 | **Time to approve the minutes** as a committee measure: days from the meeting to the minutes' approval, by quarter, beside papers on time. | Late minutes hold back memos that wait for approval and are a common governance finding; the data is already there (held date, approval date). | A measure in the analytics API; the figure follows the others. | Medium | Idea |
| 56 | **Committees using a type on the list**, and on the type's page, “Used by 3 committees” with their names. | A change applies to every committee of the type from its next meeting; the reviewer should see which ones before approving. | The count and names in the type list and view. | Medium | Built (redesign E11 T3, #380, and T8, #387: the list’s Committees column, “3 committees” on a phone card; “Used by 3 committees: …” with their names in the type’s version panel, and the committees the viewer is not cleared for counted only) |
| 57 | **Confirm “Switch off”** with a dialog that says what happens (“New committees cannot use this type. Those that do keep working.”). | It acts at once today, from a button beside New draft. | Frontend only. | Low | Built (redesign E09 T12, #346: “Switch off {name}?” from the list’s row menu and the type’s header, Keep or Switch off; on the `CommitteeTypes` boards’ `dialog` tweak since E09 T13) |
| 58 | **A secretary's card on Home**: for each committee they run, papers waiting for triage, late papers waiting for the chair, draft actions not sent, and minutes to circulate or with comments to answer. | Secretaries now open each committee to find their work; members already get My meetings and My actions. | One “my committee work” endpoint summarising what the committee pages already count. | High | Built (redesign E11 T2, #380, and T7, #387: “Your committee work” on Home under Needs your decision, one block per committee with work waiting, each line a link to the page where it is done; all eight counts, not only the four named here) |
| 59 | **One “Follow-up memo” menu on an action** (Raise a memo, Link an existing memo) instead of two buttons. | An owner sees six buttons in a row; memos are the rarer step. | Frontend only. | Low | Idea |
| 60 | **Keep the quorum line in view while recording attendance**: when the banner scrolls away, a compact line under the tabs (“Quorate: 5 of 5, 3 needed”) stays. | The register is long; the secretary loses sight of the quorum just when someone leaves. | Frontend only. | Medium | Idea |

## Decisions

- **Reading pane (5): a per-person switch, off by default** (2026-11-18). A "Reading pane" switch in the My tasks toolbar, shown only at 1400px and wider, turns it on and is remembered per person. When on, the list and the selected memo sit side by side with the decision bar; "Open the full page" covers the note sheet, attachments, linked memos and history. Links from notifications, search and Home still open the full page.
