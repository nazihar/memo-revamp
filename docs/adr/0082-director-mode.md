---
status: proposed
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the owner reviews the E08 boards before screens are built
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

## Amendments expected
- **ADR-0072** (design tokens): add a dated amendment naming the director scale (the root at 112.5% and the `touch:` sizes inside `[data-mode="director"]`) as the one exception to compact density. It is written at E08's close, as built.
