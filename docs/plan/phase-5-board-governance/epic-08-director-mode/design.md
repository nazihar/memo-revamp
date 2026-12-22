# E08 Director mode — design

> Step 3 of `AGENTS.md §5`. Decision: **ADR-0082** (proposed). Research: `research.md`.
>
> E08 builds on the book lane (E03 viewer, E04 annotations), the voting lane (E05 votes, E07 live) and E06 signatures. It starts building once those lanes are on master. It adds one small backend piece (the choice) and otherwise recomposes their screens at a larger scale.

## 0. Scope
- **In scope:**
  - the director-mode choice and its default rule;
  - the director frame and scale;
  - four new place pages: Home, Board books, Votes and signatures, My actions;
  - My account recomposed from the security page;
  - the book following the current item (E07 L4);
  - a director pass over the pages that opt in.
- **Not in scope:**
  - a separate app or route tree;
  - new access rules;
  - offline reading (6b);
  - SSO or passkeys (Phase 7);
  - search in the frame (the book's own search stays in the viewer);
  - administrators setting the mode for someone (log Q6);
  - review rooms: E08 designs none. Whichever of E08 and E09 is built second adds them to director mode from E09's `GET /me/review-rooms` (tasks.md, "Dependency on E09").

## 1. Domain model

### 1.1 The choice
`forum_director_mode` (forum module; every table is named after its module, RlsMetaTest): one row per person who has chosen. No row means `AUTO`.

| Column | Notes |
|---|---|
| `tenant_id`, `user_id` | primary key |
| `choice` | `AUTO`, `ON` or `OFF`. Choosing `AUTO` again writes `AUTO`; rows are never deleted |
| `changed_at` | server UTC |

- **Invariants:** at most one row per person. Only the person writes their own row. The choice is never read for access (ADR-0082 §2).

### 1.2 The rule (`DirectorModes.resolve()`, for the signed-in user)
- **`available`:** the person holds a seat in office on at least one committee, in any role: their own, their position's (held today), or one they are the alternate on.
- **`byDefault`** (what `AUTO` gives): all four of these hold:
  - a seat in office as CHAIR, VICE_CHAIR or MEMBER, or the alternate on such a seat;
  - no SECRETARY seat of their own in office;
  - no org position held today (`OrgDirectory.positionsOf`);
  - no permission from any role beyond the user role everyone holds implicitly (`Policy.grants()` is never empty: it always carries `directory.read` and `memo.create`), so no tenant administrator, org administrator or auditor.
- **`on`:** `choice == ON`, or `choice == AUTO && byDefault`. `ON` without `available` resolves to off, because a person whose seats ended has nothing to show.
- **As built (T2):**
  - The rule is the pure `DirectorModeRule.resolve` in `forum/DirectorModes.kt`. It asks for the position and the grants only when the seats leave the answer open.
  - `resolve()` takes no user id: `Policy` answers for the actor only, and only the person reads their own mode.
  - The alternate on a secretary's, invitee's or observer's seat counts for `available` only. Standing invitees and observers may choose director mode but don't get it by default.

### 1.3 States
```mermaid
stateDiagram-v2
  [*] --> AUTO
  AUTO --> ON: choose director mode
  AUTO --> OFF: choose the full app
  ON --> OFF: choose the full app
  OFF --> ON: choose director mode
  ON --> AUTO: reset
  OFF --> AUTO: reset
```
- Every transition is a `PUT`, which is idempotent: the same choice again changes nothing and audits nothing.
- **Forbidden:**
  - any write for another user (no such endpoint);
  - `ON` while not `available` (422 `NOT_AVAILABLE`).
- Reset to `AUTO` is offered on My account only ("Let memo choose").

### 1.4 ERD
```mermaid
erDiagram
  user_account ||--o| forum_director_mode : "chooses"
  forum_director_mode {
    uuid tenant_id PK
    uuid user_id PK
    text choice "AUTO | ON | OFF"
    timestamptz changed_at
  }
```

## 2. Modules and events
- **`forum`** (owner of the choice and the rule):
  - `DirectorModes` (published API: `resolve()` and `choose(choice)`, for the actor), `internal/DirectorModeStore`, `internal/DirectorModeController`;
  - reads `OrgDirectory` (positions), the forum's own `forum_member` rows (seats, through `DirectorModeStore`, which also reads the alternate's), and `Policy` (grants).
  - **As built (T2):** `Policy` lives in `com.memo.common.authz`, the open `common` module, which `forum` already uses. So there is **no new `forum → authz` dependency**, and the module metadata is unchanged.
- **Events:** none published. The audit event goes through the outbox as usual.
- **Web:**
  - `features/director/` holds the frame, the places and `useDirectorMode`;
  - `components/doc-viewer/` gains the follow logic over E07's `useCurrentItem`;
  - the routes that opt in carry `staticData.director: true`.

## 3. API
| Method and path | Body / response | Who | Errors |
|---|---|---|---|
| `GET /api/v1/me/director-mode` | `{choice: AUTO\|ON\|OFF, on, available, byDefault}`; `no-store` | signed in (self) | — |
| `PUT /api/v1/me/director-mode` | `{choice}` → as GET | signed in (self); CSRF as every write | 422 `choice NOT_AVAILABLE` for `ON` without a seat in office; 422 `choice INVALID` for a missing or unknown choice (the shared unreadable-body answer, which never echoes the value) |

**Everything else is existing API, read by the new pages:**
- `GET /me/meetings` (`from`): upcoming and recent meetings, with `rsvp`, `minutes` (what the viewer has to do), `agendaRevision`, `changesSinceSeen`;
- `GET /meetings/{id}/book/mine` (E03): per meeting, for the next 3 with a published agenda on Home, and for the listed meetings on Board books;
- `GET /me/votes` (E05): open votes I may cast, circulations by deadline;
- `GET /me/signatures?state=WAITING` (E06): my waiting slots;
- `GET /me/actions` (Phase 4 E07): my actions by due date;
- `GET /me`, `GET /me/sessions` and the security writes: My account;
- `useCurrentItem(meetingId)` (E07 T4): the item in progress, for the follow.

No other endpoint changes. Screen tasks never change the contract. If T4's timing misses the budget (§5), the fallback is a batched `GET /me/books` in the book module (log Q2). That would be a contract change made in a backend task of its own.

## 4. Authorisation, audit, tenancy

### 4.1 Matrix
| Action | Self | Another user | Anonymous | Other tenant |
|---|---|---|---|---|
| Read my director mode | 200 | no endpoint | 401 | RLS: only own tenant's row |
| Set my director mode | 200 / 422 | no endpoint | 401 | RLS |
| Any existing read in director mode | exactly as in the full app | — | — | — |

### 4.2 Audit
- `user.director_mode.changed`: `{from, to}`, the actor being the user. Not written when nothing changed.
  - As built: object type `identity.user`, object id the user. `from` is in `before` and `to` in `after`.
  - The write is one upsert that changes the row only when the choice differs, returning the replaced choice (PostgreSQL 18 `RETURNING old.choice`). So two identical PUTs at once audit once.
- No read audits are added. The book's open audit (E02/E03) is unchanged.

### 4.3 RLS and migration
- `forum/V<n>__director_mode.sql`: create the table, then `ENABLE` and `FORCE ROW LEVEL SECURITY`, with the policy `tenant_id = (select current_setting('app.tenant_id', true))::uuid`.
  - Grants to the app role: SELECT, INSERT, UPDATE. No DELETE.
  - `CHECK (choice in ('AUTO','ON','OFF'))`.
- This is an expand-only migration: no existing table changes.
- Take `<n>` after the voting lane's `V10__voting_policy` and the book lane's `V11__book_policy` (check `git log --all` at build time); the lead renumbers at merge.
  - As built (T2): `forum/V12__director_mode.sql` (written as `V10`, then `V13`; `V12` after review: voting holds `V10`, book `V11`, and this lane merges before rooms, which renumbers its own). UPDATE is granted on `choice` and `changed_at` only.

## 5. Performance budgets
| What | Budget | How |
|---|---|---|
| `GET /me/director-mode` | < 50 ms, ≤ 5 statements | own row by primary key; seats by `(tenant_id, user_id)`; positions today; grants (cached per session by `Policy`) |
| `PUT /me/director-mode` | < 50 ms | upsert and audit in one transaction |
| First paint of the frame | no flash | `_signedIn`'s `beforeLoad` fetches the mode with the session and access (`ensureQueryData`), so the frame is known before render |
| Director Home data | p95 < 600 ms on dev for a director with 4 upcoming meetings | in parallel: `/me/meetings`, `/me/votes`, `/me/signatures`, `/me/actions`, then `book/mine` for at most 3 meetings (40–71 ms each, E03 T3). Sections load on their own; Home never waits for the slowest |
| First-route JS (NFR P5) | unchanged (≤ 256,000 bytes) | the director frame and places are lazy routes; the mode check is a few hundred bytes |

**Measured at the close (E10 T2, on dev, Demo Board Member with 2 upcoming meetings, from the workstation; `epic-10-close-out/log/T02.md`):** Home's reads as Home asks them (`/me/meetings`, `/me/votes`, `/me/signatures`, `/me/actions` together, then `book/mine` for each meeting) **p95 394 and 530 ms** in two runs of 20 (budget 600 ms): met, with little room. Dev was noisy: the session check alone took p95 141 and 244 ms. Timed over whole page loads instead (12 loads, the first two cold), from Home's first read to its last answer: median 817 ms, worst 1,750 ms; most likely the reads then wait behind the page's own code and the live stream for the browser's connections (not measured further). The budget is the reads', so it is met (the lead, 2026-12-22); the page-load median is information, not a miss.

There are no background jobs.

## 6. UX (boards first: the owner reviews T1's boards before T3–T5)
The words are plain. Every action is a visible, labelled button. Targets are at least 48 px and text 18–19 px from 640 px wide. One column of reading, at most 720 px wide. English and Arabic (RTL).

**D1. The director frame** (new):
- **Top bar:** the organisation's logo and name, then the five places as labelled links: **Home**, **Board books**, **Votes and signatures**, **My actions**, **My account**.
  - Then **Notifications (3)** (the app's bell, with its word) and **Sign out**, both visible.
  - Phones: the places in a bottom bar of five labelled buttons. Notifications and Sign out sit in the top bar.
- **The first time the mode is on by default**, a card on Home says: "This is the simpler view for board members. You can switch to the full app at any time from My account." with **Got it**. The dismissal is a browser preference (`preferences.ts`, key `memo.directorIntro`, no personal data), so a new device shows the card once more.
- **On a full-app page in director mode:** a band "This page is part of the full app." with **Back to director mode**.

**D2. Home** (new, composed):
- **"Waiting for you"**, most pressing first. Each row is a sentence and one button:
  - votes (`/me/votes`): "Vote on the circular resolution C3/2026 of MCC by Thu 24 Dec, 17:00" → **Vote**;
  - signatures (`/me/signatures`): "Sign the minutes of MCC 11/2026" → **Sign**;
  - replies (`/me/meetings` rsvp asked): "Will you attend MCC 12/2026?" with the reply's own answer buttons;
  - minutes (`/me/meetings` minutes to do): "Read the draft minutes of MCC 11/2026. Your comments are asked." → **Read the minutes**; for a chair, "Approve the minutes" → **Open**;
  - actions due within 7 days or overdue: "2 of your actions are due this week" → **My actions**.
  - With nothing waiting: "Nothing is waiting for you."
- **"Your next meetings"** (the next 3): date and time in the meeting's zone, place or link, the reply, and the book line from `book/mine`:
  - "Board book ready · revision 2 · 50 pages", plus "Changed since your previous version: items 5 and 6", with **Open the book**;
  - or "Your book is being prepared";
  - or nothing before publication.
  - **Open the meeting**.
- **The live line:** while a meeting is in progress, its card leads with "In progress now · Now: item 5" (`useCurrentItem`) and **Join the meeting in memo** (the meeting page).

**D3. Board books** (new, composed):
- One row per meeting from `/me/meetings` with a book: the committee, the meeting, the date, the revision, pages, issued, the changed line, and **Open the book** (`/meetings/{id}?copy=mine`).
- Upcoming first, then recent. **Show earlier meetings** moves `from` back 90 days.
- Earlier versions are left to the viewer's versions menu.

**D4. Votes and signatures** (new, composed):
- **Votes waiting:** E05's B4 rows ("Votes waiting for you") at director scale.
- **Signatures waiting:** what is signed, the committee, opened when, **Sign** → the minutes page or the resolution, where E06's Signatures card and sign dialog do the rest.
- **Done** is not listed: results live on the meeting and the decision. Empty: "No votes or signatures are waiting for you."

**D5. My actions** (new, composed): `/me/actions` as cards: the action, the committee, "Due 30 Dec (in 9 days)" or "Overdue by 3 days", the state, and **Open** → the existing action page, where the owner posts an update. Two tabs, Open and Done. No filters.

**D6. My account** (recomposed):
- the security page's parts: name and email, password, the authenticator, recovery codes, sessions;
- Language and Theme as visible choices, not in a menu;
- **"How memo looks for you":** "Director mode (larger, simpler)" / "The full app" / "Let memo choose (director mode, because you sit only on committees)". Choosing saves at once and says so.

**D7. The pages that opt in, at director scale** (recomposed, no new flows):
- **The meeting page:** the member's composition (E03 B1 book card, E05 B3 vote card, B7 declarations, E07 B8 Now badge and follow chip). A chair also sees the cards the chair has today:
  - the presenter strip (E07 L1);
  - the casting vote (B3);
  - the ruling on declarations (B7);
  - the chair's minutes approval card.
  - Officer tabs and the agenda builder are not in the director frame; a chair who needs them uses **Open in the full app** on the meeting (log Q3).
- **The circulation page** (E05 B4).
- **The book viewer** (E03 B2–B5, E04 A1–A7). The tools row and the panels follow the scale. The follow chip **Now: item 6 · Go to it** sits in the viewer's bar while the meeting is in progress (§7).
- **The minutes page and a resolution:** E06's Signatures card and sign dialog, and the step-up dialog.
- **An action:** the owner's update.
- **Notifications.**

**Phones:** the same places, the bottom bar, the kit's phone sizes (44 px) and the 16 px root (ADR-0082 §3).

**As built (T3):**
- The frame is chosen in `routes/_shell.tsx`: director mode on, `staticData.director` on the deepest match, and no `?frame=full`. `_signedIn`'s `beforeLoad` reads the mode and loads the frame's chunk first, so the full frame is never drawn for a director. `staticData.director` is `true` or `'wide'` (65 rem instead of 47.5 rem; the meeting page).
- The frame sets `html[data-mode='director']` while it shows: the 18 px root from 640 px and the `touch` variant, so dialogs and menus outside the frame grow too. A page that does not opt in keeps the full app's size under the band.
- **Use the full app** in the frame saves `OFF` (log/T03.md, decision 1); **Use director mode** is in the account menu while `available && !on`.
- Opted in: `/`, the meeting page, its minutes, a resolution, an action, Notifications and notification settings, and the places under `/director`.
- Words: `directorFrame.*` in core; the places' `director.*` in the `director` catalogue part, which director Home loads with its own `CatalogueGate` (its address is the full app's `/`).

**As built (T4):**
- The places are in `features/director/places/`, from existing reads only: `/me/meetings`, `/me/votes` (E05's `useVotesWaiting`, moved to `voting/votes-waiting.ts`), `/me/signatures?state=WAITING`, `/me/actions` (tab `MINE`), `book/mine` per meeting, and E07's `useCurrentItem` for a meeting in progress. Each section reads on its own and fails on its own.
- Waiting for you: votes, signatures, replies, minutes (`minutes.myAction`), then one actions line (overdue, or due within seven days).
- Board books lists meetings with a published agenda and a book for the reader; Show earlier meetings moves `from` back 90 days.
- My actions' Done is what the person marked as done until it is verified (the read has open actions only).
- My account reuses the security page's sections; choosing the full app switches the frame and the saved line follows the place.
- Home's data p95 was 493 ms locally (not dev) with 7 upcoming meetings (log/T04.md).

## 7. The book follows the meeting (E07 L4)
- **When:** the viewer is open on the reader's current copy, and `useCurrentItem(meetingId)` reports an item in progress.
- **Following:** on by default when the viewer opens during the meeting. When the item changes, `goToItem(itemId)` (E03) moves to its first page, and a polite live region says "Now: item 6". Focus never moves.
- **Pausing:** any move of the reader's own pauses following and shows **Now: item 6 · Go to it**, which resumes it:
  - a page turn, a scroll beyond the item's pages, a bookmark, a search result or a What changed line;
  - a tool other than Read (E04);
  - an earlier version.
- **An item not in the reader's book:** when the items map has no `itemId` for it (hidden, or no papers), the chip says **Now: item 6 · not in your book**, with no title, and the pages stay put. This uses only what E07's stream and E03's items map already give the reader (ADR-0062).
- **Polling fallback:** `useCurrentItem` polls when the stream is down (E07 T4). The follow works the same, only later.
- **Both modes:** the viewer is one component, so the full app's members get the follow too.

**As built (T5):**
- `useFollowMeeting` in `components/doc-viewer/follow-meeting.ts`, used by `MyBook`; `useCurrentItem` takes `enabled` (read only while the meeting is in progress and the copy is current). The chip is `FollowChip` in the viewer's bar, with its own polite live region.
- Pausing: a page outside the item's pages just after the reader used the pages (a wheel, a touch, a key, a press), a bookmark, a search result, a What changed line, a note's page, or a tool other than Read. A page turn inside the item's pages does not pause (log/T05.md, decision 1). A book opened at an item or a page starts paused.
- An item without a first page in the copy's items map (hidden, or no papers) shows its number from the reader's agenda.
- The meeting page in the frame draws no officer tabs, steps or actions; the chair keeps the Declarations tab. **Open in the full app** links to `?frame=full`, which the meeting's address keeps.
- No page needed a reflow fix at director scale (meeting, viewer, circulation, minutes, Notifications at 320–1280 px).

## 8. Background work
None. The choice is written in the request. The follow is client-side over E07's existing hints.

## 9. As built (T6): the close
- **Seed:** the Board Audit Committee's direct action BAC A1, "Agree with the external auditor the points of this year's management letter", owned by Demo Board Member, open, due five days after the seed (`DemoActionsSeeder`, filling gaps by its title; `DemoMeetingsIT`). It gives My actions and Home's actions line something to show. It is on the audit committee so the BRC's action taken report (E07) is unchanged. No record was seeded for Demo Board Member to sign: that needs the BRC's held minutes approved and a record made by the document server; signing in director mode is shown as Demo Director on the MCC record (E06's seed).
- **Leak suite:** director mode's pages are a surface of their own (`DIRECTOR` in `PaperSurfaceRegistry`), probed in `PaperLeakIT` and `RecusalLeakIT` with the reads the pages send (`/me/meetings`, also `from` 120 days back; `/me/votes`; `/me/signatures?state=WAITING`; `/me/actions?tab=MINE&limit=100`; `book/mine`; `/me/director-mode`). `GET`/`PUT /me/director-mode` are registered with the forum module's endpoints (no meeting or item content), as the registry's meta-test requires of every forum controller.
- **Journey:** `web/e2e/smoke/director/e08-director-cycle.spec.ts`. Signing there opens the sign dialog and cancels (sign-minutes.spec.ts signs the record); it skips where no record waits (no document server).
- **Visual baselines:** director Home in light and dark LTR and light RTL at 1280 px and on a phone (`web/e2e/visual/director.spec.ts`, mocked API). The other places and the opted-in pages are covered by the e2e size and reflow checks, not by baselines.
- **Home's data:** p95 493 ms locally (T4), under the 600 ms budget; dev does not run this branch, so the dev figure is taken after the merge (E10).
- **Docs:** ADR-0082 accepted with the ADR-0072 amendment; runbook `director-mode.md`; ASVS rows V7, V8 and V16; `demo-notes.md`.
