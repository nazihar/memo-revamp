# E07 Live meeting mode — tasks

> Step 5 of `AGENTS.md §5`. Lane **voting** (`phase5/voting`, worktree `E:/memo-p5-voting`), after E05 on the same branch. Under the Phase 5 working rules there is no PR per task: one PR for the lane. Each task commits, pushes the branch and writes `log/TNN.md`.
>
> **The transport and the server come first (T1–T5).** They can be built now, while E05 T8/T9 wait for the owner's board review. **T6, the screens, comes after E05 T8/T9** and builds on boards B2/B3 (`log/plan.md` L5). Screen tasks never change the contract. Each task adds its e2e tests in a spec file of its own under `web/e2e/smoke/live/`.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | The live channel: stream, hub, publisher, the shared listener, the proxies | L | — |
| T2 | Meeting topics, the hints from domain events, the presenter | L | T1 |
| T3 | The user topic: notifications; streams closed when a session ends | M | T1 |
| T4 | Web: the live client, polling as the fallback | L | T2, T3 |
| T5 | Across nodes: the two-node load run, the reconnect storm, tuning, the runbook | L | T4 |
| T6 | Web: live-mode screens (presenter strip, follow, notes beside the item, live status) | L | T5; **E05 T8/T9** |
| T7 | Close: ASVS rows, ADR accepted, demo notes, the journey on dev | M | all |

E05 T8/T9's builders use T4's `useLiveInterval(5_000, meetingId)` for the open vote, in place of a bare 5 s poll (T4 landed: `web/src/lib/live/live.ts`, design §3 "As built (T4)").

---

### T1 — The live channel (L)
- **Goal:** a signed-in tab holds one SSE stream. A hint published in a committed transaction on any node reaches it within a second; a rolled-back one never does.
- **Files:**
  - `backend/.../live/`, a new module: `package-info.java`, `Live.kt` (the published API `publish`), `LiveHub.kt` (registry, queue, writer), `LiveController.kt`, `LivePublisher.kt`, `LiveMessage.kt` (codec), `LiveProperties.kt` (`memo.live.*`: enabled, caps, heartbeat, lifetime, jitter);
  - `common/cache/PgNotificationListener.kt` becomes a listener for both channels (`NotificationChannelHandler` in `common`; the cache handler keeps the flush on reconnect);
  - `SecurityConfig` (ASYNC dispatch);
  - `web/nginx/default.conf.template` (`location = /api/v1/live`); `deploy/compose/edge/Caddyfile` (no `encode`); Helm values and ingress annotations; the Ansible `memo_env_keys` for any `MEMO_LIVE_*` it sets;
  - `contracts/openapi.json` (regenerated).
- **Acceptance:**
  - Given a signed-in user, when they `GET /api/v1/live`, then they get the padding, then `hello` within 100 ms (p95 locally), then heartbeats every 20 s.
  - Given a stream for user U, when a test hint for `user:U` is published in a transaction that commits, then U's stream gets it; when it rolls back, nothing.
  - Given tenant A's stream for U, when the same topic name is published under tenant B, then nothing arrives.
  - Given the node's cap is reached, when another stream opens, then 503 with `Retry-After`. Given 30 opens in a minute, then 429.
  - Given an 11th stream of one user on a node, then the oldest gets `bye REPLACED`.
  - Given a stream at its lifetime, then `bye LIFETIME` with a `retryMs`, and the request completes cleanly with no error logged.
  - Given the listener's connection is killed, then the caches flush and every local stream gets `resync`.
  - Given `memo.live.enabled=false`, then `/api/v1/live` answers 404.
  - Given nginx as built (compose), then events arrive unbuffered: `hello` within 1 s through the web container.
- **Tests:**
  - unit: `LiveMessageCodecTest` (round trip; refuses unknown kinds, oversize, bad UUIDs, free text), `LiveQueueTest` (folding, overflow → `resync`), `LivePublisherTest` (batching, folding, a failed flush dropped and counted), jitter bounds;
  - integration: `LiveStreamIT` (the acceptance above, with a real SSE client on the test server), `LiveTwoNodesIT` (a second hub and listener on the same database, as `CacheInvalidationIT` does: publish on A, receive on B; kill B's listener → `resync`), and `CacheInvalidationIT` unchanged and green;
  - Modulith verify;
  - e2e `live/t1-stream.spec.ts`: the page opens `/api/v1/live` and sees `hello` through the e2e proxy chain.
- **Size:** L. **Needs:** —.

### T2 — Meeting topics, hints from domain events, the presenter (L)
- **Goal:** a meeting's audience gets content-free hints for every live aspect, and the presiding chair can move the item in progress.
- **Files:**
  - `live/LiveEvents.kt` (synchronous listeners → `afterCommit` → `Live.publish`); `LiveController` (`?meeting=`, the `MeetingViewers` check, the officers topic);
  - `meeting`: `ItemProgressed` and `Attendance.progress` (the presenter rule, `If-Match` seq, a no-op on the same item, `role` in the audit), `ItemProgressResponse.seq`, `itemInProgress.by`;
  - `voting/VotingEvents.kt` (`BallotCast.meetingId`);
  - `minutes`: `ItemNotesSaved` from `ItemNotes.save`;
  - matrix `p5-e07-live.yaml`, `p5-e07-presenter.yaml`; the leak-suite registry entry.
- **Acceptance:**
  - Given a member in the audience, when they open `?meeting=m`, then `hello.topics` lists `user` and `meeting`. Given a secretary, `officers` too. Given an outsider, 404 before any byte of the stream.
  - Given an attendance event, a progress move, a declaration, a vote opened, cast, closed or cancelled, a decision, an agenda revision or a state change, then the matching kind of §1.2 arrives once after commit, with only its listed fields.
  - Given notes saved, then `meeting.notes` reaches the officers topic only.
  - Given the chair recorded PRESENT, when they move to item 6 with the current `seq`, then 200 with `seq + 1`, audited with role CHAIR. Given the chair is absent, the vice-chair may move; while the chair is present, the vice-chair gets 403 `NOT_PRESENTER`. A member gets 403.
  - Given a stale `If-Match`, then 409 `PROGRESS_MOVED` with the current item and `seq`. Given a move to the current item, then 200, with no new row, no audit and no hint.
  - Given a recused member's meeting stream over a scripted meeting, then only the §1.2 fields arrive (no vote, user or other item ids) and no canary.
- **Tests:**
  - unit: the presenter rule (role × presence × recusal);
  - integration: `LiveMeetingTopicsIT`, `PresenterIT` (every allowed and forbidden move), `AttendanceIT` unchanged and green;
  - matrix: the two yaml files;
  - `RecusalLeakIT`: the stream as a surface;
  - e2e `live/t2-presenter.spec.ts` (API level, no screen): the chair moves the item, and a member's stream sees `meeting.progress`.
- **Size:** L. **Needs:** T1.

### T3 — The user topic: notifications; streams closed when a session ends (M)
- **Goal:** the bell, Inbox summary and "votes waiting" are told at once, and a stream dies with its session on every node.
- **Files:**
  - `notification` (`NotificationsChanged` on notify, notifyAll, mark read and mark all read; one per recipient per transaction);
  - `identity` (`SessionEnded` from sign-out, ending a session from My security or by an administrator, a password change, suspension; the operator console's sessions too);
  - `live` (the user topic mapping; closing by session hash).
- **Acceptance:**
  - Given U has a stream, when a notification for U commits, then `user.notifications` arrives once, even when `notifyAll` writes several items for U.
  - Given U marks all read in tab 1, then tab 2 gets `user.notifications`.
  - Given U signs out on node A, then U's streams on node B get `bye SESSION_ENDED` within 2 s.
  - Given a session past its absolute limit, then the next reconnect is refused with `session-ended` 401.
  - Given a stream held for 10 minutes with no other request, then the session's last access moves only at each stream open. This is documented as the polling equivalent.
- **Tests:**
  - integration: `LiveNotificationsIT`, `LiveSessionEndIT` (two nodes);
  - `NotificationsIT` (the event is published; a rollback publishes nothing);
  - e2e `live/t3-bell.spec.ts` (API level): a notification creates a user hint on the stream.
- **Size:** M. **Needs:** T1.

### T4 — Web: the live client, polling as the fallback (L)
- **Goal:** the existing screens update within about a second through the channel and fall back to today's polling by themselves. Nothing changes visually.
- **Files:**
  - `web/src/lib/live/` (`LiveProvider` in the app shell for signed-in users; `useLive()`; `useLiveMeeting(meetingId)`; `useLiveInterval(fallbackMs)`; `useCurrentItem(meetingId)`; the kind → query-key map; debounce of 250 ms per key);
  - the bell, the Inbox summary, `AttendancePanel`, `AtTheMeeting`, `QuorumBanner` and `DecisionsPanel` move to `useLiveInterval`;
  - the meeting page calls `useLiveMeeting`.
- **Acceptance:**
  - Given a signed-in visible tab, then one `EventSource` exists. Entering a meeting reopens it with `?meeting=`, and leaving reopens it without.
  - Given `meeting.attendance`, then the attendance, quorum and quorum-changes queries refetch (only the mounted ones). Given `resync`, every live-registered active query refetches.
  - Given no `hello` within 10 s, or no heartbeat for 50 s, or 3 failures in 2 minutes, then the state is `polling`, with the old intervals; live is tried again after 10 minutes. Given 503 or 429, `Retry-After` is honoured. Given 404, polling stays until a reload.
  - Given the tab hidden for 2 minutes, then the stream closes. On visible, it reopens and the live queries refetch.
  - Given `bye`, then it reconnects after `retryMs`.
- **Tests:**
  - Vitest with a fake `EventSource` (every transition of the client's state machine in design §1.2, invalidations, jitter, hidden tab);
  - e2e `live/t4-live-updates.spec.ts`: two contexts; the secretary records an arrival and the member's banner changes within 3 s; with `/api/v1/live` blocked (route abort) it changes within 20 s by polling; a notification shows on the bell within 3 s;
  - the bundle budget check (the live client is in the shell, small).
- **Size:** L. **Needs:** T2, T3.

### T5 — Across nodes: load, the reconnect storm, tuning, the runbook (L)
- **Goal:** the overview's "real-time updates across multiple nodes" special test, measured, with defaults set from the measurements.
- **Files:**
  - `ci/onprem-stack.sh` or its compose profile (two backend nodes behind nginx for `load`);
  - `perf/.../LiveSimulation.kt` (Gatling SSE);
  - `.github/workflows/load.yml` (a job);
  - `docs/runbooks/live-updates.md`;
  - `design.md` §7 as built.
- **Acceptance:**
  - Given two nodes and 2,000 streams per node, plus a 15-member meeting with 50 observers and one secretary action a second, then commit → event p95 ≤ 1 s across nodes, heap growth ≤ 300 MB per node, and no errors.
  - Given one node restarted under that load, then every client is live again within 30 s, the only 5xx are 503 at the cap, and resync refetches are ≤ 4 per client.
  - The publisher's `NOTIFY` rate is ≤ 20 a second per node, and queue usage stays near 0.
  - **The runbook** covers:
    - the proxy settings (nginx, ingress-nginx, F5, and a TLS-inspecting proxy's "do not inspect `text/event-stream`" rule);
    - switching live off;
    - metrics and alerts;
    - PgBouncer and `memo.db.listen-url`;
    - what a user sees when live falls back.
- **Tests:**
  - load: `LiveSimulation` (weekly in `load`, and by hand before the lane's PR);
  - resilience: kill the listener connection under load and see `resync` with no stuck streams.
- **Size:** L. **Needs:** T4.

### T6 — Web: live-mode screens (L), after E05 T8/T9, on boards B2 and B3
- **Goal:** design §9 L1–L5, drawn on top of B2 and B3. The pieces are added to the Meeting boards first (`log/plan.md` L5), and only what the boards show is built.
- **Files:**
  - `features/meetings/live/` (`PresenterStrip`, `FollowChip`, the "Now" badge, `LiveStatus`), the notes side panel reusing E06's editor, and the meeting page;
  - messages (en; ar by hand; `pnpm --filter web i18n`).
- **Acceptance:**
  - Given the presiding chair, when they press Next item, then every member's page marks item n+1 "Now" within 1 s. A following member's page scrolls to it and the live region announces it; focus is unchanged.
  - Given a member who has scrolled away, then the chip "Now: item 6 · Go to it" shows, and pressing it scrolls to the item and resumes following.
  - Given two officers, when one moves the item after the other, then the second sees "The chair moved to item 6" and no move is lost.
  - Given two secretaries on the notes of one item, when one saves, then the other's editor refreshes if clean, or offers Show theirs or Keep mine.
  - Given a vote opened by the secretary, then the member's B3 card appears within 1 s.
  - Given polling, then the header says "Updates every 15 seconds".
- **Tests:**
  - component tests (strip, chip, status, notes conflict);
  - e2e `live/t6-live-meeting.spec.ts` (three contexts: chair, member following, member browsing);
  - axe, visual baselines, Arabic RTL, the keyboard path for Next and Previous.
- **Size:** L. **Needs:** T5; E05 T8/T9.

### T7 — Close (M)
- **Goal:** E07 closed.
- **Work:**
  - ASVS rows (V3, V7, V8, V13, V16 for the stream);
  - ADR-0079 accepted, with the amendments to ADR-0020, 0030 and 0064 final;
  - design "as built";
  - E07's demo notes for E10's `demo.md`: start the BRC demo meeting, then chair, member and secretary in three windows;
  - the journeys `live/*` run against dev after the lane's merge, and the load run's ids recorded;
  - a manual keyboard and screen-reader check of the follow announcement.
- **Tests:** the lane's full suite before its PR (working rules).
- **Size:** M. **Needs:** all.
