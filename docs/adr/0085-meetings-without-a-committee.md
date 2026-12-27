---
status: accepted
date: 2026-12-27
deciders: Claude (agent); the owner agreed the plan, the administrator's hand-over and the boards (2026-12-27)
---

# 0085 — Meetings without a committee: one meeting record, owned by its organiser

## Context and problem statement
Until now a meeting belonged to a committee, and everything about it followed from that: who sees it (the seats), who runs it (the secretary), how its agenda, quorum, votes and minutes work (the committee type's policy). Companies with less structure also meet: three people about a supplier. The owner's rule: every feature is open to everyone, and a restriction comes from a condition, here the committee. The structured meeting must stay exactly as it is.

## Decision drivers
- Nobody but the organiser and the people invited may learn that such a meeting exists, whatever they hold.
- A committee's meeting keeps its behaviour and its tests.
- One agenda, one paper rule and one page, not a second kind of meeting beside the first.
- Later the same meeting must be able to carry memos, actions and a move to a committee.

## Considered options
1. **One meeting record whose committee is optional**; without one it has an organiser.
2. **A separate "informal meeting"** with its own tables, agenda and pages.
3. **A hidden committee per meeting**, with the organiser as its secretary.

## Decision outcome
Chosen option 1.

- **The record:** `meeting.forum_id` may be null. A meeting has either a committee and its type's version, or an `organiser_id`, never both and never neither (a check constraint). Kinds REVIEW and CIRCULATION, labels and numbers exist only with a committee.
- **Access is decided from the meeting, never from a committee's id.** `MeetingAccess` gives two more relations: `ORGANISER`, and `INVITED` from the invitation on. `forums.manage` and `forum.read` open a committee's meetings only. Clearance is checked at every read, as everywhere. To everyone else each endpoint answers exactly as for a meeting that does not exist.
- **The paper rule is unchanged** (ADR-0061): the organiser reads as an officer, an invited person as a guest whose reading does not end, since nobody approves minutes. A paper above someone's level is counted (`hiddenPapers`), with no name, page count or level. Its file answers 404 at the files endpoints.
- **Two ports.** `Meetings` and `MeetingViewers` stay committee-only: other modules (minutes, voting, book, room, analytics, registers) never meet a null committee, and answer 409 `NO_COMMITTEE` to someone who sees the meeting. `OpenMeetings` is the port for what works without one.
- **Its agenda has the built-in policy:** starts empty with one section, no chair's agreement, no deadline, no consent or closed sections, no standing items. Sending the invitation schedules the meeting and publishes revision 1 in one step. A later change waits until it is sent.
- **What was agreed** is plain text per item (`meeting_agreed`), written by the organiser from the start of the meeting. It is not a decision: no number, no register, and it resumes no memo. Only the organiser reads it until they share it, once, after the meeting. Before that a change replaces the text. After it the table is append-only (a trigger): a change is a new row that names the one it corrects.
- **Handing over:** the organiser hands the meeting to someone already invited, active and cleared, and stays invited. When an organiser's account is closed, or they lose the clearance for the meeting (owner, 2026-12-27), a holder of `forums.manage` may pass the meeting on, seeing its date and the people's names, and "not possible" without the reason. `meeting_organiser_change` keeps each change. The event `MeetingOrganiserChanged` carries both people.
- **The audit** keeps ids and dates. Titles, places, links, reasons, notes, item texts and what was agreed are stored as SHA-256, because an auditor is not invited.
- **Emails and notices** name the organiser and the date. Only the invitation and its calendar entry carry the title and the place, as a calendar needs them.

### Consequences
- Good: agenda, papers, replies, reminders, live updates and the calendar work without a second implementation.
- Good: a committee's meetings run the same code as before; two test helpers changed, only for a type that is now optional.
- Bad: `forumId` is optional in the API's meeting responses, so clients must handle its absence. The iOS app does not read meetings yet.
- Bad: every new place that reads `meeting` must say what it does without a committee. The type makes the compiler ask, and `OpenMeetingAccessIT` calls every endpoint of the authorisation matrix that names a meeting.
- Neutral: an administrator cannot help with such a meeting while its organiser can run it.

### Confirmation
- `OpenMeetingAccessIT`: every endpoint naming a meeting for six kinds of outsider, compared with an unknown id; lists, search, registers, analytics, files, uploads, the live stream, the audit, the emails and another organisation.
- `OpenMeetingsIT`: the whole life, double submit, lost updates, two hand-overs at once.
- `PaperSurfaceRegistry.open`: a new endpoint of the module that is registered nowhere fails the build.

## Pros and cons of the options
- **Option 1:** + one agenda, rule and page; + memos, actions and a later committee fit; − optional committee fields.
- **Option 2:** + the committee code is untouched; − a second agenda, paper rule, calendar and reminders to keep in step, and no way on to a committee.
- **Option 3:** + no change to the record; − hidden committees would appear in registers, pickers, analytics and to everyone holding `forum.read`.
