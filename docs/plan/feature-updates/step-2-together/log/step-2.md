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
- Lists on phones: a value that wrapped was split from its label and its dot. The words now flow, the dot after the last one.
- Two build checks only showed once the groups were together or the whole build ran: the memo's workflow subject passed the
  function limit, and a log line named a memo id from the request. For step 3: run CI's own backend build
  (`./gradlew build -x :backend:test :backend:spotbugsMain`) before the pull request; the commit hook does not.

## Read through for security
- Whoever drafts or approves the delegation of authority may read the workflow builder's catalogue. It holds names only
  (attributes, memo types, roles, queues, published fragments, step types), is read-only, and opens nothing else.
- A changed address takes a fresh step-up, is proved by a link that works once, and is told to the old address. The
  remaining risk of one administrator who also resets two-step sign-in is accepted in `../../administration/threat-model.md`.
- Finding a memo, the open tasks' search and the email log take their words in the body, and the read rule or the
  administrator's clearance is part of the query.
- New tables have forced row-level security; reminders can only be added.

## Tests
- Backend: the whole suite, 6,098 tests, on Memos and Administration. Four failed: the audit catalogue and the recusal
  registry (both missing entries, added since), and two live-stream tests that wait 2 and 5 seconds, while the browser suite
  ran on the same machine. All of `live`, `meeting`, `forum`, the authorization matrix and the API contract then passed on
  the final code with Meetings in.
- Web: all 1,884 unit tests on the final code.
- Browser: all 667 `smoke` tests with a real document server: 505 passed, 150 skipped themselves, 12 failed. Seven are the
  faults above and one the Meetings group had already fixed; five stopped when the machine ran out of memory. Those files
  ran again on the final build with the new journeys: 59 passed, 65 skipped, none failed. `pseudo`: 8 passed.
- First page's scripts: Home 251,551 bytes of 256,000. **About 4 KB is left** for step 3: load new parts with their page.
- Reference pictures: all 328 tests rendered again and looked through. The Open tasks pictures' data now answers the page's
  new search; the platform audit's uses the codes the server records.
