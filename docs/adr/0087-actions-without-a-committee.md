---
status: accepted
date: 2026-12-27
deciders: Claude (agent); the owner approved the plan and the actions boards ("Yes, build them as drawn", 2026-12-27)
---

# 0087 — Actions without a committee

## Context and problem statement
Actions (ADR-0067 and Phase 4 E07) belong to a committee: its secretary raises, verifies and closes them, and its members see them. The owner's rule for less structured organisations is that every feature is open to all, and restrictions come only from a condition such as a workflow or a committee. A meeting without a committee (ADR-0085) and a memo must be able to give actions. Who then verifies one, and who may see it?

## Decision drivers
- One action, one lifecycle, one Actions page; no second kind of task.
- Nothing about a private meeting or a memo reaches a person who may not open it, and administrators have no way round that.
- Every action given to someone else is still checked by a second person.

## Considered options
1. **The same action with an organiser in the committee's place.**
2. A hidden "general" committee that everyone belongs to. Its members and `forums.manage` would see every action.
3. Memo tasks as a feature of their own. A second list, second reminders, second rules.

## Decision outcome
Chosen option 1.

- **Belongs to:** `forum_id` or `organiser_id`, exactly one, held by a check. The organiser is the meeting's organiser, or whoever gave the action from the memo, and has the secretary's part: verify, answer a date request, change the owner, edit, cancel, reopen.
- **Who may give one from a memo:** its author, co-authors and approvers, once it was submitted. An action never holds the memo up and never approves it.
- **No draft:** created and sent in one transaction. Numbers "A14/2026" from one gapless series per calendar year for the organisation.
- **Verification:** its own seeded definition `action-item-organiser`. The organiser verifies; when their account is closed, the memo's author does. An action given to oneself closes when it is marked as done, and its timeline entry and audit event say that nobody else checked it.
- **Who sees it:** people cleared for its level who are its organiser, its owner, a contributor, or the person who closed it or sent it back. `forums.manage`, `forum.read` and an invitation to the meeting never open one; everyone else gets 404.
- **Its task is private too:** no list, search, count or team view of other people's tasks has it, an administrator can neither reassign, release nor cancel it (404), and a substitution does not reach it (`WorkflowSubject.privateItems`). Reassigning it would open it. An owner who is away is replaced by the organiser, who can change the owner.
- **Where it is from:** the stored label is only "A memo" or "A meeting". The number, subject or title is looked up at read time, for readers who may open the source. Emails and notices never name it.
- **Left to committees:** risk acceptance, superseding, a colour set by hand, holding back from the report, evidence and overdue rules by type. Defaults apply instead.
- **A meeting handed over** takes its open actions to the new organiser, and the timeline says so; the new organiser is no longer a contributor of them. One stays: an action already marked as done whose owner is the new organiser is still verified by the one it was marked done to, as nobody verifies their own work. An action above the new organiser's level stays as well; once its organiser has left or lost the level, the next hand-over takes it. A meeting made formal leaves earlier actions with the organiser.

### Consequences
- Good: reminders, escalation, updates, evidence, follow-up memos and audit work unchanged.
- Good: a leak needs two mistakes, since the source's name is not in the row.
- Bad: every reader of `forum_id` in the module must handle its absence; the access matrix (`m-actions.yaml`) and `ActionAccessArchTest` guard this.
- Bad: the organisation's administrators cannot list these actions or free one that is stuck; only counts in the audit trail show them.

### Amendments to other ADRs
- ADR-0067: an action may have an organiser in place of a committee.
