# Item 38: a clearer admin overview (2026-12-29)

The owner agreed the sketch: keep the structure, make it match the new Home (item 37), say what to do with the most urgent first, warn only about real problems and only once, add three figures, and shorten the page on phones.

## Built
- **Waiting for you:** the action, what it is about and since when, in this order: people locked out, stuck tasks, emails that failed in the last 7 days, then versions to review, the longest waiting first. The counts are no longer repeated beside the settings; a running import only says "1 in progress" next to Import.
- **Three figures:** people using memo, invited but not joined, overdue tasks. Each shows only to someone who may open the list behind it.
- **Links open the right tab:** Users (`?status=`), Open tasks (`?show=`) and the email log (`?log=failed`).
- **Phones:** waiting first, then the figures, then the settings groups, closed until tapped.
- The figures row, the list and the sections are the ones Home uses (`components/page/FigureRow`, `TodoList`, `PageSection`).

## API (new fields only, no migration)
- `GET /admin/users/counts`: `lockedOut` (count, since, the first two people) and `oldestInvitedAt`.
- `GET /admin/workflow/tasks`: `oldestBlockedAt`, when the oldest stuck task was given (when it became stuck is not kept).
- `GET /admin/mail-log`: `days`. Memo types and committee types say when the version in review was sent.

## Decisions
- **Locked out means locked now.** An account keeps its Locked status after its lock has run out, until its owner signs in; the Users page still lists it, the overview does not warn about it.
- "Since" for a lock is its end less the lock time in force, so it is off for a lock that was running when the setting changed.
- **A read that fails says so.** Before, the page could say that nothing was waiting when it did not know.
- The groups follow the sketch's order; the sidebar keeps its own.

## Tests
- `AdminReadsIT`: locks in force, expired and in another organisation; the oldest invitation; the oldest stuck task; failed emails by days.
- `overview.test.tsx`: order and wording, links, figures, permissions, one's own version, a failed read, phones.
- `e2e/smoke/admin-updates/overview.spec.ts`: figures and links on a computer; order and groups on a phone.
- The overview's reference pictures were drawn again.
