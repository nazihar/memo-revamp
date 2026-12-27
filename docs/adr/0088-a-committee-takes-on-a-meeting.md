---
status: accepted
date: 2026-12-27
deciders: owner (the plan and the drawings, 2026-12-27), lane 3
---

# 0088 — A committee takes on a meeting that had none

## Context and problem statement
A meeting can be held without a committee (ADR-0085). When it turns out to need a formal decision, its organiser wants a
committee to hold it without typing it again. The organiser has no rights in that committee, and the committee's rules
(level, chair's agreement, minutes, quorum) must not be weakened by the way a meeting came to it.

## Decision drivers
- A committee's meetings are its secretary's: nobody else puts one on its calendar.
- What was already sent to people is not rewritten under them.
- Nothing becomes visible to more people than its organiser named, or below the committee's level.

## Considered options
1. Before the invitation the meeting itself becomes the committee's; after it, the committee holds a new meeting that carries on.
2. Always copy into a new meeting.
3. Let the organiser set a committee directly.

## Decision outcome
Chosen option: 1, asked of the committee and answered by its secretary.

- **Asking.** The organiser asks any active committee within their level that has a cleared secretary; one question at a time.
  An organiser who is that committee's secretary has it at once. The request opens the meeting to nobody: the secretary sees a
  card with the title, the date, who asks, the guests and how many items and papers there are.
- **Answering.** Only the committee's secretaries, cleared for the resulting level; not `forums.manage`. Declining needs a
  reason the organiser reads, and leaves the meeting as it was. Sending or discarding the draft ends the question.
- **Before the invitation** (`BECOME`) the row changes hands: committee and pinned type version set, organiser cleared, level the
  higher of the two. The organiser's items go into the committee's standard agenda, where new items land.
- **After it** (`CONTINUE`) the secretary sets a date and a new meeting starts from the committee's standard agenda with the
  chosen items and papers. The first meeting stays as it is; each links to the other for those who may open it.
- **People.** The organiser and those invited are guests of the committee's meeting, unless they sit on it, are not cleared for
  its level or have a closed account.
- **Restrictions** narrow to the people the committee's meeting is for. If nobody is left, a carried item stays behind; in a
  draft that changes hands it keeps the names it had, so it opens to nobody new.
- **Papers** go along as the same file. It opens through either meeting, and takes no new version while both carry it.

### Consequences
- Good: a committee's meeting is the same thing however it began; no rule of `meeting`, `minutes` or `voting` has an exception.
- Good: the first meeting's record, answers and what was agreed are untouched.
- Bad: after acceptance the organiser does not see the draft until its agenda goes out. The notice says so.
- **Memos** follow ADR-0086: at a committee a memo is a submission. When the secretary accepts, each memo on the agenda is
  sent for discussion in the organiser's name, or is the submission the committee has waiting already. So it goes only if it
  was submitted and the organiser may share it (author, co-author, approver); otherwise it stays behind, off the agenda in a
  meeting that itself becomes the committee's. The organiser reads which and why before asking, and nothing of a memo closed
  to them. Asking sends nothing.

### Confirmation
`CommitteeRequestsIT` (every rule above, refusals, another organisation, double submit, two answers at once), the
authorisation matrix, `PaperSurfaceRegistry`, `AuditActionCatalogueTest`.

## Pros and cons of the options
### Always copy
- Good, because there is one path.
- Bad, because a draft nobody has seen would leave a second, dead meeting behind.

### The organiser sets the committee
- Good, because it is one step.
- Bad, because anyone could put meetings on a committee's calendar and open them to its members.

## More information
Builds on ADR-0060 (meetings), ADR-0061 (papers), ADR-0085 and ADR-0086. Drawing: `docs/design/web-ui/memo-meeting/`, board 8.
