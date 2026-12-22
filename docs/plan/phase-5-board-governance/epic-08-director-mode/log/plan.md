# E08 plan — notes (2026-12-21)

The plan was written by the planner session for the **director** lane (`phase5/director`, from master `f3cfab93`). The files are `research.md`, `design.md`, `threat-model.md`, `tasks.md` and `test-plan.md`, plus ADR-0082 (proposed) and its README row.

## What was decided (under the delegated gate, subject to the questions below)
- **Director mode is a presentation mode of the same app** (ADR-0082). It uses the same routes, API and authorisation. It changes the frame (five places in a top bar) and the scale, on the routes that opt in. It is never an access input. Notice links work unchanged in both modes.
- **The scale is the root size plus the kit's touch sizes.** The root is 18 px from 640 px wide, so controls reach ≥ 49.5 px and the room's text 19 px. This needs no component change and no second token set. Geist is kept. `index.css` already reserves this ("director mode larger").
- **One backend piece:** `GET`/`PUT /me/director-mode` in `forum` (choice `AUTO`/`ON`/`OFF`; the rule from seats, positions and grants). Everything else reads existing endpoints.
- **Four new place pages and one recomposed:**
  - new: Home, Board books, Votes and signatures, My actions;
  - recomposed: My account.
  - Everything else is E03–E07's screens at director scale.
  - Not possible as pure recomposition: the frame and the four place pages, since no page today gathers votes, signatures, replies, minutes and books for one person. They only arrange existing rows (E05's B4 rows, E03's book line, the reply buttons, E06's waiting slots).
- **The book follows the meeting** (E07 L4), built in the viewer for both modes.
- **Six tasks:** T1 M (boards), T2 M (backend), T3 L, T4 L, T5 L, T6 M. One PR for the lane.
- **No new dependency.**

## Open questions for the lead (each with a recommendation)

**Q1 — Where the choice lives.**
- Options:
  - (a) on the server per person, in `forum` (design §1);
  - (b) a browser preference;
  - (c) no choice, the rule only.
- **Recommendation: (a).** Directors read on several devices, so the choice should follow them. The rule needs facts the browser lacks (org positions). The frame is known before first paint. It costs one M task.

**Q2 — Home's and Board books' data.**
- Options:
  - (a) compose existing reads in the web, with `book/mine` for at most 3 meetings on Home and for the listed meetings on Board books;
  - (b) a batched `GET /me/books` in the book module.
- **Recommendation: (a)**, with (b) as the fallback if T4's measured Home p95 misses 600 ms on dev.
  - `book/mine` is 40–71 ms (E03 T3).
  - Directors have few meetings.
  - (a) keeps E08 off the book module's contract.

**Q3 — Chairs in director mode.** `board.member@` chairs the BRC, and the rule includes chairs.
- Options:
  - (a) the chair's cards that already sit on member pages stay, and officer tabs and the agenda builder are reached by "Open in the full app" on the meeting. Those cards are the presenter strip, the casting vote, declaration rulings and the minutes approval;
  - (b) chairs default to the full app;
  - (c) director mode shows the chair's officer tabs too.
- **Recommendation: (a).** A non-executive chair's duties in the room are on those cards. The agenda agreement and officer tabs are occasional, and the full app is one visible press away.

**Q4 — "Offered by default".**
- Options:
  - (a) on by default for people who only sit on committees, with "Use the full app" always visible;
  - (b) a one-time prompt asking whether to switch.
- **Recommendation: (a)**, with the intro card ("This is the simpler view for board members…"). A prompt at sign-in is one more decision for an occasional user.

**Q5 — Direction B's font (for the owner, at the board review).**
- Options:
  - (a) keep Geist at the larger size;
  - (b) Atkinson Hyperlegible Next (OFL-1.1, `@fontsource-variable/atkinson-hyperlegible-next` 5.3.1) in director mode.
- **Recommendation: (a).** One font, no new dependency, no second look (risk R6). Size and spacing do most of the work. The boards can show (b) on one board if the owner wants to compare.

**Q6 — Administrators setting the mode for someone.**
- **Recommendation: no, not in E08.** The person chooses, and the rule covers new directors. It can be added later as an administrator action on User detail if a client asks.

**Q7 — Following in the full app.**
- **Recommendation: yes.** The viewer is one component, and E07 L4 asked for the book to follow for members generally. Following is on by default during the meeting and pauses on any move of the reader's own.

**Q8 — Phones.**
- **Recommendation:** keep the 16 px root below 640 px. The kit's phone sizes are already 44 px, and WCAG 1.4.10 reflow at 320 px is at risk with 18 px. The boards show it, and the owner can ask for more.

## For the lead (outside this lane's files)
- **Boards:** T1 needs the boards lane's approved E03/E04/E05/E07 boards. Recommend merging `origin/phase5/boards` into `phase5/director` at T1's start (docs only). Alternatively, the board drawer draws D1–D7 in `E:/memo-p5-boards`.
- **ADR index:** with 0082 added, `ci/check-adr-index.mjs` reports 0079, 0080 and 0081 as gaps. 0079 is E07's; 0080 and 0081 are presumably E03's and E04's. The check passes once those lanes merge, or once the lead adds them to the README's `reserved` line. This lane did not edit that shared line.
- **Module dependency:** `forum → authz` is new (for `Policy.grants()`). authz does not depend on forum. If the lead prefers, `identity` could expose "has any role" instead; T2 can switch.
- **Migration number:** `forum/V<n>__director_mode.sql`, after the voting (`V10`) and book (`V11`) forum migrations; the lead renumbers at merge.
- **Overlap with the E05 boards' question 1** ("Sizes": 44 px and 17 px in the room, or the kit's sizes). Director mode gives directors the larger scale whatever the owner answers there.
- **Review rooms (E09; the lead, 2026-12-21):** E09 provides `GET /me/review-rooms`. Whichever of E08 and E09 is built second adds review rooms to director mode: a Home row, the list in Votes and signatures, and the room page opted in. This is recorded in `tasks.md` ("Dependency on E09"). E08 designs no room screens of its own.

## Lead's decisions (2026-12-21, under the delegated gate)
- **ADR-0082:** director mode is a way of showing the same app (same routes, API and permissions; the server never uses the mode for access). Accepted as the direction; the ADR stays proposed until E08 closes.
- **Q1–Q4, Q6–Q8:** as recommended (the choice on the server; Home and Board books from existing reads, with a batched `GET /me/books` only if Home is over 600 ms on dev; the chair's cards stay, officer tabs via "Open in the full app"; on by default for people who only sit on committees, with a one-time intro card; no admin setting in E08; book following in the full app too; 16 px root below 640 px).
- **Q5 (font):** keep Geist for now; asked of the owner at the E08 board review.
- **Boards:** D1–D7 are drawn now in `E:/memo-p5-boards` (branch `phase5/boards`) next to the E03/E04/E05/E07 boards, so the owner can review them in the same sitting. If the owner changes those boards, D1–D7 follow.
- **T2 now** on this branch; the `forum → authz` dependency is accepted. Migration renumbered at merge. The ADR index gaps clear as the lanes merge.
