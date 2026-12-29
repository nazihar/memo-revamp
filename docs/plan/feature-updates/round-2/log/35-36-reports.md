# Items 35 and 36: Memo reports and Committee reports, easier to read (2026-12-29)

The owner agreed to plain words on both reports (35) and to a new layout (36), as drawn in the round-2 sketch. Where they overlap, item 36's question headings replace item 35's chart titles.

## Built
- **Needs attention** (`components/page/NeedsAttention.tsx`) opens both pages: plain sentences, most with a link. Two show on a phone and five on wider screens, then "Show 1 more". With nothing to say it reads "Nothing needs attention.", in grey with a tick.
- **Committee reports:** four figures a committee (attendance, papers on time, how long decisions usually take, overdue actions), committees with problem figures first. A problem figure is an amber chip with an icon, and says "needs attention" to screen readers. On a phone each figure has its own labelled line. Deferred items and actions closed on time stay on the committee's own page, which keeps its layout; only its words changed ("Usually", "Most within (9 in 10)").
- **The limits** start at 75 % attendance, 75 % papers on time and 90 days overdue. They are tenant settings (`reports.attendance.percent`, `reports.papers.percent`, `reports.overdue.days`; no migration), read with the report and changed under the table by `forums.manage`: `GET`/`PUT /api/v1/admin/report-limits`, with If-Match and an audit event. Everyone reads the limits under the table; a member sees the same marks for the committees they may see.
- **Memo reports:** four questions, each with its answer and simple bars; one "Show as tables" for all of them; the weekly chart behind "See it week by week". The tiles are gone. Decisions keep up when at least as many were decided as came in, and nearly when at least 90 % were.
- **What Memo reports count:** only memo tasks (action tasks were counted as memos), and memos that came in no longer include drafts and discarded ones.

## Different from the sketch
- The amber chips and the box carry an icon, so colour is never the only sign.
- A line under the table says when a figure is marked, with "Change the limits" for administrators.
- "See it week by week" is a button, and the period button carries its name ("Period").
- A type's name is not made plural: "Credit proposal takes the longest", since types are named by the organisation.
- The memos waiting more than 10 working days have no link: the task lists cannot be narrowed by waiting time.

## Tests
- Backend: `ReportLimitsIT` (defaults, saving, ranges, stale version, permission, another tenant, audit), `MeasuresTest`, `TeamViewIT` (a draft does not count), the authorisation matrix.
- Web: `analytics.test.tsx`, `dashboard.test.tsx`; `e2e/smoke/reports/plain-reports.spec.ts` (a changed limit brings a committee under Needs attention; the phone layout in English and Arabic), and the two pages' older journeys. The reference pictures of both pages were drawn again.

## To know
- The Inbox's team list still counts action tasks, so its overdue count can be higher than Memo reports'.
- CI showed an older fault in live updates, fixed here (`ServletLiveSink`): when a browser went away during a write, the server could end the response while that write was still returning, and the "Broken pipe" landed on the next stream, which then ended with no `bye` and reconnected. The response now ends only after the write has returned (`ServletLiveSinkTest`). `LiveSessionEndIT` failed about one time in four on a busy machine before, and none in 40 after.
