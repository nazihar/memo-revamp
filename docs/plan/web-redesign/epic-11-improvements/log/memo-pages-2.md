# 2026-12-15..18: the committee pages and the lists, reviewed and built live

The owner reviewed the committee and meeting pages and the app's lists in one loop on the local stack. Each page went
review → the canvas → the owner's yes → the app, on one branch (`redesign/memo-pages-2`) and one PR. The boards are on
the canvas and in `docs/design/web-ui/canvas/`. Each board's note says what changed and what it looked like before.

## Owner's decisions
- **One Committees page** (2026-12-15), with My committees folded in: Mine (the default), All (only for people who see
  every committee) and Former (only when you used to sit on one).
- **A committee's page, simpler**: a strip under the title (the next meeting, your seat, the quorum, papers waiting, open
  actions); five tabs instead of seven (Members, Meetings, Papers, Decisions, Actions). History is Members' second view,
  and Policy moves to "About this committee", a side sheet.
- **The Inbox's Committee actions** are one table: every part at once, each row saying yours, sorted by due date or by
  the latest update.
- **Search**: a result's title marks the words found, and "Found in" counts where they were found.
- **The outcome pages in one kit**: the paper, the agenda builder, the meeting page, the register of declarations, a
  resolution, the minutes, an action and the action taken report. Each has a short title with its state beside it, a
  line under it, its actions at the header's right (a bar at the foot on phones) and one banner saying where it stands
  and what happens next.
- **The meeting page** (the owner: the agenda was text, hard to read; buttons and text too large): two columns, the
  agenda on the left and Your declarations, About this meeting and Guests on the right; the kit's sizes everywhere (the
  larger "room" sizes are retired); Invitations and replies and Declarations redrawn.
- **The lists in the Inbox's kit**: Decisions, Meetings (now in the sidebar, after Inbox, with tabs and Schedule a
  meeting), Committee analytics, Saved searches, Committees and Organisation. A search box, filter chips, a sort, the
  list's line ("3 committees · next meeting first"), and every link underlined, without chevrons.
- **Home** (2026-12-18): redrawn the same way (the `homeRedrawn` note) but **not built**: the owner said no and ended
  the loop.

## Built
Backend (no migration):
- `/me/actions/query` takes `parts` (several at once) and `sort` (`DUE`, `CHANGED`); the answer adds `parts` (yours,
  per action), `total` and `markedDone` (who marked it done, and when).
- Search results add `title` (the subject with the words marked); the facets add `source` (where the words were found,
  counted with every filter but where to look).
- Tests: `ActionClosureIT`, `ActionsVolumeIT` (every part, both orders, within the budget), `SearchIT`.

Web: the pages above, their Arabic, and their unit and e2e tests. The removed files are the ones the new layouts
replaced (My committees, the Policy tab, the old analytics cards and attendance page, the decision register's form).

## Checks (2026-12-18)
- Web: `tsc -b`, ESLint, Prettier and `pnpm i18n` clean. Vitest: everything passes. A first run with the backend tests
  beside it timed out in 31 files; run again one file at a time, all 404 tests in them pass.
- Backend: `com.memo.actions.*`, `com.memo.search.*` and `OpenApiContractTest` pass.
- e2e: each page's smoke spec passed against the local stack when it was built; the PR runs them all.
- Visual baselines re-rendered (mode all).
