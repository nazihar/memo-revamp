---
status: accepted
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead decided the open questions in `epic-09-review-rooms/log/plan.md`; the owner accepted the rooms boards R1–R6 as recommended (2026-12-22); proposed 2026-12-21, accepted at the Phase 5 close (2026-12-23)
---

# 0083 — Review rooms: a meeting of kind REVIEW, invitees, and advisory sign-offs

## Context and problem statement
A committee sometimes reviews documents outside its meetings, for example a credit committee reviewing a large loan. The secretary opens a room for a set time, invites named people, they read and annotate the documents in the secure viewer, and each signs off (approve, comment, decline). The secretary is told of each sign-off and of the close. The book lane (ADR-0075, 0078, 0080, 0081) built books, watermarked copies, the viewer and annotations for **meetings**; recusal (ADR-0062) and the paper rule (ADR-0061) are per agenda item. Research: `phase-5-board-governance/epic-09-review-rooms/research.md §2`.

## Decision drivers
- Reuse one paper rule, one recusal rule and one copy pipeline; no second access rule to keep in step.
- Least privilege: only invitees read, and only while the room is open.
- A sign-off is not a decision: decisions stay ADR-0065's (meetings) and ADR-0076's (circulations).
- The record is append-only (`AGENTS.md §3.3`).

## Considered options
1. **A room is a meeting of kind REVIEW**, its documents are agenda papers, and sign-offs live in a new `room` module.
2. **A new `room` module with its own documents**, copies, rule and annotation anchor.
3. **A room is a circulation of form APPROVAL** (ADR-0076).

## Decision outcome
Chosen option 1.

- **The room:** `MeetingKind.REVIEW`. Its own number series (`MCC R1/2026`). Mode ONLINE with no place, as a circulation. `starts_at` is when it opened, `ends_at` when it closes. One agenda section, "For review", not members-only; items are the matters, with uploaded papers or a placed submission.
- **States** (on `MeetingStatus`): DRAFT → SCHEDULED (shown "Open") → CLOSED; DRAFT or SCHEDULED → CANCELLED (shown "Withdrawn"). Actions OPEN_ROOM, EXTEND_ROOM, CLOSE_ROOM (by hand, or the system at `ends_at`); CANCEL shared. Never reopened.
- **The audience:** the invitees only, as a new audience source INVITEE; no roster rows. In the paper rule an invitee counts as a member, and a room is "open" for non-officers **only while SCHEDULED**. Officers (secretaries and the chair in office, `forums.manage`) see the room in every state, as for meetings.
- **Meeting-only features** are refused or left out by one property, `MeetingKind.sits` (ORDINARY, SPECIAL), replacing E05's `== CIRCULATION` checks. A room also refuses votes and hand decisions (409 `REVIEW_ROOM`).
- **Books, copies, the viewer, print policy and annotations** are the book lane's, unchanged: a room's documents are papers of its book. No new annotation anchor kind (amends ADR-0081's note). A closed room's readers are its officers only, so invitees' copies stop being served at close.
- **Recusal:** declarations per item as ADR-0062, with the prompt sent at opening. A recused invitee cannot sign off on that item.
- **Sign-offs** (module `room`): per item and invitee, APPROVE, COMMENT or DECLINE with an optional comment (required for COMMENT and DECLINE), append-only; the latest stands. Given only while the room is open, by an invitee who sees the item in full; step-up as for votes (committee type's `rooms.stepUpToSignOff`, on by default). Each records the revision it was given on. They are advisory: no pass rule, no resolution, nothing released to the memo.
- **Who sees sign-offs:** the invitee their own; officers not recused from the item, everyone's with comments.
- **Notices:** invitees when a room opens, is extended or withdrawn, and before it closes; the secretaries in office on each sign-off and at the close. Labels only, never titles or comments, in emails.
- **Submissions:** a submission placed in a room goes back to the tray (DEFERRED) when the room closes or is withdrawn, so the matter goes on to a meeting or a circulation.

### Consequences
- Good: the room's documents get watermarked copies, the viewer, print policy, annotations, recusal and the leak suites with no new pipeline.
- Good: access ends by itself at close; the record (revisions, sign-offs, audit) stays.
- Bad: a third meeting kind; the guards must use `sits`, and every new meeting-only feature must check it.
- Bad: E09 needs both the book lane and the voting lane on master.
- Follow-ups: a sign-off register as a PDF record if a client asks; rooms in director mode (E08) through `/me/review-rooms`.

### Amendments to other ADRs (written in them when E09 closes)
- ADR-0060: a third kind, REVIEW, with its own series and states.
- ADR-0061: the INVITEE audience; a room is open to non-officers only while open.
- ADR-0062: new surfaces (the room, sign-offs, the tracker, room notices) in the leak suite.
- ADR-0075: a closed room's readers are its officers; the cover says "Review room" and the closing time.
- ADR-0081: "E09 adds an anchor kind" no longer holds.

### Confirmation
- State-machine tests for every allowed and forbidden room and sign-off transition.
- The matrix `p5-e09-rooms.yaml`, cross-tenant tests, and the room surfaces in `RecusalLeakIT` and `PaperLeakIT` (canaries in a hidden item title and in a comment).
- An uninvited committee member and an invitee after close get 404 on the room's papers, book, copies and annotations.

## Pros and cons of the options
- **Option 1:** + one rule, one pipeline, existing leak suites; − a third kind and its guards; depends on two lanes.
- **Option 2:** + clean module; − duplicates the book lane and the paper rule, a new anchor kind, a new leak suite.
- **Option 3:** + least code; − a sign-off is not a vote, circulations take the whole committee, bends ADR-0076.
