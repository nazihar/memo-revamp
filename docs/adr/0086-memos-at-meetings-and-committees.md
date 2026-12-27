---
status: accepted
date: 2026-12-27
deciders: Claude (agent); the owner approved the plan and the memo boards ("Yes, build them as drawn", 2026-12-27)
---

# 0086 — Memos at meetings and committees

## Context and problem statement
Until now a memo reached a committee only through a step of its workflow, and an agenda carried a memo only as that step's submission. The owner wants a memo and a meeting to stay whole and be connected by the agenda, with restrictions only where a workflow or a committee sets them. Who may put a memo in front of people who cannot read it, what do they then see, and what happens when the memo changes?

## Decision drivers
- Nobody reads a memo because someone who may only read it put it on an agenda.
- A discussion never holds up or replaces an approval.
- People at a meeting never read an old version without knowing.
- One queue for a committee's secretary, one paper rule for every meeting (ADR-0061).

## Considered options
1. **The memo's papers on the agenda, opened to named people by someone who may share the memo.**
2. Share the memo with everyone invited (`memo_share`). They would also read its notes and history, and keep reading it after the meeting.
3. Copy the papers as uploads. Nobody would learn that the memo changed or was withdrawn.

## Decision outcome
Chosen option 1.

### Sent to a committee for discussion
- The author, a co-author or an approver sends a submitted memo to any active committee within their level. Everyone may list the names of those committees; nothing else about them is shown.
- It is a `forum_submission` like the workflow's, without a step (`sent_by` in place of `step_id`), so the secretary has one queue. The approvals carry on, and its outcome never touches them.
- One open discussion per memo and committee; a second is refused with `ALREADY_THERE`.

### On an agenda
- Any reader of the memo who may edit the agenda adds it. When everyone at the meeting reads it already, or the person adding it may share it, it is open at once; adding is then the confirmation. Otherwise its author, co-authors and approvers are asked, and the first answer counts.
- An answer covers the people it named and nobody else. Someone invited later is asked about on their own. People below the memo's level stay out and cannot be let in.
- Until a person is covered the server gives them "A memo" with no title, number or papers, on every read path, because the condition is part of the paper rule.
- The people asked see who organises the meeting, its date and the people, not its title.
- A person who reads the memo through a unit grant reads it at the meeting for as long as they hold the grant; when somebody else adds it they are asked about like anyone, because another person's grants are not evaluated.
- An answer stays with the memo at that meeting: taken off and put back, nobody is asked, reminded or let in again. A sharer's own change lets in only the people that change is about.
- The papers are the memo's document and attachments, never its final record, which also shows notes and approvals. An attachment raised above a person's level closes for them at once, in earlier revisions too.
- On a committee's agenda a memo is always that committee's submission. A secretary who only reads the memo cannot add it there (409 `MEMO_NOT_SHARED`): its author, a co-author or an approver sends it.
- It comes for discussion, with all its papers; the organiser unticks those the meeting does not need.
- After a "Don't allow" the only way in is sharing the memo itself.

### When the memo changes
- "Changed" is a new version submitted, or an attachment added or removed; what the author does while the memo is with them counts once it is submitted, and an approval is not a change. The agenda that went out gets a new revision with the memo's papers only, never the organiser's other unfinished edits.
- "Withdrawn" is withdrawn, discarded or cancelled. The item stays so that the agenda adds up, and its papers close. The organiser may keep it as a plain item; while the title is still the memo's subject and somebody there may not read the memo, it needs another title first (`TITLE_IS_THE_MEMOS`).

### In the approvals
- A committee can be a step of a memo's route: planned by the author, or asked by the approver whose turn it is with one question. It is the workflow's own committee step, so its outcomes are the ones a committee type already has.
- Asked by an approver, the memo waits and then comes back to that approver, who still decides. The approvals already given in that step stay. Rejected or returned ends the round.
- Whoever holds the position or role when the committee has decided gets the approval back, or their substitute; when nobody does, it waits for an administrator.
- When a returned memo resumes where it was returned, a committee the author added before that place is asked first.
- Where the memo's type fixes the route or restricts who may approve, a committee can only discuss it.
- Data: memo V29 (`memo_route_entry.forum_key`), forum V15 (`forum_submission.asked_by`).

### On the memo's page
- A meeting without a committee is listed only for people who may open it, unless the organiser ticks "Show this on the memo" on what was agreed. The tick is off by default.

### Data
Meeting V16: `meeting_item_memo` holds what the agenda knows of the memo (its files, the last change, a withdrawal, the last reminder), and `meeting_item_memo_person` one row for each person asked about, with the answer. They replace the single confirmation V15 had room for. Forum V14: a submission without a step, sent by a person.

### Consequences
- Good: a leak needs a failure of the one paper rule, which has a registry of surfaces and a property test.
- Good: papers at a meeting never open the memo's notes or history.
- Bad: every read of an agenda that carries a memo checks one more table.

### Amendments to other ADRs
- ADR-0059: a submission may be a person's, for discussion only, beside the workflow's.
- ADR-0061: the paper rule has one more condition, for an item that carries a memo without a submission.
