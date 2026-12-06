---
status: accepted
date: 2026-12-06
deciders: agent (gate delegated by the product owner, redesign overview §11 Q2)
---

# 0074 — Notification context at read time

## Context and problem statement
The redesign's Notifications board gives every notice a second line: the memo's subject and the step, when a task was due, the note that mentions you and who wrote it, the meeting's number and time, the action's title, the unit of a granted role, the browser of a new sign-in (NOTES 7). Today a notification stores `params` (the reference, the committee, a date, the organisation) and a `link`. The same `params` feed the email outbox, and by design they never hold a memo's subject, a remark or an action's title (`AGENTS.md §3.4`, `MemoNotifier`, ADR-0067). Notifications are kept 13 months. Research: `docs/plan/web-redesign/epic-06-finding-account-org/research.md` (E06-b, Q4).

## Decision drivers
- A notice must never show what its reader may no longer read: access is taken away (a share revoked, a clearance lowered, a recusal declared), and notes are corrected.
- Emails and the outbox keep carrying no subject, remark or title.
- The `notification` module stays a base module: it must not depend on `memo`, `meeting`, `minutes`, `actions` or `authz`.
- The list stays fast: a page of 50 within 80 ms p95.
- Expand-only: no backfill; old rows simply have less context.

## Considered options
1. **Snapshot:** write the subject, excerpt and title into `params` when the notice is made.
2. **Read time:** keep `params` as they are (plus ids), and compute the second line when the list is read, through a provider interface each module implements, checking the reader's access then.
3. **No second line:** correct the board.

## Decision outcome
Chosen option: **2**.

- `notification` publishes `NotificationContextSource`: given the reader and a page of items (id, kind, `params`, `link`), a source answers a `NotificationContext` for the items it knows. `memo`, `meeting`, `minutes`, `actions` and `authz` implement it. Each source checks the reader's access **now**, with the rule of the page the link opens, in one batched query per page; anything the reader may not read gets no context.
- `NotificationView.context` carries typed, optional fields: `subject`, `step`, `dueAt`, `excerpt` and `excerptBy` (the mentioning note's current text, at most 140 characters, only if the reader may read that note), `meeting`, `startsAt`, `timeZone`, `guest`, `actionTitle`, `unit`.
- Two ids join `params` at write time so the sources can find their object: `noteId` on `MEMO_MENTIONED` and `unitId` on `ROLE_GRANTED`. No text is added to `params`; email templates are unchanged.
- The sign-in notice's browser and system are read from its existing `device` line by the web; no place (no GeoIP).
- A source that fails leaves its items without context and is logged; the list still answers.

### Consequences
- Good: a notice never shows more than its reader may read now; corrected notes and renamed units read as they are now; emails are unchanged; old rows need nothing.
- Good: the module boundary holds: dependencies still point at `notification`.
- Bad: the list does more work per page (one query per source); measured by `NotificationPerformanceIT` against the budget.
- Bad: a notice whose object is gone or unreadable loses its second line silently; the first line, from `params`, still says what happened.

### Confirmation
`NotificationContextIT` (each source; access taken away after the notice; a corrected note; a failing source; the outbox rows hold no text), `RecusalLeakIT` extended to `context`, `NotificationPerformanceIT`, the matrix `r-e06-finding.yaml`.

### Implementation notes (E06 T2)
- `NotificationContexts` asks each source for the kinds it names, once per page, and merges the answers. Each source runs inside a JDBC savepoint: a failed statement is rolled back to it, so the page and the other sources go on.
- A task's step and due time come only from the reader's own open tasks (`WorkflowQueries.myTasks`); a task the reader no longer holds shows the subject only.
- A mention reads its note by `noteId`, or the newest correction of it, and the author's name now. A mention written before E06 has no `noteId` and shows the subject only.
- Meetings and minutes read the meeting through `meeting.MeetingNotices`, which applies the meeting page's rule (`MeetingAccess.relations`); the minutes notices name the meeting only. Actions apply the tracker's rule per committee.
- A role names its unit through `org.OrgNames`; a role for the whole organisation has no second line.

## Pros and cons of the options
### 1. Snapshot
- Good: the cheapest read.
- Bad: the text goes into the outbox and stays for 13 months after the reader's access ends; a corrected note stays stale; it breaks the rule that emails carry no subject or title, unless the outbox gets a second, filtered copy.
### 2. Read time
- Good: access checked when it matters; nothing new stored.
- Bad: more work per page; an SPI for every module that makes notices.
### 3. No second line
- Good: nothing to build.
- Bad: the board's main help on the page is lost (NOTES 7, approved in the overview).
