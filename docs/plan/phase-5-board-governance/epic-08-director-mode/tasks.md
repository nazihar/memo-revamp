# E08 Director mode — tasks

> Step 5 of `AGENTS.md §5`. Lane **director** (`phase5/director`, worktree `E:/memo-p5-director`). Tasks run one after another on the branch and become one PR (overview §2, working rules). Each task commits, pushes and writes `log/TNN.md`.
> - **Boards first (owner rule):** T1 draws the boards. **T3, T4 and T5 wait for the owner's review.**
> - T2 is the only backend task. It changes no screen, so it may run before the review.
> - Screen tasks never change the contract.
> - **Building starts once the book lane (E03, E04) and the voting lane (E05, E07) are on master.** Merge master into the branch first.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | Boards D1–D7, desktop and phone | M | the owner's review of the E03/E04/E05 boards |
| T2 | The director-mode choice and its rule (backend) | M | — |
| T3 | Web: the frame, the scale, the switch, the band on full-app pages | L | T2, **owner's board review** |
| T4 | Web: the places (Home, Board books, Votes and signatures, My actions, My account) | L | T3; E03 T5, E05 T9, E06 on master |
| T5 | Web: the book follows the meeting; the director pass over the pages that opt in | L | T3; E03 T6, E04 T6, E07 T6 on master |
| T6 | Close: journey, accessibility pass, ASVS, ADR accepted, demo notes | M | all |

---

### T1 — Boards (M), docs only
- **Goal:** the owner reviews every E08 screen on the local preview before anything is built.
- **First:** merge `origin/phase5/boards` into `phase5/director`. It is docs only, and it brings the approved E03/E04/E05/E07 boards. Do not edit those boards' own tweaks; E08 adds a `mode` tweak where it recomposes them.
- **Files** (`docs/design/web-ui/`):
  - new `canvas/project/Director.dc.html` and `DirectorPhone.dc.html`, drawn by a new `tools/director.py`. Tweaks:
    - `place` (home, books, votes, actions, account);
    - `home` (waiting, nothing, inProgress, intro);
    - `viewer` (member, chair);
    - `choice` (auto, on, off);
    - `theme`.
  - The existing `Meeting`, `BookViewer`, `VoteMember`, `Circulation`, `Minutes` (Signatures card) and `Action` boards gain a `mode` tweak (full, director) that applies the director frame and scale (D7). On `BookViewer`, the `follow` state (following, paused, notInBook) is part of it.
  - `canvas.json` and `tools/layout.py` rows.
  - A "Director mode (Phase 5 E08)" section in `NOTES.md`: behaviour, wording, the API each place reads (design §3), and the questions for the owner (log Q3–Q5).
- **Acceptance:**
  - Given each board and tweak, when `tools/smoke.py` runs, then the tags balance and every hole resolves.
  - `tools/preview.py` screenshots of each place and state, light and dark, desktop and phone, are in `/e/tmp/p5-e08-boards/`.
  - Words follow `Rules.dc.html`, with no "…" on actions. Every control in the director frame measures ≥ 48 px at 1280 px.
- **Then:** the lead shows the boards to the owner. Changes are made in this task's follow-up commits. Record the approval in `log/plan.md`.

### T2 — The choice and its rule (M)
- **Goal:** `GET`/`PUT /api/v1/me/director-mode` per design §1–§4.
- **Files:**
  - `forum/DirectorModes.kt` (published `resolve`);
  - `forum/internal/DirectorModeStore.kt` and `DirectorModeController.kt`;
  - `db/migration/forum/V<n>__director_mode.sql` (RLS, grants, check; `<n>` as design §4.3);
  - the `forum → authz` dependency (Modulith verify);
  - the audit event;
  - contract and generated client regenerated.
- **Acceptance:**
  - **Default on:** given `board.member@` (BRC chair, no position, no role), when they read the mode, then `{choice: AUTO, on: true, available: true, byDefault: true}`.
  - **Default off:** given `director@` (MCC chair holding the CEO position), when they read it, then `on: false, available: true`. Given `secretary@`, then `byDefault: false`. Given `admin@` with no seat, then `available: false`.
  - **Chosen:** when `director@` PUTs `ON`, then `on: true`; `user.director_mode.changed {from: AUTO, to: ON}` is audited once; the same PUT again audits nothing.
  - **Refused:** when `admin@` PUTs `ON`, then 422 `NOT_AVAILABLE`.
  - **Ended seat:** given `ON` and the person's last seat ended, then `on: false`.
- **Tests:**
  - `DirectorModeRuleTest` (unit; every combination of seat role, position and grant);
  - `DirectorModeIT` (endpoints, audit, idempotent PUT, 401 anonymous);
  - `DirectorModeRlsIT` (cross-tenant read and write);
  - `DirectorModeArchTest` (only `forum.internal` touches the table; nothing outside `forum` calls `DirectorModes` except the controller);
  - timing within the budget (≤ 5 statements).

### T3 — Web: the frame, the scale, the switch (L), after the owner's review
- **Goal:** boards D1 and D6's switch as approved.
- **Files:**
  - `features/director/` (`useDirectorMode` with `ensureQueryData` in `_signedIn`'s `beforeLoad`; `DirectorFrame` with the top bar and the phone bottom bar; the intro card; the band);
  - `routes/_shell.tsx` (choose the frame: director mode on and `staticData.director` on the deepest match);
  - `staticData.director` on the routes design §6 D7 lists;
  - `styles/index.css`: `html[data-mode="director"]` at 112.5% from 40rem; the `touch` custom variant also matches `:where([data-mode="director"] *)`;
  - `lib/preferences.ts` gains `directorIntro`;
  - the account menu: "Use director mode" when available;
  - en and hand-written ar, then `pnpm --filter web i18n`.
- **Acceptance:**
  - Given `board.member@`, when they sign in, then Home shows the director frame without a flash of the full frame, and the intro card once.
  - Given director mode, when they open `/admin`, then the full frame and the band "This page is part of the full app." with Back to director mode.
  - Given the full app, when an available user chooses Use director mode, then the frame switches without a reload.
  - At 1280 px every control in the frame is ≥ 48 px and body text ≥ 18 px; at 320 px nothing scrolls sideways.
  - First-route JS budget unchanged.
- **Tests:**
  - Vitest (frame per route and mode, the band, intro dismissal, the switch);
  - axe;
  - a size test reading computed sizes in the director scope;
  - e2e `web/e2e/smoke/director/e08-t3-frame.spec.ts` (sign in as `board.member@`, the frame, the band, switch both ways, keyboard only);
  - visual baselines (nightly).

### T4 — Web: the places (L), after the owner's review
- **Goal:** boards D2–D6 as approved, from existing reads only (design §3).
- **Files:**
  - `features/director/places/` (`DirectorHome`, `BoardBooks`, `VotesAndSignatures`, `MyActionsPlace`, `MyAccountPlace`). Reuse E05's `VotesWaiting` rows, the reply buttons, E03's book line and the security page's sections; do not copy them;
  - the routes (`/`, which renders `DirectorHome` in director mode; `/director/books`, `/director/votes`, `/director/actions`, `/director/account`);
  - en and ar.
- **Acceptance:**
  - Given `board.member@` with a vote waiting, a signature waiting and an unanswered invitation, when Home opens, then "Waiting for you" lists the three in that order of urgency, each with its one button, and "Your next meetings" shows the book line.
  - Given nothing waiting, then "Nothing is waiting for you."
  - When one section's read fails, then only that section shows the section error with Try again.
  - Given Board books, when **Show earlier meetings** is pressed, then `from` moves back 90 days.
  - Given My account, when "The full app" is chosen, then the mode is saved, said and the frame switches.
  - Home's data p95 < 600 ms on dev with 4 upcoming meetings (recorded in the log). If it misses, stop and raise log Q2's fallback; do not change the contract here.
- **Tests:**
  - Vitest per place (states, empty, error, ordering of "Waiting for you");
  - axe;
  - e2e `web/e2e/smoke/director/e08-t4-places.spec.ts` (each place by keyboard; Vote opens the circulation; Sign opens the minutes; Open the book opens the viewer);
  - visual baselines.

### T5 — Web: the book follows the meeting; the director pass (L), after the owner's review
- **Goal:** design §7, and the opted-in pages (D7) right at the director scale.
- **Files:**
  - `components/doc-viewer/` (`useFollowMeeting(meetingId, copy)` over `useCurrentItem` and `goToItem`; the chip in the bar; the live region; pause on the reader's own moves; inside the lazy chunk);
  - fixes to the meeting, circulation, minutes, resolution and action pages where the director scale overflows or wraps badly (no new flows);
  - "Open in the full app" on the meeting for a chair (log Q3).
- **Acceptance:**
  - Given a member reading the current copy during the meeting, when the chair moves to item 6, then the viewer shows item 6's first page within 1 s (stream) and "Now: item 6" is announced; focus is unchanged.
  - When the reader turns a page, then following pauses and **Now: item 6 · Go to it** shows; pressing it moves there and resumes.
  - Given item 6 hidden from the reader, then the chip says "Now: item 6 · not in your book" with no title, and the pages stay put.
  - Given the director scale, then the meeting page, the vote card and dialogs, the sign dialog with the step-up, and the viewer's bar and tools reflow at 320, 640, 1024 and 1280 px with no sideways scroll and no clipped text.
- **Tests:**
  - Vitest (the follow state machine with a fake `useCurrentItem`; the not-in-your-book chip; pausing per kind of move);
  - axe;
  - e2e `web/e2e/smoke/director/e08-t5-follow.spec.ts` (two contexts: the chair moves, the director's viewer follows, pauses, resumes; a recused reader's chip);
  - visual baselines in both modes.

### T6 — Close (M)
- **Work:**
  - **Journey:** `web/e2e/smoke/director/e08-director-cycle.spec.ts` as `board.member@`: Home → reply → open the book → annotate → vote on a circulation → sign the minutes (dev's test certificate) → My actions. Runs on CI and against dev.
  - **Manual accessibility pass** (overview §5): keyboard and screen reader (NVDA with Firefox, VoiceOver with Safari) over the frame, Home, the viewer's follow and the vote, recorded in `log/T06.md`.
  - **Leak suite:** the director pages' screen probes with ADR-0062's canaries (test plan).
  - **Docs:**
    - ASVS rows (V7, V8, V16) in `docs/security/asvs-checklist.md`;
    - ADR-0082 accepted, with the ADR-0072 amendment;
    - design "As built" notes;
    - the user guide's director page, if `docs/guide/` exists by then;
    - demo notes for E10's `demo.md` in `log/T06.md`.
- **Tests:** the lane's backend and e2e specs; `ci/check-adr-index.mjs`.

## Order and parallelism
- T1 → T2 → T3 → T4 → T5 → T6 on one branch.
- T2 can be built before T1's review.
- T4 and T5 both need T3. T4 → T5 is the order on one branch (they touch different folders, so a second builder could take T5 after T3 if the lead wants).

## Dependency on E09 (review rooms; the lead, 2026-12-21)
- E09 provides `GET /me/review-rooms` (open rooms where the user is invited, by `closesAt`, with a pending count). A room is a meeting of kind REVIEW (ADR-0083); see `epic-09-review-rooms/design.md` §3.
- **Whichever of E08 and E09 is built second adds review rooms to director mode:**
  - a "Review by {date}" row in Home's "Waiting for you";
  - the rooms listed in Votes and signatures (or a sixth place, as the owner's board review decides);
  - the room page opted in to the director frame (`staticData.director`).
- If E08 is second, this is a line in T4 (the rows) and T5 (the room page at director scale), and the boards in T1 draw it.
- If E09 is second, E09 does it. E08 designs no room screens of its own.
