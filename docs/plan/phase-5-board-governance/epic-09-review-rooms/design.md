# E09 Review rooms — design

> Step 3 of `AGENTS.md §5`. Decision: ADR-0083 (proposed). Research: `research.md`. Builds on the book lane as built (E01–E04: books per view, copies, `MyBookReads`, the viewer, `BookPolicy`, annotations and sharing) and the voting lane (E05: `MeetingKind.CIRCULATION`, its guards, `Circulations`, `StepUpCheck` for votes, the reminder pattern). Neither is on master yet: building starts when both are (log Q1).

**Out of scope:** binding decisions in a room (use a meeting or a circulation); a sign-off register as a PDF record; rooms in director mode (E08 reads `/me/review-rooms`); discussion threads (shared annotations serve); reopening a closed room; guests from outside the tenant.

## 1. Domain model

### 1.1 Terms
- **Room:** a meeting of kind `REVIEW` (ADR-0083) of one committee. Title required (shown only to its audience and officers). Classification, time zone. `starts_at` = opened, `ends_at` = closes. Mode ONLINE, no place or link (checked). Label from its own series: `MCC R1/2026`, `numberText` `R1`.
- **Matter:** an agenda item of the room's one section, "For review" (STANDARD, never members-only). Its papers are uploaded (`meeting.paper`) or come from a placed submission. Restrictions, hidden titles and classifications work as for meetings. At most 20 items.
- **Invitee:** a person the secretary invited (≤ 100). Any active user of the tenant cleared for the room's level (422 `NOT_CLEARED`); the committee's members in office are offered first (log Q2). Removing one ends their access at once; their sign-offs stay.
- **Sign-off:** an invitee's position on one matter: `APPROVE`, `COMMENT` or `DECLINE`, with a comment (1–4,000 characters; required for COMMENT and DECLINE, optional for APPROVE). Append-only; a later one supersedes the earlier (log Q4). Records the revision it was given on.
- **Room policy** (on the committee type version, pinned per room like `book` and `voting`): `rooms {maxDays 1–90 (30), reminderHours 0–168 (24), stepUpToSignOff (true)}`. Null reads as the defaults.

### 1.2 Invariants
1. A room's audience is its invitees only (source INVITEE). Roster members who are not invited see nothing of it, not even in lists (404).
2. Non-officers read a room only while it is open (SCHEDULED). After close or withdrawal, invitees' views are empty: no lines, papers, book, copies or annotations (ADR-0061 amended).
3. A sign-off is accepted only while the room is open, from an invitee who sees the matter FULL now (not recused, not restricted away, cleared). One per request; nobody signs off for another.
4. Sign-offs are insert-only; the current one per `(room, item, invitee)` is the latest.
5. Comments never leave the sign-off table except to their author and to officers not recused from the matter: not in logs, audit details (SHA-256 only), notices, emails or job payloads.
6. A room never yields a decision, a vote or a resolution number (409 `REVIEW_ROOM` from votes and decisions).
7. Emails and push name the committee, the room label and times only; never a title or a comment.

### 1.3 Room states

```mermaid
stateDiagram-v2
  [*] --> DRAFT: create (secretary)
  DRAFT --> DRAFT: edit, matters and papers, invitees
  DRAFT --> SCHEDULED: open (≥1 matter with a paper, ≥1 invitee, closesAt valid)
  SCHEDULED --> SCHEDULED: extend, invite or remove, add or replace a paper (new revision)
  SCHEDULED --> CLOSED: close by hand (secretary) / closesAt reached (system)
  DRAFT --> CANCELLED: withdraw
  SCHEDULED --> CANCELLED: withdraw (reason; invitees told)
  CLOSED --> [*]
  CANCELLED --> [*]
```

Shown as Draft, Open, Closed, Withdrawn. **Forbidden** (409 `WRONG_STATE` unless said): any meeting action on a room (409 `REVIEW_ROOM`) and a room action on a meeting or circulation (409 `NOT_REVIEW_ROOM`); open without matters, papers or invitees (409 `NO_PAPERS`, `NO_INVITEES`); extend to a time not later than now or beyond `maxDays` from opening (422 `closesAt` `RANGE`); anything from CLOSED or CANCELLED, reopening included; CLOSE from DRAFT. Every move is a guarded update on `(id, status, version)`.

**Sign-off per (matter, invitee):** NONE → APPROVE | COMMENT | DECLINE → any of them again while open. Frozen at close. Forbidden: outside SCHEDULED (409 `ROOM_NOT_OPEN`), by a non-invitee (404), recused or restricted (403 `NOT_ELIGIBLE`), on another's behalf (no endpoint).

### 1.4 ERD

```mermaid
erDiagram
  meeting ||--o{ meeting_invitee : "invitees"
  meeting ||--o{ meeting_audience : "INVITEE rows"
  meeting ||--o{ room_signoff : ""
  agenda_item ||--o{ room_signoff : "matter"
  room_signoff ||--o| room_signoff : "supersedes"
  meeting ||--o{ room_reminder : ""
  meeting_invitee {
    uuid id PK
    uuid tenant_id
    uuid meeting_id
    uuid user_id
    uuid added_by
    timestamptz added_at
    uuid removed_by
    timestamptz removed_at
  }
  room_signoff {
    uuid id PK
    uuid tenant_id
    uuid meeting_id
    uuid item_id
    uuid user_id
    int revision
    text choice "APPROVE COMMENT DECLINE"
    text comment "<= 4000"
    uuid supersedes_id
    timestamptz step_up_at
    text idempotency_key
    timestamptz created_at
  }
  room_reminder {
    uuid tenant_id
    uuid meeting_id
    uuid user_id
    text kind "DEADLINE BY_HAND"
    timestamptz sent_at
  }
```

- `meeting.kind` gains REVIEW; `meeting_counter.series` gains REVIEW; `meeting_audience.source` gains INVITEE (check constraints widened). `forum_type_version.rooms jsonb` (≤ 1 KB).
- `meeting_invitee`: unique `(tenant_id, meeting_id, user_id) WHERE removed_at IS NULL`; UPDATE only of the removal columns.
- `room_signoff`: insert-only; unique `(tenant_id, supersedes_id)` so two sign-offs cannot supersede the same one (a race answers 409 `SIGNOFF_CONFLICT`); index `(tenant_id, meeting_id, item_id, user_id, created_at DESC)`; unique `(tenant_id, user_id, idempotency_key)`.
- `room_reminder`: unique `(tenant_id, meeting_id, user_id, kind)` for DEADLINE (once per person); BY_HAND rows are a log.

## 2. Modules and events
- **`meeting`** (the room's meeting side, as E05 T6 did for circulations):
  - `MeetingKind.REVIEW` and `MeetingKind.sits`. E05's `kind == CIRCULATION` / `!= CIRCULATION` guards become `!sits` / `sits` where the feature is meeting-only; the ones that are circulation-only stay. `Meetings.ofForum` lists sitting meetings; `Meetings.roomsOf(forumId)` the rooms.
  - `RoomLifecycle` (create through `POST /forums/{f}/meetings` with `kind` REVIEW; open, extend, close, withdraw), `RoomInvitees`, the INVITEE audience, `PaperViewers` (an invitee is `member`, `membersOnly` false; `open` = SCHEDULED for a room), the counter series, the agenda's one section.
  - Opening publishes revision 1 without the chair's agreement (a room is not an agenda for a sitting; the agreement policy does not apply) and sends the declarations prompt to invitees with matters (E05's circulate path).
  - Close and withdraw send placed submissions back to the tray as DEFERRED (reason `ROOM_CLOSED`, `ROOM_WITHDRAWN`).
  - Task `room-close` (instance `{meetingId}:{endsAt epoch}`), scheduled in the opening or extending transaction; it closes only if `ends_at` still matches and the room is SCHEDULED (idempotent). `MeetingSweep` catches any room past `ends_at` (missed timer).
  - Published `ReviewRooms`: `room(meetingId)`, `invitees(meetingId)`, `eligible(meetingId, itemId, userId)` (FULL and not recused, by `PaperAccess`), `openRoomsOf(userId)`.
  - `MeetingChange` gains ROOM_OPENED, ROOM_EXTENDED, ROOM_CLOSED (with `by`: HAND or DEADLINE), INVITEES (added and removed ids). CANCELLED is reused for a withdrawal.
- **`book`:** `BookSources.readers` for a room is the invitees while open and the officers always, so a closed room plans the officers' books only and invitees' copies are no longer served (ADR-0078's rule does the rest). `PlanBuilder`'s cover for a room reads "Review room · Closes {date, time, zone}" in place of the mode; the plan gains `kind` only for rooms, so meeting keys do not change. `CopyNotices`: no notice for a room's first copy (the opening notice covers it); later versions use room wording.
- **`room` (new module, `com.memo.room`):** `SignOffController`, `SignOffs` (eligibility through `ReviewRooms`, step-up, insert, audit, event), `RoomReads` (summary, tracker, mine), `RoomNotices`, `RoomReminders` (task `room-remind`, instance `{meetingId}:{endsAt epoch}`). Depends on `meeting`, `forum` (policy), `notification`, `audit`, `common`.
- **`voting`, `minutes`:** a room refuses votes and hand decisions (409 `REVIEW_ROOM`), creates no minutes; the decision register, analytics and actions leave rooms out (`sits`).
- **Events:** `RoomSignedOff(tenantId, meetingId, itemId, userId, signOffId)` in the sign-off transaction; `RoomNotices` listens. The tracker is re-read on E07's `changed` message for the meeting when the live channel is on master, else every 60 s.

## 3. API
Problem Details; 404 for a room the caller does not see; `Cache-Control: no-store`; `If-Match` on lifecycle changes; `Idempotency-Key` on the sign-off. As built (review N13): open, extend and close rely on `If-Match`, "Remind now" on its once-an-hour rule under the meeting row's lock, and invitee add and remove on being repeatable (adding twice is a no-op, removing twice is 404); no other room POST takes an `Idempotency-Key`. Contract regenerated in T2–T5 only.

| Endpoint | Who | Payload → answer | Budget |
|---|---|---|---|
| `POST /forums/{f}/meetings` (`kind` REVIEW) | Secretary in office, `forums.manage` | `{kind, title, classificationId, timeZone, closesAt?}` → the meeting (DRAFT) | 150 ms |
| Agenda builder and papers (existing) | As today | One section, no standing items, no members-only, no breaks; submissions may be placed | as today |
| `GET/POST/DELETE /meetings/{m}/invitees[/{userId}]` | Officers read; secretary, `forums.manage` change | `{userIds[] ≤ 100}` → invitees `{userId, name, member: bool, addedAt, removedAt?}`. 422 `NOT_CLEARED`, `TOO_MANY`. In DRAFT or SCHEDULED | 150 ms |
| `POST /meetings/{m}/open-room` | Secretary, `forums.manage` | `{closesAt}` → room. 409 `NO_PAPERS`, `NO_INVITEES`; 422 `closesAt` `RANGE` | 300 ms |
| `POST /meetings/{m}/extend-room` | Secretary, `forums.manage` | `{closesAt}` (later, ≤ `maxDays` from opening) → room | 150 ms |
| `POST /meetings/{m}/close-room` | Secretary, `forums.manage` | → room (CLOSED) | 300 ms |
| `POST /meetings/{m}/withdraw` (E05's, extended) | Secretary, `forums.manage` | `{reason}` → CANCELLED | 300 ms |
| `POST /meetings/{m}/remind-reviewers` | Secretary, `forums.manage` | → `{reminded, at}`. 409 `REMINDED_RECENTLY` within the hour | 300 ms |
| `GET /meetings/{m}/room` | Officers; invitees (open: full; closed, or withdrawn after opening: their own sign-offs and item numbers only) | `{state, label, title, opensAt, closesAt, policy, items[] {itemId, number, title?, access, mayReview, mine?: {choice, comment?, revision, at}}, counts?, mayManage, canSeeSignOffs, mySignOff}`; each item also has `changedInRevision` (as built after T7) | 150 ms |
| `POST /meetings/{m}/items/{i}/sign-offs` | An eligible invitee | `{choice, comment?}` + step-up → `{signOff}`. 409 `ROOM_NOT_OPEN`, `SIGNOFF_CONFLICT`; 403 `NOT_ELIGIBLE`, `STEP_UP_REQUIRED`; 422 `comment` `REQUIRED`/`LENGTH`. Rate `ROOM_SIGNOFF_PER_USER` 30 a minute | 150 ms |
| `GET /meetings/{m}/room/sign-offs` | The secretaries and the chair (§3.1), not recused from the matter (rows of matters they are recused from left out) | `{items[] {itemId, number, rows[] {userId, name, state: PENDING \| APPROVE \| COMMENT \| DECLINE \| RECUSED \| REMOVED, comment?, revision?, at?, history[]}}}` | 200 ms (30 invitees × 10 matters) |
| `GET /me/review-rooms` | Anyone | Open rooms where the caller is an invitee: `{rooms[] {meetingId, label, title, committee, closesAt, timeZone, pending}}`, by `closesAt` | 150 ms |
| `GET /forums/{f}/review-rooms?state=` | Officers: all; invitees: theirs while open | `{rooms[] {meetingId, label, title, state, closesAt, timeZone, invitees, signedOff}}`, newest 200 (no cursor yet) | 150 ms |

### 3.1 Authorisation matrix
| Caller | create, invite, open, extend, close, withdraw, remind | room summary | papers, book, copies, annotations | sign off | tracker |
|---|---|---|---|---|---|
| Secretary in office | ✓ | ✓ | as officers (ADR-0075) | only if invited | ✓ (not matters they are recused from) |
| Chair (vice-chair without one) | 403 | ✓ | as officers | only if invited | ✓ (same) |
| `forums.manage` (no seat) | ✓ | ✓, without `counts` or `reminded` | as officers (clearance) | only if invited | 403 `SECRETARIES_AND_CHAIR` |
| Invitee, room open | 403 | ✓ | their own copy, by policy | ✓ per matter seen FULL | 404 |
| Invitee recused from a matter | 403 | ✓ (recused line) | without that matter | 403 `NOT_ELIGIBLE` on it | 404 |
| Invitee, room closed or withdrawn; removed invitee | 404 for changes | own sign-offs only (closed, or withdrawn after opening); 404 when removed | 404 | 409 / 404 | 404 |
| Committee member not invited, `forum.read`, outsider | 404 | 404 | 404 | 404 | 404 |
| Another tenant | 404 | 404 | 404 | 404 | 404 |

Others' sign-offs (the tracker, the summary's `counts` and `reminded`, the committee list's `signedOff`) are for the committee's secretaries and its chair (the vice-chair when it has no chair) in office: the owner's decision of 2026-12-22, "sign-offs visible to the secretaries and chair only; each invitee sees their own". `forums.manage` alone still manages the room (`mayManage`, invitees, "Remind now") without reading anyone's sign-off.

### 3.2 Audit events (ids, counts, hashes)
`room.created`, `room.invitees.changed` (added, removed ids), `room.opened` (closesAt, invitees, revision), `room.extended` (from, to), `room.closed` (by HAND or DEADLINE, counts per choice), `room.withdrawn` (reason SHA-256), `room.signoff` (item, choice, revision, comment SHA-256, supersedes, step-up time), `room.reminded` (kind, count). Opening the book is `book.copy.opened` as today.

### 3.3 Notices (`MEETING_` prefix for the meeting's second line, ADR-0074)
- `MEETING_ROOM_OPENED` to invitees (email too): committee, label, closes at; link `/meetings/{id}`.
- `MEETING_ROOM_EXTENDED`, `MEETING_ROOM_WITHDRAWN` to invitees (email too).
- `MEETING_ROOM_REMINDER` to invitees with a pending matter they may review, `reminderHours` before close and by hand.
- `MEETING_ROOM_SIGNED_OFF` to the secretaries in office not recused from the matter, not the signer: who signed off; the choice in-app only.
- `MEETING_ROOM_CLOSED` to the secretaries in office: counts per choice and pending.
- `MEETING_ROOM_PAPERS_CHANGED` (the book module's copy notice, as built 2026-12-22) to a reader whose copy's papers changed while the room is open: committee, label, closes at; link `/meetings/{id}?copy=mine`. Not for a first copy or a copy that only moved the closing time.
- Templates in English and Arabic.

### 3.4 RLS and migrations (expand only)
- `meeting/V13__review_rooms.sql` (after voting's V12; the lead renumbers): widen the kind, series and source checks; `meeting_invitee`.
- `forum/V13__rooms_policy.sql` (after book's V11 and director mode's V12): `forum_type_version.rooms`.
- `room/V1__sign_offs.sql`: `room_signoff`, `room_reminder`.
- Every table: `tenant_id` first in every key and index, composite foreign keys, RLS ENABLE + FORCE with the `(select current_setting('app.tenant_id', true))::uuid` policy; `memo_app` without DELETE; the grants above.

## 4. Behaviour notes
- **Late change while open:** a paper added or replaced makes a new revision; books and copies follow (E02), invitees get the copy notice in room words with "what changed". Sign-offs given on an earlier revision stay and show "on revision 1; the documents changed since" in the tracker and to the invitee.
- **Invite while open:** the INVITEE row triggers the book plan (`MeetingChanged` INVITEES, E01's debounce) and the opening notice to the new invitee. **Remove:** the row is removed; access ends at once (the paper rule), copies stop being served.
- **Close:** sign-offs freeze; `MEETING_ROOM_CLOSED`; submissions back to the tray; the book plan drops the invitees. Annotations stay in their tables, invisible to their authors (ADR-0081 invariant 2).
- **Step-up:** `StepUpCheck` with ADR-0036's approval window when `stepUpToSignOff`; `step_up_at` kept.

## 5. Performance and background work
| What | Budget | How |
|---|---|---|
| `GET …/room` | < 150 ms | the meeting's 404 path, the caller's `Visibility` (one rule query), latest sign-offs by index |
| Sign off | < 150 ms | eligibility (one rule query), one insert; the notice after commit |
| Tracker, 30 × 10 | < 200 ms | sign-offs of the room in one statement, invitees, recusals (`Recusals`), names |
| `/me/review-rooms` | < 150 ms | invitee rows of open rooms by `(tenant_id, user_id)`, pending counts in one grouped statement |
| `room-close`, `room-remind` | idempotent; tenant in the payload (`TenantTask`), system actor `system:room` | instance keyed by `ends_at`; a stale instance does nothing; retries by db-scheduler's default backoff |

## 6. Screens (boards first: the owner reviews T1 before T6 and T7)
- **R1 Committee "Review rooms" tab** (officers): Open, Drafts, Closed; "New review room".
- **R2 Room set-up** (draft): title, classification, closes at; Matters (upload a paper, "From the tray"); Invitees (committee members preselected, add others); "Open the room" with a summary.
- **R3 Room page for an invitee:** label, "Closes in 2 days (23 Dec, 17:00)", each matter with "Read" (opens E03's viewer with E04's tools at the matter) and "Sign off"; the sign-off sheet (Approve / Comment / Decline, comment box, step-up); "You approved on revision 1" with "Change"; the closed state.
- **R4 Tracker** (officers): matters × invitees with states, comments on demand, "Remind those pending", Extend, Close now, Withdraw.
- **R5 Home "To review"** card and the notices' landing.
- **R6 Committee type:** the "Review rooms" policy fields.
- Desktop and phone; 44 px targets; plain words; no "…" on actions.

## As built (T2–T5, 2026-12-21; book seams 2026-12-22)
- **Tables.** The invitee table is `meeting_room_invitee`, not `meeting_invitee`: E05's calendar invitations already own `meeting_invitee` (the plan's name would have collided). Migrations: `meeting/V13__review_rooms.sql`, `forum/V13__rooms_policy.sql` (written as V12 after the book lane's `forum/V11__book_policy.sql`; renumbered to V13 when this lane merged phase5/director, whose `forum/V12__director_mode.sql` took V12), `room/V1__sign_offs.sql`.
- **Kinds.** `MeetingKind(sits)`; `MeetingKind.SITTING` filters queries. Every E05 `CIRCULATION` guard was reviewed: meeting-only features use `sits` (invitations, replies, register, quorum, minutes, next meetings, analytics, member agendas, the sweep's meeting parts, the paper deadline); circulation-only ones stay. `MeetingAction` has a `scope` (MEETING, CIRCULATION, ROOM, ANY); room actions OPEN_ROOM, EXTEND_ROOM, CLOSE_ROOM, INVITE. Meeting lists (`page`, my meetings, forum lists) leave rooms out.
- **Access.** An INVITEE audience row makes the person a MEMBER of the room while it is SCHEDULED, never a READER; `PaperViewers` for a room: member = invitee, never members-only, guest, attendee or reader, `open` = SCHEDULED. Officers keep the meeting rule (they read a closed room).
- **Lifecycle.** `RoomLifecycle` (create through `POST /forums/{f}/meetings` with `kind` REVIEW and `closesAt`; open, extend, close by hand or deadline); withdraw is E05's endpoint (`room.withdrawn`, the reason hashed in the audit, no meeting notice). Opening publishes revision 1 quietly (the room module tells invitees), numbers it `R`, prompts declarations and sets the `room-close` task `{meetingId}:{endsAt epoch}`; the hourly meeting sweep closes any open room past `ends_at`. `closesAt` is an hour to `rooms.maxDays` from opening. Close and withdraw send placed submissions back to the tray with E03's `placing.released` (reason MEETING_CANCELLED, not a new DEFERRED reason).
- **Events.** `MeetingChange` gains ROOM_OPENED, ROOM_EXTENDED, ROOM_CLOSED, INVITEES; `RoomInviteesChanged(added, removed)` and `RoomClosed(byDeadline)` carry the detail.
- **Published API.** `ReviewRooms` (room, shared lock, invitees, invited, openRoomsOf, ofForum, matters, secretaries, eligible, requireForum, openClosingBy). Its queries of the meeting table are `RoomStore`'s. The room module reads views through `MeetingViewers` and recusals through `Recusals`.
- **Room module** (`com.memo.room`): `SignOffs` (share lock on the meeting so a close waits; 404 unseen, 409 ROOM_NOT_OPEN for those who knew it, 403 NOT_ELIGIBLE, 422 comment, step-up by `rooms.stepUpToSignOff`, 409 SIGNOFF_CONFLICT on the unique indexes), `RoomReads` (summary, tracker, mine, committee list), `RoomNotices` (in the change's transaction), `RoomReminders` (a `MeetingSweepStep`, hourly, not a separate `room-remind` task; "Remind now" once an hour), `RoomController`. Rate limit `ROOM_SIGNOFF_PER_USER` 30 a minute; `Idempotency-Key` on sign-off.
- **Notices.** `MEETING_ROOM_OPENED`, `_EXTENDED`, `_WITHDRAWN`, `_REMINDER`, `_SIGNED_OFF`, `_CLOSED`, each with an email template in English and Arabic; no title, matter, paper, comment or reason in any.
- **Policy.** `RoomPolicy(maxDays 30, reminderHours 24, stepUpToSignOff true)` on the type version (`rooms` jsonb), checked under `rooms/…`; the web form carries it through unchanged until T6's tab.
- **Book seams (built 2026-12-22 on phase5/rooms after it merged the book lane, `log/book-seams.md`).**
  - *Readers.* `PaperViewers` makes an invitee a member of the room only while it is SCHEDULED, so `BookSources.readers` (and `readerView`, `readerViews`) of a room is its current invitees while open and its officers in office always: a draft or closed room plans books for its officers only, an invitee removed or a closed room's invitees get no book or copy and their copies are not served (the copy rule reads the owner's view now). `BookPlanScheduler` re-plans on `MeetingChange.INVITEES`, `ROOM_EXTENDED` and `ROOM_CLOSED` (opening is `AgendaPublished`, withdrawal `CANCELLED`).
  - *Cover.* `BookRevision.kind`; `PlanBuilder` prints a room's mode line as "Review room · Closes Thursday 24 December 2026, 17:00 (Asia/Dhaka)" and sets the cover's `kind` "REVIEW", which the canonical form carries only when set, so meetings' and circulations' keys do not change. Extending a room changes its cover, so every reader's book and copy is made again.
  - *Copy notices.* `CopyNotices` tells a room's reader in the room's words (`MEETING_ROOM_PAPERS_CHANGED`, template `ROOM_PAPERS_CHANGED` in English and Arabic: committee, room number, closing time, link; never a title) and only when the lines or papers of their book changed since their previous copy: a person's first copy in a room tells nobody (the opening notice, or the notice of one invited while open, covers it), nor does a copy that only moved the closing time (the extension notice covers it). Each copy is still claimed once. `AgendaNotices` sends no "agenda published/changed" notice for a room (its later revisions reach readers through the copy notice).
  - *Sharing notes.* Unchanged code, decided: an invitee who is not an officer may name the room's officers only (`committeeReaders`: a room has no seated audience), so no invitee learns who else is invited (Q5's reasoning); officers may name every current reader. A closed room's invitees are no readers, so their notes and the notes shared with them stay hidden.
  - *Leak suites.* `com.memo.room` is in `PaperSurfaceRegistry.modules` and the ROOM surface (room page, tracker, sign-off, my rooms, the committee's rooms; "Remind now" an officers' endpoint with an officer probe) is probed on a planted room (`RoomPlanter`) in `PaperLeakIT` (people not invited, not named, not cleared; a hidden matter, a confidential one, a comment and the room's title as canaries) and `RecusalLeakIT` (the four viewers recused from a canary matter; the room page, tracker, sign-off, lists, "Remind now", agenda, paper and their book of the room). The sign-off endpoint has recusal columns (404 on the suite's planted meeting, which is not a room).
- **Review fixes (2026-12-22, `log/review-rooms.md`).** A room is open while SCHEDULED and before its closing time (`Rooms.open`), and every reader, the sign-off, "Remind now" and extend use that rule. Closing times are cut to the whole minute. Others' sign-offs are for the secretaries and the chair (§3.1). The declarations register leaves rooms out for anyone who is not an officer of the room's committee. Room notices go only to people cleared for the room, and a secretary is told of a sign-off, or given closing counts, only for the matters they see in full and are not recused from. "Remind now", invitee changes and the close lock the room's row; the close locks the placed submissions first. The sweep closes each room under its own savepoint. The tracker and the invitees list show one row per person. A person invited to an open room is asked to declare. The tray respects the 20-matter cap. The committee list is chosen in SQL. Upgrade: do not create a review room until every node runs this release, because an older node cannot read the REVIEW kind (review N12).
- **Left for later.** Committee list has no cursor (newest 200). Invitee add/remove takes no `Idempotency-Key` (adding twice is a no-op; removing twice is 404). The close audit has no per-choice counts (the closing notice has them).

## As built (T6–T7, 2026-12-22)
- **Screens.** `web/src/features/rooms/`: `RoomsTab` (R1), `RoomPage` (the page for a REVIEW meeting at `/meetings/{id}`, and `EndedRoom` for an invitee's 404), `OfficerRoom` (R2 set-up, R4 tracker; the agenda builder's context, item sheet, tray and Publish reused for the one section), `RoomDialogs` (open, extend, close, withdraw/discard, remind), `InviteeRoom` (R3), `ToReview` (R5, Home and director mode); `forum-types/RoomPolicyTab` (R6). Catalogue parts `rooms`, `roomsToReview`, `roomPolicy`.
- **API additions.** `RoomSummaryResponse`: `forumId`, `committee`, `timeZone`, `endedAt` (closed: `endsAt`; withdrawn: the meeting's `updated_at`), `reminded` (officers: the last "Remind those pending", from the BY_HAND reminder rows). `MyRoomResponse.title`. An invitee keeps the summary of a room that closed, or was withdrawn after it opened, with only their own sign-offs. After the review (2026-12-22): `canSeeSignOffs` (the caller may read the tracker: a secretary in office or the chair), `mySignOff` (the caller is a current invitee who may sign off on a matter now or has signed off: an invited officer gets their own sign-off part too), `RoomMatterResponse.changedInRevision` and `TrackerMatterResponse.changedInRevision` (the revision in which that matter's papers last changed, or it was first published: "the documents changed since" compares a sign-off's revision with it, not with the room's latest revision). `reminded` follows `counts`: the secretaries' and the chair's only. `endedAt` is the closing time from then on, even before the close runs.
- **Not built.** Editing a draft's title, classification or closing time after creation (the meeting EDIT action is refused for a room); Read for officers in a draft.
