# E07 Live meeting mode — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13`.
> - **Phase-5 special test** (`§12`): real-time updates across multiple nodes. It is `LiveTwoNodesIT` on the PR stage and `LiveSimulation` on two nodes in `load`.
> - **Overview §5:** the recusal leak suite over the new surface (the stream).
> - **CI stages:**
>   - PR: unit, integration, matrix, leak suite, smoke e2e;
>   - nightly: browsers, visual;
>   - `load` (weekly, and by hand before the lane's PR): `LiveSimulation`.
> - Under the working rules, the lane runs its changed tests while building and the full suite before its PR.

## Risks covered
- A hint that carries content, or reaches the wrong tenant, user or topic.
- A hint sent for a rolled-back change, or lost for a committed one.
- A stream that outlives its session.
- Live hints that take the `NOTIFY` commit lock on business transactions.
- Memory or connection exhaustion: slow clients, too many tabs, a reconnect storm.
- A proxy that buffers the stream, leaving the page stale instead of polling.
- Two officers moving the meeting at once.
- A non-presenter moving it.

## Seed
- **The Phase 4 and E05 seed:**
  - the BRC (chair, vice-chair, `secretary@`, 7 voting members, an alternate);
  - `director@` recused from item 5;
  - `director2@` NOT_VOTING on item 7.
- **Added by E07:** nothing stored. The tests start the BRC demo meeting (IN_PROGRESS) in their own fixtures. T7 adds the demo steps.
- **Canaries:** the leak suite's `CANARY-…` strings in titles, motions and notes, checked on the recused member's stream.

## Tests per slice
| Task | Unit | Integration and persistence | Matrix and leak | E2E (own spec) | Other |
|---|---|---|---|---|---|
| T1 | `LiveMessageCodecTest`, `LiveQueueTest`, `LivePublisherTest`, jitter | `LiveStreamIT`, `LiveTwoNodesIT`, `CacheInvalidationIT` green | — | `live/t1-stream.spec.ts` | Modulith verify; contract (the SSE entry) |
| T2 | presenter rule (role × presence × recusal) | `LiveMeetingTopicsIT`, `PresenterIT`, `AttendanceIT` green | `p5-e07-live.yaml`, `p5-e07-presenter.yaml`; `RecusalLeakIT` adds the stream | `live/t2-presenter.spec.ts` | — |
| T3 | — | `LiveNotificationsIT`, `LiveSessionEndIT` (two nodes), `NotificationsIT` | user topic: only one's own | `live/t3-bell.spec.ts` | — |
| T4 | Vitest: the client state machine (a fake `fetch` stream), invalidation map, debounce, hidden tab, `Retry-After` | — | — | `live/t4-live-updates.spec.ts` (live and blocked) | bundle budget |
| T5 | — | resilience: listener killed under load | — | — | `LiveSimulation` (2 nodes); runbook |
| T6 | components: strip, chip, status, notes conflict | — | — | `live/t6-live-meeting.spec.ts` (three contexts) | axe, visual, RTL, keyboard |

## Authorisation matrix tests (design §4)
- **The stream:**
  - signed out: 401;
  - with the MFA step pending: 401 `mfa-required`;
  - a dead session cookie: `session-ended`;
  - an outsider's or another tenant's meeting: 404;
  - the officers topic for a member, chair or observer: not granted (absent from `hello.topics`);
  - a recused member: the meeting topic granted, ids only.
- **The move:** secretary ✓; `forums.manage` ✓; the chair PRESENT ✓; the chair absent 403; the vice-chair while the chair is PRESENT 403, while absent ✓; member, alternate, observer and guest 403; outsider 404.

## State-machine tests
- **The stream (design §1.2):**
  - Opening → Refused for 401, 404, 429 and 503;
  - Opening → Open;
  - Open → Closed for each `bye` reason (LIFETIME, SHUTDOWN, SESSION_ENDED, REPLACED) and for a failed or blocked write;
  - no message after Closed.
- **The client:** every transition in design §1.2, plus the forbidden ones: no reconnect while Idle, and no retry after a 404 (live off).
- **The progress (ADR-0064 amended):**
  - a move only IN_PROGRESS (`WRONG_STATE` in every other state, and for a circulation);
  - a stale `seq` gives `PROGRESS_MOVED`;
  - the same item is a no-op;
  - `seq` is strictly +1.

## Security tests
- **The leak suite:** a recused member's stream over a scripted meeting carries only the §1.2 fields, and no canary, user, vote or other-item id.
- **Codec fuzz:** a short Kotest property run on the PR stage, longer nightly. Random payloads are never accepted unless well-formed, and the decoder never throws past its boundary.
- **Cross-tenant:** the same topic under two tenants.
- **Cross-site:** a request with a foreign `Origin` gets no CORS headers; `SameSite` is covered by ADR-0023's tests.
- **Logs:** no payload in any log line (a log-capture assertion in `LiveStreamIT`).

## Performance
Design §7 budgets: `LiveStreamIT` asserts `hello` latency locally; `LiveSimulation` the rest on two nodes. Results go into design §7 as built.

## Accessibility and i18n
- **T6:**
  - axe on the meeting page in live mode;
  - the live region announces the new item once, politely, with focus unchanged;
  - the chip and the strip are reachable and usable by keyboard;
  - Arabic RTL visual baselines;
  - a manual screen-reader check (NVDA or VoiceOver) in T7.
