---
status: accepted
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the owner approved the E08 boards on 2026-12-21; accepted at E08 T6 (2026-12-22)
---

# 0082 — Director mode: a per-person presentation mode of the same app, at a larger scale

## Context and problem statement
Phase 5 E08 asks for "a separate, simpler web mode for directors, switched by the user and offered by default to members who only sit on committees". It should have five places (upcoming meetings, the book, my votes and signatures, my actions, my account), Direction B's larger scale, plain words and no hidden gestures (`AGENTS.md §3.7`; overview §3 E08). Phase 1a E01 kept Direction B's scale for this mode.

Directors arrive mostly through notices and emails whose links point at the existing pages: the meeting page with the book (`?copy=mine`), the vote, the minutes to sign. The book viewer, annotations, votes and signatures are built by E03–E06 on those pages. Research: `phase-5-board-governance/epic-08-director-mode/research.md` §2.

## Decision drivers
- One kit and one set of pages, so director mode cannot drift (overview risk R6).
- Every notice link works in either mode.
- Director mode must never be a security boundary. The server decides access as before (`AGENTS.md §3.4`).
- A director's choice should follow them to every device.
- Few moving parts (`AGENTS.md §7`).

## Considered options
- **A. Where the choice lives:**
  - A1, on the server per person: `AUTO`, `ON` or `OFF` (chosen);
  - A2, a browser preference;
  - A3, no choice, the rule only.
- **B. What the mode is:**
  - B1, a frame and a scale over the same routes (chosen);
  - B2, a separate route tree with its own pages.
- **C. How the scale is made:**
  - C1, the root size (16 → 18 px from 640 px) plus the kit's `touch:` sizes, with Geist (chosen);
  - C2, a second token set;
  - C3, Direction B's font.

## Decision outcome
**A1, B1 and C1.**

1. **The choice.**
   - Each person has a director-mode choice: `AUTO` (the default, no row), `ON` or `OFF`. It is stored in the `forum` module, which knows committee seats.
   - `AUTO` is on when the person holds at least one seat in office as chair, vice-chair, member or alternate, and also:
     - holds no secretary seat;
     - holds no org position today;
     - has no permission from any role, so no administrator or auditor.
   - The mode is **available** (the switch is shown) to anyone with a seat in office.
   - `GET /api/v1/me/director-mode` gives `{choice, on, available, byDefault}`. `PUT` sets the choice; it is audited as `user.director_mode.changed`.
2. **A presentation mode only.**
   - The server never reads the choice when it decides access. No endpoint, query or job branches on it, and an ArchUnit rule keeps the table private to `forum.internal`.
   - In director mode the web shows the director frame on the routes that opt in (`staticData.director`):
     - the five places;
     - the meeting page with its book viewer, votes and declarations;
     - the minutes page, a resolution and an action;
     - the security page and the notifications.
   - Any other route shows the full app's frame with a band "This page is part of the full app. Back to director mode". Nothing is hidden by the mode that the API would allow; the frame only offers less.
3. **The scale.**
   - `html[data-mode="director"]` sets the root to 112.5% from 640 px wide. The kit's `touch:` variant also matches inside it.
   - Every control grows to at least 49.5 px and the room's text to 19 px, with no component change. Geist stays.
   - Phones keep the 16 px root with the 44 px touch sizes they already have.
4. **No hidden gestures.**
   - Every action in the director frame is a labelled button or link.
   - Sign out and "Use the full app" are visible in the frame.
   - Keyboard shortcuts only ever add to a visible control.
5. **The book follows the meeting** (E07 log L4). While the meeting is in progress and the viewer shows the current copy, the viewer moves to the current item's first page.
   - Any move of the reader's own pauses following; "Now: item n · Go to it" resumes it.
   - This is built in the viewer and works in both modes. An item that is not in the reader's book is named by its number only.

### Consequences
- **Good:**
  - one set of pages and one kit;
  - notice links unchanged;
  - no new access rule;
  - the choice follows the director to every device.
- **Bad:**
  - one small table and endpoint for a UI choice;
  - pages that opt in must reflow at the director scale, which T5 checks at 640, 1024 and 1280 px.
- **Neutral:** the director app (6b) has its own UI. It can read the same choice if wanted.

### Confirmation
- `DirectorModeIT`: the rule per seat, position and grant; the choice per user; cross-tenant; the audit.
- `DirectorModeArchTest`: only `forum.internal` reads the table.
- Web tests:
  - the frame per route;
  - the band on full-app routes;
  - the scale measured: controls ≥ 48 px and text ≥ 18 px at 1280 px;
  - reflow at 320 px.
- The e2e journey `director/e08-director-cycle.spec.ts`.

## Amendments
- **ADR-0072** (design tokens): amended on 2026-12-22 (E08 T6) with the director scale as the one exception to compact density, as built.

## Accepted at E08 T6 (2026-12-22)
Built in E08 T2–T5 (`phase-5-board-governance/epic-08-director-mode/log/T02.md`–`T05.md`); the decision above holds. What the building settled:
- **The choice:** `forum/V12__director_mode.sql` (`forum_director_mode`, RLS forced, no DELETE grant, UPDATE on the choice only); `GET`/`PUT /api/v1/me/director-mode`; the rule's "no permission from any role" reads `Policy` in the open `common` module, so no new module dependency; `user.director_mode.changed {from, to}`, once per change. The leak suites register both endpoints and probe director mode's pages as a surface of their own (`DIRECTOR` in `PaperLeakIT` and `RecusalLeakIT`: the reads the pages send, with their queries, for every probed viewer).
- **The routes that opt in:** Home (`/`, director Home in the frame), the four places under `/director/*`, the meeting page (the member's page, with Open in the full app at `?frame=full` for a chair or an officer; the chair keeps the Declarations tab), the minutes, a resolution, an action, Notifications and the notification settings. The places also open outside director mode, in the full frame.
- **The scale:** as §3, with `touch:` matching `:where([data-mode="director"] *)`; nothing else in the kit changed. One component changed for it: `VotesWaiting`'s title link became an inline link in its line, so Vote is the row's control. Geist stays (Q5).
- **Home** reads `/me/meetings`, `/me/votes`, `/me/signatures?state=WAITING`, `/me/actions` (MINE) and `book/mine` for the next three meetings, each on its own. Its data p95 was 493 ms locally (target 600 ms), so the batched read (`GET /me/books`) was not needed.
- **Following** pauses on a page outside the item's pages only within 1.5 s of the reader using the pages (pages settling as they draw never pause it); a book opened at a place of the reader's choosing starts paused.
- **The journey:** `web/e2e/smoke/director/e08-director-cycle.spec.ts` (Home, reply, the book and a note, a vote, My actions, a resolution; the sign dialog where a record waits) with T3–T5's specs; the visual baselines of director Home (`web/e2e/visual/director.spec.ts`, nightly).

## Amended 2026-12-29: the name on screen is Simple view (item 34 of the owner's list)
- **Name:** people see **Simple view**, and **Full view** for the normal app ("Use simple view", "Use full view", "Back to simple view"). Everyone with a committee seat can choose it, so a name that speaks of directors, and the first-time message "for board members", were wrong for most of them. Who may choose it and when it is on by itself stay as decided above.
- **What keeps the old name:** the API (`/me/director-mode`), the audit action `user.director_mode.changed`, the table, the message ids and the code. The audit is append-only and the API has clients; the audit page shows both old and new entries as "Simple view switched on or off".
- **Home also lists the memos waiting for the person**, after the votes: the five due first with what is asked, then how many more there are. It reads `POST /inbox/tasks/query`, the same as Full view's Home. A memo opens on Full view's memo page with the band.
