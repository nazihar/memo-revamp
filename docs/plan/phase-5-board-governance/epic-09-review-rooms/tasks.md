# E09 Review rooms — tasks

> Step 5 of `AGENTS.md §5`. Lane **rooms** (`phase5/rooms`, worktree `E:/memo-p5-rooms`).
> - **Starts when the book lane and the voting lane are on master** (log Q1); merge master into the branch first.
> - Tasks run in order on the branch; each commits, pushes and writes `log/TNN.md`. No PR per task.
> - **Boards first (owner rule):** T1 draws the boards; **T6 and T7 wait for the owner's review.** T2–T5 change no screen and may run before it. Screen tasks never change the contract.
> - Each task adds its e2e tests in its own spec file. Property tests use Kotest.
> - **Book seams built (2026-12-22, `log/book-seams.md`):** T3's book part (readers, cover, copy notices; `RoomBookIT`) and T4's ROOM surface in `PaperLeakIT` and `RecusalLeakIT` (moved from T8), once the book lane was in the branch. T8 keeps the seed, journey, ADRs, ASVS rows, runbook and demo notes.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | Boards R1–R6, desktop and phone | M | E03/E04 viewer boards on master |
| T2 | The room as a meeting: kind REVIEW, `sits`, series, create, invitees, the INVITEE audience and paper rule (backend) | L | book + voting on master |
| T3 | Room lifecycle: open, extend, close (timer, sweep), withdraw; submissions back to the tray; book readers and cover; policy (backend) | M | T2 |
| T4 | Sign-offs: the `room` module, sign off with step-up, room summary, tracker, `/me/review-rooms`, committee list (backend) | L | T3 |
| T5 | Notices and reminders: opened, extended, withdrawn, signed off, closed; deadline reminder and "Remind now" (backend) | M | T4 |
| T6 | Web: secretaries' rooms — committee tab, set-up, invitees, open, tracker, extend, close, withdraw; committee type fields | L | T3–T5, **owner's board review** |
| T7 | Web: invitees' room page — read in the viewer, sign off with step-up, closed state; Home "To review" | M | T4, T6, **owner's board review** |
| T8 | Close: seed, journeys, leak suites, ASVS rows, ADR accepted with amendments, runbook, demo notes | M | all |

---

### T1 — Boards (M), docs only
- **Goal:** the owner reviews every E09 screen on the local preview.
- **Files:** `docs/design/web-ui/canvas/project/ReviewRoom.dc.html`, `ReviewRoomPhone.dc.html` (tweaks `role` invitee/officer, `state` draft/open/closed/withdrawn, `panel` matters/invitees/tracker, `dialog` signOff/extend/close/withdraw/open, `signOff` none/approved/changedSince); additions to `Committee*.dc.html` (Review rooms tab), `Home*.dc.html` (To review), `CommitteeType*.dc.html` (policy); `canvas.json`, `tools/layout.py`; a "Review rooms (Phase 5 E09)" section in `NOTES.md` with the API used (design §3). The reading screens are E03/E04's `BookViewer` boards, linked, not redrawn.
- **Acceptance:** Given each tweak, when `tools/smoke.py` runs, then tags balance and every hole resolves. Screenshots light and dark in `/e/tmp/p5-e09-boards/`. Words follow `Rules.dc.html`, no "…" on actions.
- **Then:** the lead shows the owner; changes go in follow-up commits; the approval is recorded in `log/plan.md`.

### T2 — The room as a meeting (L)
- **Goal:** a secretary creates a draft room, adds matters and papers, and invites people; only invitees (and officers) see it.
- **Files:** `meeting/V13__review_rooms.sql`; `Meetings.kt` (`REVIEW`, `sits`, `roomsOf`); every E05 `CIRCULATION` guard reviewed to `sits` (list in the log); `MeetingRules` (REVIEW_ROOM, NOT_REVIEW_ROOM); `MeetingsController` (create REVIEW); `AgendaBuilder` (one section "For review", no members-only, no standing items, no breaks); `AgendaPublishing` (series REVIEW, `R1`); new `RoomInvitees`, `InviteeStore`, `RoomInviteesController`; `AudienceStore` (INVITEE, no MEMBER rows for a room); `PaperViewers` (invitee = member; open = SCHEDULED for a room); `ReviewRooms` (published); voting and minutes refuse REVIEW; matrix `p5-e09-rooms.yaml`.
- **Acceptance:**
  - Given a secretary of MCC, when they create a room with a title and add a matter with a paper and invite A and B, then it is DRAFT, labelled on opening, and A, B and uninvited member C all get 404 on it while it is a draft.
  - Given the room were SCHEDULED (fixture), when A reads the agenda and paper, then 200; C, a `forum.read` holder and another tenant get 404; given it CLOSED, then A gets 404 and the secretary 200.
  - Given an invitee not cleared for the room's level, then 422 `NOT_CLEARED`.
  - Given a room, when a meeting action, an invitation, a reply, attendance, a vote or a hand decision is attempted, then 409 `REVIEW_ROOM`; rooms are absent from meeting lists, next meetings, analytics and the calendar.
  - Given the E05 circulation suites, then they still pass (the `sits` refactor changes nothing for circulations).
- **Tests:** `RoomKindIT`, `RoomInviteesIT`, `RoomPaperAccessIT` (matrix cells), `MeetingKindGuardsIT` (every guard × kind), migration on empty and seeded databases, cross-tenant, contract drift.

### T3 — Room lifecycle (M)
- **Goal:** open, extend, close by hand or at the deadline, withdraw; the book follows.
- **Files:** `RoomLifecycle`, `RoomsController` (open-room, extend-room, close-room; withdraw extended), `MeetingAction` (OPEN_ROOM, EXTEND_ROOM, CLOSE_ROOM), task `room-close`, `MeetingSweep` catch-up, submissions back to the tray, the declarations prompt at opening; `forum/V13__rooms_policy.sql` (written as V12; renumbered at the phase5/director merge), `RoomPolicy` with presets and checks; `book`: `BookSources.readers` for rooms, `PlanBuilder` cover for rooms, `CopyNotices` (no first-copy notice for a room).
- **Acceptance:**
  - Given a draft with a matter, a paper and invitees, when the secretary opens it with `closesAt` in 3 days, then SCHEDULED, revision 1 published without the chair's agreement, invitees get the declarations prompt, and each invitee's copy is made (cover "Review room · Closes …").
  - Given no paper or no invitee, then 409 `NO_PAPERS` / `NO_INVITEES`; given `closesAt` beyond `maxDays`, then 422 `RANGE`.
  - Given an open room, when extended to a later time, then the old timer does nothing and the new one closes it; when `ends_at` passes, then CLOSED (`by` DEADLINE), and invitees' copies answer 404.
  - Given a placed submission, when the room closes or is withdrawn, then the submission is DEFERRED in the tray.
  - Given CLOSED or CANCELLED, then every room action answers 409 `WRONG_STATE`.
- **Tests:** `RoomLifecycleIT` (every allowed and forbidden transition, design §1.3), `RoomCloseJobIT` (timer, stale instance, sweep), `RoomBookIT` (readers open and closed, cover text, keys of meetings unchanged), `RoomPolicyIT`.

### T4 — Sign-offs (L)
- **Goal:** invitees sign off per matter; officers track.
- **Files:** new module `room` (`package-info.java`, `room/V1__sign_offs.sql`), `SignOffController`, `SignOffs`, `SignOffStore`, `RoomReads`, `RoomListsController` (`/me/review-rooms`, `/forums/{f}/review-rooms`), `RoomSignedOff` event, `RateLimit.ROOM_SIGNOFF_PER_USER`; `ApplicationModules.verify()`.
- **Acceptance:**
  - Given an open room and invitee A who sees matter 1 FULL, when A approves with step-up, then 201, `room.signoff` audited with the comment hash, and the tracker shows A APPROVE on revision 1.
  - Given A then declines with a comment, then the latest stands and the history shows both.
  - Given step-up older than the window, then 403 `STEP_UP_REQUIRED`; given `stepUpToSignOff` false, then none asked.
  - Given A recused from matter 1, then 403 `NOT_ELIGIBLE`, and the tracker shows A RECUSED to officers not recused.
  - Given the same `Idempotency-Key` twice, then one row; given two concurrent sign-offs superseding the same one, then one wins and the other 409 `SIGNOFF_CONFLICT`.
  - Given the room closed, then 409 `ROOM_NOT_OPEN`; A's summary shows their own sign-offs only.
  - Given a secretary recused from matter 2, then the tracker leaves matter 2 out.
- **Tests:** `SignOffIT`, `SignOffStateTest` (Kotest property: the latest stands in any order of inserts; frozen after close), `RoomTrackerIT` (with the budget), `MyReviewRoomsIT`, matrix cells, cross-tenant, `RecusalLeakIT`/`PaperLeakIT` gain the ROOM surface with a canary comment.

### T5 — Notices and reminders (M)
- **Goal:** the secretary is told of each sign-off and the close; invitees are told of opening, extension, withdrawal and the deadline.
- **Files:** `RoomNotices`, `RoomReminders` (task `room-remind`), `room_reminder`, `RoomsController.remindReviewers`, `NotificationKind` (design §3.3), mail templates en and ar, the notice second-line source (ADR-0074).
- **Acceptance:**
  - Given an open room, when B signs off, then each secretary in office not recused from the matter gets `MEETING_ROOM_SIGNED_OFF` (not B; the email has no title, choice or comment).
  - Given the deadline, then `MEETING_ROOM_CLOSED` goes to the secretaries with the counts.
  - Given `reminderHours` 24, then invitees with a pending matter they may review get one reminder 24 h before; "Remind now" twice in an hour gives 409 `REMINDED_RECENTLY`.
  - Given a new invitee while open, then they get `MEETING_ROOM_OPENED`.
- **Tests:** `RoomNoticesIT`, `RoomRemindersIT`, a log and mail scrub with canaries, leak suite over the notices.

### T6 — Web: secretaries' rooms (L)
- **Goal:** boards R1, R2, R4, R6 built.
- **Files:** `web/src/features/rooms/` (committee tab, set-up reusing the agenda builder's paper and tray pieces, invitees picker, open dialog, tracker, extend/close/withdraw dialogs), the committee type form; messages (en, ar).
- **Acceptance:** Given the secretary, when they create, fill and open a room, then the tracker shows every invitee PENDING; when a sign-off arrives, then the tracker shows it within 60 s (or at once on E07's channel).
- **Tests:** Vitest, axe, `e2e/smoke/rooms/e09-t6-secretary.spec.ts`, visual (nightly).

### T7 — Web: invitees' room page (M)
- **Goal:** boards R3, R5 built.
- **Files:** the room layout of `/meetings/{id}` for kind REVIEW (E03's viewer and E04's tools opened at the matter), sign-off sheet with the existing step-up dialog, closed and withdrawn states, Home "To review".
- **Acceptance:** Given invitee A, when they open the notice, read matter 1 and approve after step-up, then "You approved on revision 1" shows and the secretary's tracker updates; given the room closed, then the documents are gone and A's sign-offs remain.
- **Tests:** Vitest, axe, `e2e/smoke/rooms/e09-t7-invitee.spec.ts`, keyboard path.

### T8 — Close (M)
- **Goal:** the epic closes.
- **Files:** the demo seed (an open MCC room "Credit proposal" with three invitees, one recused, one approved; a closed one), `e2e/journeys/review-room.spec.ts` (create → open → annotate → sign off → close), ADR-0083 accepted with "As built" and the amendments written into ADR-0060, 0061, 0062, 0075, 0081; ASVS rows; `docs/runbooks/review-rooms.md`; `demo-notes.md`.
- **Acceptance:** the journey passes locally; leak suites green with the room fixture; the manual keyboard and screen-reader pass recorded.
