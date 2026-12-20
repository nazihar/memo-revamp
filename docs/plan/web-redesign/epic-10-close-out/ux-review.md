# Web redesign — the owner's walkthrough

> **Status: done (2026-12-20).** Prepared at E10 T4 (2026-12-06). The owner reported the walkthrough done on 2026-12-20 and closed both sign-off lines. The leg and task tables below were not filled in: the owner's notes came as direct requests from 2026-12-12 on, and they were built in #391 to #400 (Findings).
>
> **One sitting of about 70 minutes on dev** (E10 decision 3, `design.md §5`). It replaces three earlier sessions:
> - Phase 4's walk through the committee cycle (its exit criterion 3);
> - Phase 4's moderated session, tasks U1–U13 (`../../phase-4-forums-meetings/epic-08-register-analytics-close/ux-review.md`);
> - the redesign's own usability walkthrough (overview §8, exit criterion 6).
>
> Part 1 is the committee cycle on the new screens (about 40 minutes). Part 2 is four short tasks on the new design (about 30 minutes). At the end you sign two lines. The agent then sorts every note you made (see "Afterwards").

## Before the sitting (the agent does this, not you)
- [ ] E10's three pull requests are merged, and `deploy-dev` has put them on dev.
- [ ] Dev's demo data is checked against a fresh seed and corrected where needed (E10 T5): the head of credit has their seat, `head.credit@` has at least two tasks in My tasks, and the backend log shows no "Demo … not seeded" warning.
- [ ] Every journey passed against dev after that deploy (E10 T5), so anything that goes wrong in the sitting is new.
- [ ] You have the demo password and the authenticator secret from the dev VM's administrator. They are never written here, in a chat or in an email.
- [ ] Three private browser windows are open on `https://dev.memo-revamp.naziharitsolution.com`, and a phone is at hand (or the browser's phone view).

## The people you will be
Every account below signs in with the same password, then a 6-digit code from your authenticator app.

| Sign in as | Who that is |
|---|---|
| `user@demo.example` | A credit officer who writes memos |
| `head.credit@demo.example` | The head of credit: approves memos; vice-chair of the credit committee (MCC) |
| `head.finance@demo.example` | The chief financial officer: a member of the MCC |
| `director@demo.example` | The managing director: chair of the MCC |
| `secretary@demo.example` | The company secretary: runs every committee |
| `auditor@demo.example` | An auditor who can read every committee's decisions |
| `admin@demo.example` | An organisation administrator |
| `reviewer@demo.example` | A second administrator, who checks the first one's changes |

---

## Part 1 — the committee cycle (about 40 minutes)
Fifteen short legs, in order: a credit memo goes to the committee, is decided, and its follow-up comes back. They are the legs of `../../phase-4-forums-meetings/demo.md §9`, now on the new screens. Use a borrower name not used before (for example "Term loan, Titas Poultry") and an amount of BDT 10 million or more.

Tick each leg when it looks fine. If anything is unclear, slow or wrong, write a line in the results table. Signing off this part closes Phase 4's exit criterion 3.

- [ ] **1. The memo goes to the committee.** As `user@`: New memo → Credit proposal, fill it in, submit. As `head.credit@`: open it from My tasks and recommend it.
  *Fine:* the memo gets a `CR/…` number, and then reads "With the Management Credit Committee".
- [ ] **2. The secretary accepts it.** As `secretary@`: Committees → Management Credit Committee → Submissions → Triage on the paper → Accept.
  *Fine:* as `user@`, the memo's Committees panel says "Accepted".
- [ ] **3. The agenda.** As `secretary@`: on the committee, Meetings → Schedule a meeting for today. Open the agenda builder, use the standard agenda, and place the paper. As `director@`: agree to the late paper and to the agenda. As `secretary@`: Publish revision 1.
  *Fine:* the builder says the paper is late and goes to the chair first; after the chair agrees, revision 1 is published.
- [ ] **4. Replies.** As `director@`, `head.credit@` and `head.finance@`: open the meeting, "Will you attend?" → Yes, in person. As `secretary@`: the Invitations and replies tab.
  *Fine:* three answers, each saying how it came.
- [ ] **5. A declared interest.** As `head.credit@`: on the meeting's item, Declare an interest, and choose to leave the room.
  *Fine:* the item reads "You declared an interest".
- [ ] **6. Attendance and quorum.** As `secretary@`: Start the meeting, then "Mark everyone who said yes as present", and the chief risk officer's seat in person. Change the item, and mark the vice-chair "Stepped out for this item".
  *Fine:* the banner says the meeting is quorate (4 of 4 present, 3 needed), and the vice-chair is out for that item.
- [ ] **7. The decision.** As `secretary@`, on the Decisions tab: approved, with one condition, by 2 to 1, with the head of finance's dissent and reason. Record the decision.
  *Fine:* the decision shows the condition, the vote and the named dissent.
- [ ] **8. The number.** As `secretary@`: Mark as held.
  *Fine:* it says one memo moves on; the resolution gets a number `MCC/2026/…`.
- [ ] **9. The memo moves on.** As `user@`: open the memo.
  *Fine:* the resolution number is on the Committees panel and the note sheet, and the memo no longer waits for the committee.
- [ ] **10. Minutes by circulation.** As `secretary@`: draft the minutes from the meeting and send them to the chair. As `director@`: agree. As `secretary@`: Circulate for comments. As `head.finance@`: No comments. As `secretary@`: End the comment period. As `director@`: approve, with the code.
  *Fine:* the minutes end as approved, with their record.
- [ ] **11. The action.** As `secretary@`: on the decision, Make this an action, owner the position Chief Financial Officer → Save and send to the owner.
  *Fine:* the action is sent, owned by the position.
- [ ] **12. The follow-up memo.** As `head.finance@`: Inbox → My actions → the action → Raise a memo (General), to the managing director. As `director@`: approve it.
  *Fine:* the memo and the action link to each other.
- [ ] **13. Done and verified.** As `head.finance@`: Mark as done. As `secretary@`: Verify.
  *Fine:* the check shows the approved memo; the action is closed.
- [ ] **14. The register.** As `secretary@`: Decisions → search the resolution's number, then the memo's `CR/…` number. As `auditor@`: the same.
  *Fine:* one row each time, with the outcome and links; the auditor sees the same row in full.
- [ ] **15. The export.** As `secretary@`: Decisions, committee MCC → Export → spreadsheet.
  *Fine:* the file holds the new resolution, and its number check is complete.
- [ ] **Afterwards.** The memo, meeting, resolution, action and follow-up memo all link to each other. As `admin@`: Administration → Audit shows each step under the person who took it.

**Results, Part 1**

| Leg | Fine? (yes / no) | What happened, or what was unclear |
|---|---|---|
| 1 The memo goes to the committee | | |
| 2 Accepted | | |
| 3 Agenda published | | |
| 4 Replies | | |
| 5 Interest declared | | |
| 6 Attendance and quorum | | |
| 7 Decision with condition and dissent | | |
| 8 Resolution numbered | | |
| 9 The memo moves on | | |
| 10 Minutes by circulation | | |
| 11 Action to a position | | |
| 12 Follow-up memo approved | | |
| 13 Done and verified | | |
| 14 The register, by both numbers | | |
| 15 Export | | |
| Links and audit | | |

---

## Part 2 — four tasks on the new design (about 30 minutes)
If you can, ask someone to read each task to you as written, and not to show you where to click. They help only if you are stuck for two minutes, or ask. Then the task counts as "with help".

After each task, mark how it went (done unaided, with help, or not done) and how easy it was, from 1 (very hard) to 7 (very easy), with a line of notes. Anything rated 4 or lower becomes a finding.

- [ ] **W1 — decide and go on.** Sign in as `head.credit@`.
  *Read aloud:* "From your start page, find what needs your decision. Approve it, and go straight on to the next one."
  *Fine:* Home → Needs your decision → the memo; Approve, with "Open my next task after this" left on; the next task opens without going back to the list.
- [ ] **W2 — the same memo, three ways.** Still as `head.credit@`, on a memo waiting for you.
  *Read aloud:* "Look at this memo in Arabic, then in dark mode, then on a phone."
  *Fine:* the account menu → Language → العربية, and Theme → Dark; the whole page turns right to left and dark, and stays readable. On the phone, the decision buttons sit at the bottom and nothing needs a swipe. (This is also your look at one memo page, overview Q2.)
- [ ] **W3 — a change that needs a second pair of eyes.** Sign in as `admin@`, then as `reviewer@`.
  *Read aloud (as `admin@`):* "Change a field's help text on one memo type, and send the change for review."
  *Read aloud (as `reviewer@`):* "Check what changed, and approve it."
  *Fine:* Administration → Memo types → a type → New draft → the Form tab → edit a field's help text → Save → Submit for review. As `reviewer@`, Administration shows it under "Waiting for you"; the Changes tab shows the edit; Approve and publish, with the code.
- [ ] **W4 — your next meeting, on a phone.** Sign in as `director@` on a phone.
  *Read aloud:* "Open your next meeting and read one of its papers."
  *Fine:* the account menu → My meetings (or Home) → the meeting → a paper opens full screen, zooms, and Back returns to the meeting.

**Results, Part 2**

| Task | Done (unaided / with help / not done) | Ease (1–7) | Notes |
|---|---|---|---|
| W1 Decide and go on | | | |
| W2 Arabic, dark, phone | | | |
| W3 A change with review | | | |
| W4 A meeting on a phone | | | |

---

## Sign-off
1. **Phase 4, exit criterion 3: met.** The owner walked through a representative committee cycle on dev. Owner: Product owner (aradnazihar). Date: 2026-12-20.
2. **The redesign, exit criterion 6: met.** The owner tried the redesigned app on dev. Owner: Product owner (aradnazihar). Date: 2026-12-20. (Phase 1b, which this line named as next, moved to Phase 7 the same day.)

## Findings
Filled in by the agent from your notes, with you. Severity: **high** (blocks or misleads), **medium** (slows you down), **low** (looks wrong). Decision: **fix in E11**, **backlog with an issue**, or **no change** (with the reason).

| # | Finding | Part, leg or task | Severity | Decision |
|---|---|---|---|---|
| 1 | Every user could see which services the platform runs and whether each was up | The Status page | — | Fixed: #391, per-service status on the operator console only |
| 2 | The document editors opened inside the app frame, leaving ONLYOFFICE little room | The memo's document, the minutes | — | Fixed: #393 (`../epic-11-improvements/log/full-window-editors.md`) |
| 3 | The owner's requests on the memo pages and the Inbox | The memo pages, the Inbox | — | Fixed: #394, built live with the owner (`../epic-11-improvements/log/memo-pages.md`) |
| 4 | The owner's requests on the committee pages and the lists | The committee pages, the lists | — | Fixed: #395, built live with the owner (`../epic-11-improvements/log/memo-pages-2.md`) |
| 5 | Look and feel: scrollbars, modals, pickers, type scale, tables, cursor, form validation, status colours | Every page | — | Fixed: #397, with #398–#400 on `master` (`../epic-11-improvements/log/owner-feedback.md`) |
| 6 | Home redrawn | Home | — | No change: the owner chose not to build it (2026-12-18); the redraw stays on the boards as a proposal |

## Afterwards (the agent)
- Sorts each finding into fix in E11, backlog with an issue, or no change, and fills in the table above.
- Records the results in the redesign's `retrospective.md` and in Phase 4's `ux-review.md` (E08), and updates `STATUS.md`.
- Not part of this sitting, and still carried: the screen-reader passes by a person (Phases 1a–4), and the run in real calendar clients (Phase 4 E05 T9). Both need people or mailboxes this sitting does not have.
