# Feature updates, Memos group: plan

Items 27, 13, 1, 26, 29, 28, 3 and 25 of the owner's list ("memo feature updates", agreed 2026-12-23/24). Branch
`updates/step-2-memos`. The list says what each item does; this page says how it is built. No new dependency.

## Order
1. The backend, one commit per item, with its tests; then the contract and the web client, regenerated.
2. The screens, on top of the shared look, one e2e spec for the group's journeys per item.

## Design

| Item | API | Rules |
|---|---|---|
| 13 Missing things before submitting | `GET /memos/{id}/submit-check` answers the problems Submit (or Resubmit) would refuse now, in the same `field` / `code` / `message` form, plus `document` or `attachments` `BEING_EDITED`. The memo's view carries its type's attachment rule (`attachmentRules`: required, how many, the note) while its author holds it. | Author only (404 otherwise). One function gathers the problems for the check, submit and resubmit, so they cannot disagree. The check reads only: nothing is audited or numbered. Submit still checks everything again. |
| 1 Write in the browser | `POST /memos/{id}/document/blank`; action `WRITE_DOCUMENT`. | Author of a draft or returned memo without a document, whose type has no template, where the editor is on. The page opens with memo type, subject, classification, author and date. The file goes through the ordinary upload (scan, limits, audit). |
| 26 Use as a starting point | `POST /memos/{id}/copy` with `typeId` (optional) and `copyDocument`; action-like flag `canCopy` on the view. Answers the new draft's id and what was left out. | Reader of the memo with `memo.create`. Classification: the source's level, or the type's when higher; never lowered. The caller's clearance decides as for any draft. Attachments, copies, links, notes, interests and co-authors are not copied. Approvers who can't approve the new draft are left out and named. Audited `memo.copied` on the new memo with the source's id. |
| 29 Discarded drafts | View `DISCARDED` of `POST /inbox/memos/query`; `POST /memos/{id}/restore`; action `RESTORE`. | List: the author's and co-authors' own. Restore: the author only, DISCARDED to DRAFT, guarded on the version, audited `memo.restored`. Discarded memos stay out of Ended and of links; search is unchanged. |
| 28 Find a memo to link | `POST /search/memos` (part of the number, subject, author's name; without words, the memos the person opened last). `LinkRequest` also takes the memo's id. | Only memos the caller may open: the search's own read rule, checked again when linking. Drafts, discarded memos, the memo itself and those already linked are left out. Rate limited and audited as search. |
| 3 Verify approval records | `POST /memos/{id}/approvals/check` and the minutes' check need `audit.read` as well as access to the memo or the meeting. | 403 for a reader without it; 404 without access, as before. |
| 25 Remind a slow approver | `POST /memos/{id}/remind`; `reminder` on the view (last sent, whether one can be sent now); reminders in the memo's history. Memo type version setting `stepDueDays` (working days, empty = off). | Action `REMIND`: the author, while the memo is in review and a person holds it; once per calendar day of the organisation, by a unique key. Audited `memo.reminder.sent`. The limit covers steps whose workflow sets none; the workflow's own limit wins. With a limit: a reminder one working day before (limits of 2 days or more), overdue at the limit, repeated after 1 and 3 working days. |
| 27 Several files at once | None: the upload API already takes one file a request, each scanned on its own. | A reusable upload queue: 3 at a time, one line per file, limits checked before sending, a refusal keeps the others, a lost connection keeps its idempotency key for "Try again". |

## Data
`V26__reminders_and_step_days.sql` (memo): append-only `memo_reminder` (tenant, memo, day, sender, time, how many people; unique per
memo and day; row-level security) and `memo_type_version.step_due_days`. The limit is read from the type
version the memo was submitted under, so a later change to the type never moves a running memo's times. Expand only.

## Threats looked at
- **Copying across classification** (information disclosure): the level is never lowered; reading the source and its document is
  checked as for opening them, and both are audited.
- **Finding memos by guessing** (28): the read rule is part of the query, not a filter after it; a memo the caller can't open
  is not counted either. Searches with words are audited as every search is.
- **Pestering** (25): one reminder a day for the memo, enforced by the database, not by the button.
- **Undoing a discard** (29): only the author, and only while the memo is DISCARDED; a memo that was once submitted never is.
- **Check as an oracle** (13): it answers only the author, and nothing Submit would not have told them.

## Tests
Each endpoint: happy path, wrong person (404/403), another organisation (the cross-tenant probes), double submit with one
`Idempotency-Key`, the audit event. By item also: 13 the check equals submit's refusal for every code; 26 left-out approvers and fields,
type switched off, level raised; 29 list per person, Ended without them; 28 number part, author, privacy, recents; 25 the once-a-day rule
at midnight in the organisation's time zone and two at once, the workflow's limit wins, off by default. Web: unit tests for the
queue and each screen; one e2e spec per item where it has a screen, with the accessibility checks.
