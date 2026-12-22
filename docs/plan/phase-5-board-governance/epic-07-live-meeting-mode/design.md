# E07 Live meeting mode — design

> Step 3 of `AGENTS.md §5`. Decisions: ADR-0079, which amends ADR-0020, 0030 and 0064. Builds on Phase 4 E05 (attendance, quorum and "Now: item n"), E06 (the secretary's notes per item) and Phase 5 E05 (votes and their events).
>
> **The transport and the server come first (T1–T5).** The live-mode screens (T6) come after E05 T8/T9 and build on boards B2/B3.

## 1. Domain model

### 1.1 What is new, and what is not
- **No new tables and no migration.** The item in progress (`meeting_item_progress`, append-only, ADR-0064), the notes per item (`minutes` `NoteStore`, E06) and votes (ADR-0076) exist already. E07 adds:
  - **the live channel:** streams, topics and messages, all in memory per node and never stored;
  - **the presenter rule:** who may move the item in progress, and `If-Match` on a move.
- **Topic** `(tenantId, name)`:
  - `user:<userId>`;
  - `meeting:<meetingId>`;
  - `officers:<meetingId>`.
- **Message** `(tenantId, topic, kind, id?, n?)`:
  - `id` is a meeting or an item id;
  - `n` is a sequence, version or revision;
  - **never a user id, a vote id, text, a count or a choice.**
- **Stream:** one per tab, on one node. It has:
  - the user and the session's primary id (for closing it when the session ends);
  - its topics, fixed at open;
  - a bounded queue (64);
  - its open time, and a deadline (5 min ± 30 s).

### 1.2 Messages and who gets them
| Event (module, published in the changing transaction) | Kind | Topic | Body |
|---|---|---|---|
| `NotificationsChanged` (new; `notification`: notify, notifyAll, mark read, mark all read) | `user.notifications` | `user:<u>` | — |
| `MeetingChanged` (STARTED, ENDED, CANCELLED, RESCHEDULED, CIRCULATED, CLOSED…) | `meeting.state` | `meeting:<m>` | `{meetingId}` |
| `AgendaPublished` | `meeting.agenda` | `meeting:<m>` | `{meetingId, revision}` |
| `AttendanceChanged` | `meeting.attendance` | `meeting:<m>` | `{meetingId}` |
| `ItemProgressed` (new; `meeting`, from `Attendance.progress`) | `meeting.progress` | `meeting:<m>` | `{meetingId, itemId, seq}` |
| `DeclarationChanged` | `meeting.declarations` | `meeting:<m>` | `{meetingId}`: never the user, the item or `recused` |
| `VoteOpened`, `BallotCast`, `VoteClosed`, `VoteCancelled` | `meeting.votes` | `meeting:<m>` | `{meetingId}`: never the vote, the item or the seat |
| `DecisionRecorded` | `meeting.decisions` | `meeting:<m>` | `{meetingId}` |
| `ItemNotesSaved` (new; `minutes`, from `ItemNotes.save`) | `meeting.notes` | `officers:<m>` | `{meetingId, itemId, seq}` |
| `SessionEnded` (new; `identity`: sign-out, ended from My security or by an administrator, password change, suspension) | — (closes the streams; never sent to a browser) | internal `session:<hash>`, across nodes | the SHA-256 of the session's primary id |
| the listener reconnects, or a stream's queue overflows | `resync` | that node's streams, or that stream | — |

- **The current item's id is sent** to the whole audience, the recused included. They keep the item's number and title (ADR-0062), and need to know when to leave and come back.
- **`BallotCast`** gains `meetingId`, an additive change to a published event. `seatId` stays inside the server.
- **The stream's protocol states** (server side):

```mermaid
stateDiagram-v2
  [*] --> Opening: GET /api/v1/live
  Opening --> Refused: 401 / 404 meeting / 429 / 503 cap
  Opening --> Open: padding, hello
  Open --> Open: message, heartbeat (20 s)
  Open --> Closed: bye LIFETIME (≈5 min) / bye SHUTDOWN / bye SESSION_ENDED / bye REPLACED (11th stream of the user)
  Open --> Closed: write failed or blocked 10 s (client gone)
  Refused --> [*]
  Closed --> [*]
```

- **The client's live state** (web):

```mermaid
stateDiagram-v2
  [*] --> Connecting: signed in, tab visible
  Connecting --> Live: hello within 10 s
  Connecting --> Polling: timeout / 3 failures in 2 min / 404 (live off)
  Live --> Connecting: bye, error (jittered retry); then resync of live queries
  Live --> Polling: no heartbeat for 50 s
  Polling --> Connecting: after 10 min (not when live is off)
  Live --> Idle: tab hidden for 2 min (stream closed)
  Polling --> Idle: tab hidden
  Idle --> Connecting: tab visible (and resync)
```

### 1.3 The presenter (ADR-0064 amended)
- **Who moves the item in progress** (`POST /meetings/{m}/progress`):
  - the meeting's secretaries and `forums.manage` (as today);
  - the **presiding chair**: the chair, or the vice-chair when the chair is not recorded PRESENT. They must themselves be recorded PRESENT.
- **Who does not:** anyone else gets 403 `NOT_PRESENTER`.
- **Item-aware for the chair (the lead's decision on the review, 2026-12-22, S9):** a chair or vice-chair recused from the item in progress (an effective declaration: declared and leaving, or ruled out) does not preside over it. For that item the next seat presides (the vice-chair, as the casting vote passes to them); the chair moves the meeting *to* the item and presides again from the next one. Their register says `presidingRecused` and the page shows them a plain note in place of the strip. `presentingAs` says in what capacity the viewer presents. Secretaries and `forums.manage` are not limited: the recused keep the item's title.
- **The meeting must be IN_PROGRESS** (409 `WRONG_STATE`, as today).
- **`If-Match: "<seq>"`** is optional for old clients and sent by every new screen. `seq` is the number of progress rows. A stale one gets 409 `PROGRESS_MOVED` with the current item and `seq`.
- **Invariants:**
  - progress rows stay append-only;
  - the current item is the last row;
  - `seq` grows by exactly 1 per move.
- Moving to the item already in progress is a no-op that answers the current row: no row, no audit and no message.

### 1.4 ERD (existing tables E07 reads; nothing new)

```mermaid
erDiagram
  meeting ||--o{ meeting_item_progress : "items in progress (seq = count)"
  meeting ||--o{ meeting_attendance_event : register
  meeting ||--o{ meeting_item : agenda
  meeting_item ||--o{ minutes_item_note : "notes (seq per item)"
  meeting_item ||--o{ voting_vote : votes
  identity_http_session ||--o{ live_stream : "in memory only"
```

## 2. Modules and events
- **`live` (new Spring Modulith module, `com.memo.live`)** holds:
  - `LiveHub`: a registry by `(tenant, topic)`, with a queue and a writer on a virtual thread per stream;
  - `LiveController`: `GET /api/v1/live`;
  - `LivePublisher`: queues after commit and flushes every 50 ms;
  - `LiveEvents`: synchronous `@EventListener`s that map domain events to messages with `afterCommit`. **They are not `@TransactionalEventListener`,** which would write a Modulith publication row for every hint.
- **It depends on** the events of `meeting`, `voting`, `minutes`, `notification` and `identity`, plus `MeetingViewers` (the topic check at open). Nothing depends on `live`.
- **`common.cache.PgNotificationListener`** becomes a listener for both channels: `memo_cache` goes to the caches and `memo_live` to `LiveHub`, through a handler interface in `common`, so `common` does not depend on `live`. A reconnect calls every handler's `reconnected()`.
- **New events, ids only (`TenantScopedEvent`):**
  - `NotificationsChanged(userId)`;
  - `ItemProgressed(meetingId, itemId, seq)`;
  - `ItemNotesSaved(meetingId, itemId, seq)`;
  - `SessionEnded(sessionHash)`. It is a `PlatformEvent` for the operator console's sessions, a tenant event otherwise. *As built (T3):* `SessionEnded(tenantId, sessionKey)`, tenant only; operator sessions hold no stream (§3 "As built (T3)").
- **The book (E01–E04 lane)** reads the same `meeting.progress` message, through the web hook `useCurrentItem(meetingId)`, once that lane has landed (`log/plan.md` L4).

## 3. API sketch
| Method and path | Request, response | Who | Errors |
|---|---|---|---|
| `GET /api/v1/live` | Query `meeting?`. Response `text/event-stream`: `: pad…`, `retry: <2–20 s>`, `event: hello` `{streamId, topics, heartbeatMs, lifetimeMs}`, `event: heartbeat` `{}` every 20 s, then the messages of §1.2, `event: resync` `{}`, `event: bye {reason, retryMs}`. Every event has a `data:` line (a browser drops one without). Headers `Cache-Control: no-store`, `X-Accel-Buffering: no` | signed in (full session, MFA done). The meeting topic if the viewer may read the meeting (`MeetingViewers`); officers if they manage it and are recused from no item of the meeting (T2) | 401 (`session-ended` as usual); 404 meeting (the same as its own 404); 406 unless the `Accept` names `text/event-stream` itself (T1; no wildcard since the review of PR #407); 403 when `Sec-Fetch-Site` is sent and is not `same-origin`; 429 open rate; 503 node cap, with `Retry-After`; 404 when `memo.live.enabled=false` |
| `POST /api/v1/meetings/{m}/progress` (existing) | `{itemId}`, `If-Match: "<seq>"` (new, optional), `Idempotency-Key` → `{itemId, startedAt, seq}` (adds `seq`) | secretaries, `forums.manage`, **the presiding chair** (new) | 403 `NOT_PRESENTER`; 409 `WRONG_STATE`, `PROGRESS_MOVED` |
| `GET /api/v1/meetings/{m}/attendance` (existing) | `itemInProgress` gains `seq` and `by` (`{name, role}`: "Moved by the chair") | as today | — |

- **The stream is in the OpenAPI** (`text/event-stream`, with the event names in its description). The web does not use the generated client for it: `EventSource` is its own fetch.
- **Every other live read is an existing endpoint.** Recusal, RLS, ETags and rate limits are unchanged.
- **Gotchas for builders:**
  - Spring Security on `ASYNC` dispatch. An emitter that times out must complete with no error body, because the response is already committed.
  - The emitter's timeout is the stream's lifetime plus a margin.
  - Tomcat holds no thread while waiting.
  - nginx: a new exact `location = /api/v1/live` with `proxy_buffering off`, `proxy_read_timeout 75s` and `gzip off`.
  - Caddy: `/api/v1/live` joins the `@files` matcher's exclusion from `encode`.
  - Vite's dev proxy passes the stream as it is.
  - Helm: the ingress annotations for buffering and the read timeout are in the values and the runbook.
- **As built (T1, 2026-12-21):**
  - **The servlet's own async mode, not `SseEmitter`.** `LiveController` checks the switch, the open rate and the node's cap, sets the headers, calls `request.startAsync(request, response)` and hands the response to `LiveHub`, which writes the opening (padding, `retry:`, `hello`) on the request thread and starts the stream's writer. The stream always ends by `AsyncContext.complete()` (after `bye`, a failed write, or the container's error or timeout callback). There is no async dispatch, so nothing passes through Spring Security or the exception handlers again, and an ended stream logs nothing and writes no error body. **`SecurityConfig` needed no change** (no `ASYNC` dispatch happens); `LiveStreamIT` reads streams to their end on a real Tomcat and checks the log.
  - **`Accept`:** a request whose `Accept` names no type that includes `text/event-stream` (a JSON client) gets 406 before the open rate is counted; no `Accept` is accepted. The authorisation matrix asks for JSON, so its allowed cells end at once instead of holding a stream open. As changed in the review of PR #407 (SR5, the lead's decision): the `Accept` must name `text/event-stream` itself (no `Accept`, `*/*` or `text/*`, as a browser's top-level navigation sends, is 406), and a request whose `Sec-Fetch-Site` is present and not `same-origin` gets 403, so a link from another site cannot open the victim's stream with its SameSite=Lax cookie.
  - **The heartbeat is an event** (`event: heartbeat`, `data: {}`), not a comment: `EventSource` never shows comments to the page, and T4's client must see heartbeats to fall back to polling.
  - **The servlet's async timeout** is the lifetime plus its jitter plus 30 s, so a stream always ends by its own `bye` first.
  - **A write blocked for 10 s:** the hub's watchdog (once a second) takes the stream out of the registry at once and frees its place under the caps; the writer itself ends when the container's write fails.
  - **Freeing a stream's place (review of PR #407, CR3, CR4, SR1):** a stream registered holds its place until its writer ends, whatever ends it (a bye, an `IOException`, or any other exception from the sink); a failure before the writer starts (an opening write throwing more than an `IOException`) frees it at once and goes on to the caller; the second session check counts a check that throws as an ended session. The registry changes a topic's or a user's set only inside its map entry's `compute`, so a stream added while the last other stream of its topic is removed is never left off the topic.
  - **The shared listener's phase** is now `DEFAULT_PHASE - 512`: on shutdown the hub (`DEFAULT_PHASE`) says `bye` first, then the publisher (`- 256`) flushes, then the listener closes, all before the web server's graceful shutdown (`- 1024`) waits for open requests.
  - **Settings** `memo.live.*`: `enabled` (`MEMO_LIVE_ENABLED`), `max-streams` (`MEMO_LIVE_MAX_STREAMS`), `max-streams-per-user`, `heartbeat`, `lifetime`, `lifetime-jitter`, `write-timeout`, `flush-interval`. Helm `live.enabled` and `live.maxStreams`; the on-prem `.env` `MEMO_LIVE_ENABLED`. Ansible sets none of them (the default is on).
  - **Metrics:** `memo.live.streams` (gauge), `memo.live.streams.opened`, `.refused`, `.closed{cause}`, `memo.live.messages{outcome}` (queued, folded, overflowed, closed), `memo.live.resyncs`, `memo.live.published{outcome}` (sent, folded, dropped, failed), `memo.live.flush` (timer), `memo.live.rejected{reason}`, `memo.live.notify.queue.usage` (sampled every 10 s).
- **As built (T2, 2026-12-21):**
  - **Topics at open (`LiveTopics`):** the user's own; with `?meeting=`, `MeetingViewers.of` in one read-only tenant transaction (the meeting module's 404 otherwise); the officers' topic only for those who keep the notes (`manages`: secretaries and `forums.manage`) **and are recused from no item of the meeting**. A notes hint names its item, so a recused secretary would learn which item's notes changed (lead's rule L6: when, never which item); they get the notes through the editor's own reads. The topics are fixed for the stream's ≈5 minutes (threat I4).
  - **Order of the checks:** switch (404), topics (the meeting's 404), `Accept` (406), `Sec-Fetch-Site` (403), open rate (429), cap (503). The topic check comes before the `Accept`, so a JSON client (the authorisation matrix) learns the 404 a browser would. Since T5 the cap comes second, right after the switch, so a full node refuses before any read (§7 "Tuned"); the hub checks it again when it registers the stream.
  - **The mapping (`LiveEvents`):** synchronous `@EventListener`s, one per event; the four vote events share one listener (`@EventListener(classes = …)`). `MeetingChanged` of any change is `meeting.state` without a version. A progress move publishes `ItemProgressed` **and**, as before, `AttendanceChanged` (E06's decision screen listens to it), so the audience gets `meeting.progress` and `meeting.attendance`.
  - **A transaction's hints are queued together** when it commits (`LivePublisher` keeps one synchronization per transaction), so one flush sends them all and folds repeats: a register of arrivals is one `meeting.attendance`, never two in two flushes.
  - **The presenter (`Presenters`, `PresenterRule`):** a visible meeting (404), then the actor must hold a secretary's, chair's or vice-chair's seat today or `forums.manage` (403 `NOT_PRESENTER`, before the state, so a member gets 403 in any state), then the state (409 `WRONG_STATE`), then presence: the chairs recorded PRESENT preside, else the vice-chairs recorded PRESENT. PRESENT is the register's state: a chair who stepped out of an item is still PRESENT.
  - **Order inside a move:** the presenter, then the no-op (the item already in progress answers the current row and `seq`, even with a stale `If-Match`: the meeting is where the client wants it), then `If-Match` (409 `PROGRESS_MOVED` with `seq` and, when there is one, `itemId`), then the item's checks.
  - **`seq`** is the number of progress rows; the answer of a move is read back (`AttendanceReads.progressed`), so the POST and the register agree to the microsecond. The idempotency record keeps `item|startedAt|progressId`; the fingerprint of a request without `If-Match` is the one stored before E07, so a repeat across the upgrade replays.
  - **`itemInProgress.by` `{name, role}`:** the mover's name and **their seat in the committee today** (SECRETARY, CHAIR, VICE_CHAIR; MANAGER without one). The audit's `role` is the capacity used at the time (a secretary's seat first, then `forums.manage`, then presiding). They differ only for a `forums.manage` holder who also sits as chair and moved while not presiding: audited MANAGER, shown CHAIR.
- **As built (T3, 2026-12-21):**
  - **`NotificationsChanged(tenantId, userId)`** (`notification`, published API): `notify` publishes it when it writes an in-app item; `notifyAll` once per recipient who got at least one item; mark read and mark all read only when something was unread. An email alone, or a read of nothing new, publishes nothing. `LiveEvents` maps it to `user.notifications` on `user:<u>` with the body `{}`. Repeats in one transaction (two `notify` calls) fold in the publisher's per-transaction batch, so the user's tabs get one hint per transaction.
  - **`SessionEnded(tenantId, sessionKey)`** (`identity`, published API, beside `SessionKeys`). The key is the **first 128 bits of the SHA-256 of Spring Session's primary id**, written as a UUID so it travels in the payload like any id; the primary id stays when the session id changes (MFA, step-up), so a stream opened before a step-up still closes. Never the session id (the cookie's value).
  - **Where a session ends** (`identity.session.SessionEndings`: the keys are read before the delete, published after it): sign-out (`SessionStore.end`), a new sign-in in the same browser (`SessionStore.start`), `SessionRevocation.revoke`/`revokeAll` (My security's "sign out" of one session, a password change and a password reset, an administrator's "sign out everywhere", deactivation, an MFA reset, a privilege gained that needs MFA), and a tenant suspended (`TenantSuspensionSessions`, `delete … returning`). Inside a transaction (suspension, privilege) the hints go after commit; outside one (sign-out, revocations) at once.
  - **Operator console sessions publish nothing.** The operator chain covers the platform API only, so no live stream can open on the console's host; the design's `PlatformEvent` for them is not needed. The operator console's own act that ends tenant users' sessions (suspending an organisation) is covered.
  - **`live`:** the internal topic `session:<key>` and kind `session.ended` (no field) in the codec. A stream gets its session at open (`SessionKeys.current`, one indexed read on `identity_http_session.session_id`; a session gone meanwhile gets the chain's 401 `session-ended`) and is registered under `session:<key>` besides its topics; `hello.topics` never lists it. The hub never writes `session.ended`: it closes the session's streams with `bye SESSION_ENDED` (retry 0.25–2 s), and the reconnect gets 401 `session-ended`. A forged `session.ended` (threat T1) closes a stream only if it names that session's key, which only the session table's readers can derive; the reconnect then succeeds.
  - **The absolute timeout** (fixed at sign-in) also ends a stream: its deadline is the earlier of its lifetime and the session's absolute end, with `bye SESSION_ENDED` at the latter. The idle timeout needs nothing: a tab with a stream reconnects about every 5 minutes, and each open touches the session (the request saves it), as today's polling does; between opens the stream never touches it (`LiveSessionEndIT`).
  - **Residual:** a session that ends while its stream is being opened (between `SessionKeys.current` and the registration) keeps that stream until its lifetime (≤ 5 min 30 s), as threat I4 already accepts for topics. A privilege change whose transaction rolls back after the sessions were deleted (Spring Session deletes in its own transaction) closes no stream; the sessions are gone, so the reconnect is refused anyway.
- **As built (T4, 2026-12-21):**
  - **The race above is closed.** `LiveHub.open` asks for the session once more right after the stream is registered under its session's topic (`LiveController`: `SessionKeys.current(request)`, one more indexed read per open); a session gone by then gets `bye SESSION_ENDED` at once. `SessionEnded` is published after the delete, so a session that ends after that second read finds the stream registered (`LiveSessionEndIT`). The privilege-rollback residual stays.
  - **The web client reads the stream with `fetch`, not `EventSource`** (`web/src/lib/live/client.ts`). `EventSource` shows the page neither the status nor the headers of a refused open, and the client must tell live switched off (404: poll until a reload) from a busy node (503 or 429: wait `Retry-After`) and from an ended session (401 `session-ended`: the app's "You were signed out"). A small parser (`sse.ts`) reads the body as the HTML standard does; the request sends `Accept: text/event-stream`, the session cookie and `cache: no-store`. Still one stream per tab, `connect-src 'self'`, no new dependency. The server's `retry:` line is not used: the client chooses its own retry.
  - **Its states** (design §1.2's diagram, as built): `connecting`, `live`, `polling`, `idle`, and `off` (signed out or stopped). Hello within 10 s; no event for 50 s (or 2.5 heartbeats if the server's heartbeat is longer) → `polling`; three failures in two minutes → `polling`; a failure retries after 1 s, 2 s (doubling, at most 30 s), jittered down to half; `polling` tries live again after 10 minutes; `bye` reconnects after its `retryMs`, except **`bye REPLACED`, which polls**: reconnecting would replace another of the user's tabs, round and round. A 404 on `?meeting=` first reopens without the meeting (the user's topic still works; the meeting's screens keep polling); a 404 without it is live switched off. A stream that ends without `bye`, a refused fetch, and a 200 that is not `text/event-stream` (a proxy's own page) are failures. Hidden for 2 minutes → `idle` (a polling tab at once); visible again → `connecting`, unless the tab is still inside its 10 minutes of polling, which it then finishes (no new attempt on every tab switch).
  - **Refetching (`hints.ts`):** each kind names the generated queries it reads again (`queryKey[0]._id`), for the hint's meeting (`path.meetingId`; a query without one, a vote by id or "votes waiting", whatever the meeting); only the active ones are fetched (`invalidateQueries`, `refetchType` active), the others are marked stale. 250 ms per query from its first hint; hints meanwhile join that read. `user.notifications`: the unread count, the bell panel's list, the Inbox summary, `getMyVotes`. `meeting.attendance`: attendance, quorum, quorum changes. `meeting.progress`: attendance, quorum. `meeting.declarations`: the declaration register, the viewer's declarations, quorum, the agenda. `meeting.votes`: the meeting's votes, `getVote`, `getMyVotes`. `meeting.decisions`: decisions, an item's decision history, the meeting's votes. `meeting.agenda`: the agenda and the meeting. `meeting.state`: all of these for the meeting. **`meeting.notes` refetches nothing yet:** the notes editor keeps unsaved text; T6 adds its conflict handling. `resync` reads every live query again.
  - **After a gap:** every `hello` reads again the live queries answered before it arrived (hints sent before the stream was registered were lost), so the ≈5-minute reconnect is also the safety refetch. As changed in the review of PR #407: the first `hello` of a page does too (it used to skip answers from the 5 s before the request, so a change made while the stream registered was missed and the page then stopped polling); a page load reads its live queries twice.
  - **`useLiveInterval(fallbackMs, meetingId?)`** returns `false` while live and the old interval otherwise; with a meeting, live only once the stream holds that meeting's topic. The bell (60 s), the Inbox summary (60 s), `AtTheMeeting`, `QuorumBanner`, `AttendancePanel` and `DecisionsPanel` (15 s) use it; `MeetingPage` calls `useLiveMeeting`. **E05 T8/T9:** `refetchInterval: open ? useLiveInterval(5_000, meetingId) : false`. `useCurrentItem(meetingId)` (`current-item.ts`) gives the register's `itemInProgress` (with `seq`) for the book (E08) and T6.
  - **Loading (NFR P5):** the frame carries only the store, the hooks and the provider (`live.ts`, `LiveProvider.tsx`); the client is its own chunk, loaded once signed in (2.9 KB gzip). `refreshSummaryOnChanges` moved to `features/inbox/summary-refresh.ts`, so the summary's hooks (and the live hook) left the entry's `framework` chunk. Budget figures: `/` 230,297 (+589), `/login` 217,526 (−293), Home signed in 243,786 (+4,410, of which the client chunk 3,811), against 256,000.

## 4. Authorisation matrix
| Action | Secretary | Presiding chair | Chair not presiding / vice-chair while the chair is present | Member, alternate | Recused from the current item | Observer, guest | `forums.manage` | Outsider, other tenant |
|---|---|---|---|---|---|---|---|---|
| Open the stream (user topic) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | own only |
| Meeting topic | ✓ | ✓ | ✓ | ✓ | ✓ (ids only) | ✓ if in the audience | ✓ | 404 |
| Officers topic (notes) | ✓ | — (not opened) | — | — | — | — | ✓ | 404 |
| Move the item in progress | ✓ | ✓ if PRESENT | 403 `NOT_PRESENTER` | 403 | as their role | 403 | ✓ | 404 |
| Read what a message points at | the existing endpoints' rules, unchanged ||||||||

- **Matrix files:**
  - `p5-e07-live.yaml`: topics × roles, the meeting and officers topics refused with 404;
  - `p5-e07-presenter.yaml`: the move.
- **The recusal leak suite** adds the stream as a surface. A recused member's meeting stream, over a whole scripted meeting (declaration, recusal, a vote opened, cast and closed, a decision, notes), carries:
  - only the kinds and fields of §1.2, with no canary and no id other than the meeting and the current item;
  - and nothing at all on the officers topic, which they cannot open.

## 5. Audit events
- **`meeting.item.progressed` (existing) gains `role`:** SECRETARY, MANAGER, CHAIR or VICE_CHAIR. A no-op move is not audited.
- **No audit is written for opening or closing a stream.** It reads no content, so it is not a sensitive read under AGENTS §3.3. Metrics and structured logs record it instead: tenant, user id, stream id, node, and the close reason. No payloads are logged.
- **A caught spoofed or malformed `memo_live` payload** gets a warning log with the reason and a counter. The payload itself is not logged.

## 6. Tenancy, RLS and migrations
- **No new table, no migration.** Nothing to expand or contract. `BallotCast` and `AttendanceResponse` change additively, and old clients ignore `seq`.
- **The tenant on the stream** comes from the session's host (ADR-0022), like every request.
  - Topics are keyed by `(tenant, topic)` in the registry.
  - The listener drops any message whose tenant has no subscriber, and never routes by topic name alone.
  - A cross-tenant test publishes the same meeting id under tenant B and sees nothing reach tenant A.
- **The publisher's flush runs outside any tenant context** (`pg_notify` touches no table), as `CacheInvalidation` already does without a transaction.
- **Stream writers do no database work,** so they need no tenant context.
- **The topic check at open** runs in one `readInTenant` transaction and then lets the connection go.

## 7. Performance budgets
| What | Budget | How |
|---|---|---|
| `GET /api/v1/live` to `hello` | p95 100 ms | session load plus one `MeetingViewers` read, then no connection held |
| Commit → event in another node's browser | p95 1 s, p99 2 s | 50 ms flush, `NOTIFY`, dispatch to queues, an immediate write |
| Streams per node | 2,000 (default cap) within +300 MB heap and < 5 % of a core idle (100 heartbeat writes a second) | measured in T5; the cap is a setting |
| `NOTIFY` transactions | ≤ 20 a second per node, a batch ≤ 500 messages, each ≤ 256 bytes | the publisher folds identical keys |
| Reconnect after a node restarts (1,000 streams) | everyone live again within 30 s; no 5xx but 503 at a cap; refetches ≤ 4 per client | `bye` with a random 1–20 s retry; refetch only the active queries |
| A meeting of 15 members and 50 observers, one secretary action a second | refetch p95 within the endpoints' own budgets (attendance 80 ms, votes 50 ms) | ETag/304 where it exists; debounce 250 ms per key on the client |
| Database | +0 pooled connections; listeners stay at 1 per node | the shared listener connection |

**As built (T5, 2026-12-21):**
- **The load stage:** `deploy/compose/onprem/compose.load.yaml` (with `MEMO_LOAD_NODES=2 ci/onprem-stack.sh up`) adds `backend-2`, which also answers to `backend`, so the web image's nginx (`proxy_pass http://backend:8080`) resolves both nodes and sends requests round robin. Each node is published on 127.0.0.1 (18101, 18102) and so is its JMX (18111, 18112; the actuator's `metrics` over JMX, the management port's HTTP endpoints stay closed). `perf/…/LiveSimulation.kt` (Gatling SSE) and the weekly `load.yml` job `live-load` run it twice: steady (3,900 user streams through the proxy, a meeting of 65 streams half on each node, the secretary moving once a second on node 1) and restart (1,900 streams, node 2 restarted). The simulation's streams behave as the page does (`retryMs` after `bye`; 1 s, 2 s … 30 s after a refused open; polling for 10 minutes after three failures in two minutes or 50 s of silence). Its summary (`live-*.json`) gives commit → event per node, reconnect times, each node's heap, streams and `NOTIFY` rate, and `pass`.
- **Tuned:** a node at its cap (or stopping) now refuses an open **before any read** (`LiveHub.refuseWhenFull`, first thing in `LiveController.open`): the topics, the rate limit and the session were 4–5 database round trips per refused open. In a first run at 2 × 2,000 streams with a node restarted, the survivor's refusals queued 1,700+ requests on its pool of 10 connections, and opens failed with 500 (the session could not be read in time). The defaults stay: the cap 2,000 a node, 10 a user, heartbeat 20 s, lifetime 5 min ± 30 s, flush 50 ms.
- **Measured locally** (one Windows workstation: both nodes at `-Xmx1g`, PostgreSQL, nginx and Gatling on it, two other builders working; `log/T05.md` has the runs):

| What | Budget | Measured |
|---|---|---|
| Commit → event, 3,965 streams + 65 meeting clients (13,362 events) | p95 1 s, p99 2 s | same node p95 889 ms; **other node p95 930 ms, p99 1,334 ms**, max 2.2 s. Timed from the move's request, which itself took p50 379 ms, p95 917 ms on this machine: the hint arrives as the move's answer does. With 1,900 streams + 20 clients: p95 191 ms. |
| Heap per node with ~1,980 streams (after a full GC) | +300 MB | +231 MB and +193 MB (an earlier run: +216, +222) |
| CPU per node, ~1,980 streams idle | < 5 % of a core | 2.8 % and 5.3 % (80–86 % while 65 clients read the register and the quorum after every move) |
| `NOTIFY` transactions; queue usage | ≤ 20 a second; ~0 | ≤ 1.0 a second (one move a second); 2.9 × 10⁻⁶ |
| Node restart (939 streams on it, 1,900 in all) | live within 30 s; 5xx only 503 | p50 11.0 s, p95 19.6 s, max 20.7 s; the other node went from 954 to 1,881 streams in 21 s; no 5xx |
| The listener connection killed under load | `resync`, no stuck stream | the node reconnected; each of its 953 streams got one `resync` and stayed open |
| Register refetch after a hint | attendance p95 80 ms | **missed on this machine:** p95 941 ms with 65 clients (130 reads a second, nodes at 85 % CPU), 133 ms with 20 |

- **Not shown locally, left to the weekly job:** the register refetch within 80 ms; 2 × 2,000 streams with a node restarted (one node cannot hold both nodes' streams at the cap: the restarted node's clients get 503 and poll until it is back, which the runbook says).
- **Refetches after a reconnect** stay as T4 built them (1–4 reads per page); the simulation models the meeting page's two.
- **Sizing (lead's decision, 2026-12-21, T7):** the Helm default stays 2,000 streams a node. A rolling restart keeps everyone live only while each node is at or below half its cap; above that, raise `live.maxStreams` with the memory limit (about 115 MB of heap per 1,000 streams). A single organisation is expected far below it. The runbook (`docs/runbooks/live-updates.md`, "Capacity") says so.
- **The register's refetch, after T5 (T7):** `EXPLAIN` of every statement of `GET /meetings/{m}/attendance` (officer and member, a meeting of 9 with 8 present) showed index scans only, each under 0.1 ms: no missing index, and no N+1 (the count does not grow with the people). The read was round trips: 19 statements (18 for a member), the register rows, the moves and the names read two to four times each, and the presenter's seat read for "Moved by the chair". Now each is read once and the seat comes from the cached roster: **12 statements, mean 36 → 17 ms** for both (Testcontainers on the workstation, 50 reads after warm-up). `RegisterReadsIT` holds the count. The 80 ms p95 under 65 clients is still for the weekly `live-load` job to show on a machine of its own.
- **Measured at the close (E10 T2, the weekly `live-load` job on a hosted runner; `epic-10-close-out/log/T02.md`):** master's run (50991480266) **failed** its one assertion: the register refetch p95 176 ms, with 6,456 of 17,224 refetches refused, because the web image's nginx ran out of connections ("1024 worker_connections are not enough": every stream holds two, the client's and the backend's). Fixed in the image (`worker_connections 16384`, `worker_rlimit_nofile 40000`; commit 31cca355; the runbook's proxy table says so), the job passed on `phase5/close` (run 51006676769). **Steady** (3,900 user streams, 65 meeting clients, two nodes): commit → event **p95 82 ms, p99 141 ms** (node 2 p95 81 ms; budget 1 s and 2 s); the register refetch after a hint **p95 16 ms**, 19,066 reads, none failed (budget 80 ms); heap **+208 and +204 MB** (budget +300); `NOTIFY` ≤ 1 a second; streams reopened at their lifetime p95 2.6 s. **Restart** (1,900 streams, node 2 restarted): everyone live again **p95 19.4 s, max 21.0 s** (budget 30 s); commit → event p95 65 ms; the refetch p95 17 ms; `pass: true` for both. All met.

## 8. Background work
- **There is no db-scheduler job.** The work is:
  - **the publisher thread per node:** flush every 50 ms;
    - a failed flush is logged and counted, then dropped, never retried: hints are idempotent and the clients' safety refetch covers them;
    - the queue is bounded at 10,000, and above that the oldest messages are dropped and counted;
  - **the listener's dispatch:** decode, check, enqueue; it never blocks on a socket;
  - **a writer per stream:** messages and the heartbeat.
- **Idempotency:** messages are hints, and a duplicate only refetches. Moves keep their `Idempotency-Key`.
- **Shutdown** (`SmartLifecycle`, in this order):
  1. stop accepting streams, which answer 503 and `Retry-After`;
  2. send `bye SHUTDOWN` with a random retry to every stream and complete it;
  3. flush the publisher;
  4. stop the listener.

## 9. UX — wireframe level (T6, after E05 T8/T9; on boards B2 and B3)
**Nothing visual changes in T1–T5.** T4 only swaps polling for the channel, behind the same screens.

**L1. The presenter strip** (secretary and presiding chair; the meeting page, IN_PROGRESS):
- A bar above the agenda: "Now: item 5 — Credit facility, ABC Ltd", with **Previous item** and **Next item**.
- Every item's card has **Make this the current item**.
- A move is one press: no dialog and no step-up.
- After a 409, a notice: "The chair moved to item 6", and the strip shows item 6.
- "Moved by the chair, 10:42" under the title.

**L2. Following, for members** (the meeting page, IN_PROGRESS):
- The current item's card has a "Now" badge.
- **Follow the meeting** is on by default: when the item moves, the page scrolls to the new item and a polite live region says "Now: item 6, …". Focus never moves.
- **Following pauses** when the member scrolls or opens a paper. A sticky chip then says "Now: item 6 · Go to it", and "Go to it" resumes following.
- The member's own recusal note on the item ("You declared an interest: please leave the room") shows when that item becomes current. ADR-0062's wording is used.

**L3. The secretary's notes beside the current item:**
- The existing notes editor (E06) opens on the current item in a side panel. Its autosave is unchanged.
- When another officer saves, "Updated by S. Ali just now" and the text refresh if this editor has no unsaved change. Otherwise: "S. Ali saved newer notes: Show theirs or Keep mine". Keep mine saves on top with the new `seq`.

**L4. Votes, attendance and quorum:**
- B2 and B3 update as soon as the message arrives:
  - the member's vote card appears when the vote opens;
  - "4 of 6 have voted" counts up;
  - the result shows at close.
- The quorum banner and the register update as soon as the message arrives.

**L5. The live status:**
- A small line in the meeting header: "Live" (a dot and the word), or "Updates every 15 seconds" when polling.
- No status anywhere else: the bell just updates.
- No modal and no toast for connection changes.

All of this is at 44 px targets and 17 px text, in English and Arabic (RTL). The axe checks cover the live region and the chip.

**As built (T6, 2026-12-21; board B8):**
- **Where:** `web/src/features/meetings/live/`. `LiveMeetingProvider` wraps the agenda column of a meeting IN_PROGRESS (not a circulation, not a reader, the latest revision, not a preview); the header shows `LiveStatus`.
- **The presenter on the page** is `canManage`, or the register's `canPresent` (added in T7, additive): the server's rule for the viewer, so a vice-chair presiding while the chair is absent gets the strip too, with its own line ("The chair is not recorded as present, so you preside as vice-chair…"). Until T7 the page used relation OFFICER with the viewer's register line PRESENT, which missed the vice-chair (relation MEMBER). `PresenterIT` "the register's canPresent follows the rule…" and `live-meeting.test.tsx` cover it.
- **L1:** the strip is sticky under the header; Previous and Next stay focusable when disabled; every item but the current one has "Make this the current item" (named "Make item 4 the current item"). On 409 the page refetches the register first, then shows "The chair moved to item 6." (`role="alert"`, the mover by role: chair, vice-chair, "Nasrin Akter, the secretary") and "Your move was not made". The presenter's own move reads "Moved by you, 10:42". The attendance tab's "Change the item" sends `If-Match` too.
- **L2:** following is on unless a paper is open; a wheel, a touch move or a scroll key outside a field pauses it, as does opening a paper. A move scrolls the item to the top (smooth unless reduced motion; `scroll-mt-16` clears the header) and announces it politely; focus never moves. The chip sits at the bottom of the column (above the phone's tab bar); "Go to it" resumes, scrolls and focuses the item. The current item's card has `aria-current="step"`, a tint and the "Now" badge; the recused member's note shows on it.
- **L3:** the notes editor stays in the Decisions tab's item panel (it opens on the item in progress; the side panel was not drawn). `meeting.notes` → `getItemNotes`. Newer notes with nothing unsaved are taken ("Updated by S. Ali just now"); with unsaved text, autosave stops and "S. Ali saved newer notes." offers Show theirs / Keep mine (saves with the new `seq`).
- **L5:** "Live" only once the stream holds the meeting's topic; nothing while connecting; otherwise "Updates every 15 seconds", even while an open vote polls every 5 s.
- **Measured (local):** a move reaches a follower's page in 0.5–0.7 s; a vote card shows 0.92–0.98 s after the open is answered (two reads after the hint).

## 10. Not in E07
- **The book following the current item.** It waits for the book lane (L4).
- Pushing content or counts.
- Push to mobile (Phase 6a).
- Presence ("who is online").
- Chat.
- A shared pointer or page sync inside a paper.
- Video.
- Any user as presenter.
- Live editing of the minutes (ONLYOFFICE has its own co-editing).
- A replay log.
- Cross-tab stream sharing (BroadcastChannel), until the HTTP/1.1 limit shows up in practice.
