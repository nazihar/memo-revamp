# Step 2 brought together: log (2026-12-24)

Memos, Meetings and Administration joined on one branch for one pull request. What each group built is in its own folder:
`../../memos/log/handoff.md`, `../../meetings/log/handoff.md`, `../../administration/log/`. The two nightly failures and the
document server's restart are in `nightly-fixes.md`.

## Joined
- Migrations did not clash: memo V26, identity V7, meeting V14.
- The audit catalogue (Administration) did not know six events of the other two groups: `memo.copied`, `memo.restored`,
  `memo.reminder.sent`, `memo.document.started`, `memo.document.copied`, `meeting.agenda.chair_asked`. They have words now.
  `meeting.agenda.released` read "Agenda sent to the chair"; it means the meeting was cancelled, and says so.
- The patterns gallery has a third `h1` (an editor's header); the page sweep expects three there.
- "Some files are still being added" stayed on an action's form after the files were in. It goes now. Two browser tests sent
  their form while files were on their way; they wait until each file is attached.

## Read through for security
- Whoever drafts or approves the delegation of authority may read the workflow builder's catalogue. It holds names only
  (attributes, memo types, roles, queues, published fragments, step types), is read-only, and opens nothing else.
- A changed address takes a fresh step-up, is proved by a link that works once, and is told to the old address. The
  remaining risk of one administrator who also resets two-step sign-in is accepted in `../../administration/threat-model.md`.
- Finding a memo, the open tasks' search and the email log take their words in the body, and the read rule or the
  administrator's clearance is part of the query.
- New tables have forced row-level security; reminders can only be added.

