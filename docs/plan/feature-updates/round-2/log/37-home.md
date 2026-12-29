# Item 37: a clearer Home page (2026-12-29)

The owner found Home hard to read: "lots of text and noise". Agreed: what needs the person first, a meeting under way stands out, a few useful figures, everything else as links. The sketch is in the round's list; Simple view's Home is unchanged.

## Built
- **Meeting box:** green while a meeting the person is part of is under way, with the item it is on, followed live; blue from 15 minutes before one starts. It comes and goes without a reload (a clock on the page, the meetings read every minute, and the live channel's hint when one ends). "Join the meeting" opens the meeting's page.
- **Four figures**, each a link: Waiting for you, Your memos in progress (longest wait), Meetings this week (still to come), and Overdue in your team for heads of a unit or Decisions usually take for everyone else.
- **Waiting for you:** one list of everything: memos to decide and sent back, votes, review rooms, signatures, invitations to answer, minutes, actions to complete and to verify, a secretary's committee work, and committees asked to hold a meeting. Most urgent first; something with no date goes with what is due in a week; draft minutes to read come last. Six lines (five on a phone), then Show all. The figure counts this list, so the two agree.
- **Coming up** and **Your memos in progress** side by side, **Go to** below. A section with nothing in it is left out.
- Phones: New memo at the top, the figures after the list. New memo is filled only on a quiet day.
- **Left Home:** the old figures, notifications (the bell), the list of saved searches (a link), the unit's chart (Memo reports).
- **Shared with the Administration overview** (item 38): `components/page/PageSection`, `FigureRow`, `TodoList`.
- **API:** `BoxItem.waitingSince`, `ApprovalsDashboard.decisionTime` (the middle time of the decisions in the period, null with none), `InboxSummary.weekEndsAt`. No migration.

## Choices worth knowing
- A read that fails says so above the list and leaves its figure a dash, never a wrong 0.
- "Decisions usually take" is about the memos the person is part of, and its small line says that.
- "Started at" is the planned start: the list of meetings does not carry the real one.
- The item in progress shows for committees' meetings only: others keep no register.
- The list reads up to 100 memos; the rest are counted, and are in Memos.

## Tests
- Unit: `home.test.tsx`, `overview-parts.test.tsx`. API: `MemoInboxIT`, `ForumInRouteIT`, `TeamViewIT`, `InboxSummaryIT`.
- Browser: `smoke/home.spec.ts` (every width, look, keyboard, 400 % zoom, the box, a quiet day), and the specs that find votes, reviews and committee work on Home.
- First page's script (`budget`): Home 239 KB, 242 KB during a meeting, of 256. Home no longer loads the meetings' words.
- Reference pictures of Home drawn again, with the box and the quiet day added.
