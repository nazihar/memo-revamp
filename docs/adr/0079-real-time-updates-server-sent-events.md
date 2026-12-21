---
status: proposed
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead decides the open questions in `phase-5-board-governance/epic-07-live-meeting-mode/log/plan.md`
---

# 0079 — Real-time updates: one server-sent event stream per tab carrying ids only, fanned out through `LISTEN/NOTIFY` after commit, with polling as the fallback (amends ADR-0020, ADR-0030, ADR-0064)

## Context and problem statement
Nothing in the app is real time yet:
- notifications are polled every 60 s (ADR-0030 and the redesign's bell);
- attendance and quorum every 15 s (ADR-0064);
- an open vote every 5 s (ADR-0076).

Phase 5 E07 needs the current item, attendance, quorum, votes and the secretary's notes to update live, across several app nodes, for users behind bank proxies that often inspect TLS. AGENTS §2 fixes the fan-out: PostgreSQL `LISTEN/NOTIFY`, stateless nodes, no Redis. The strict CSP (`connect-src 'self'`, ADR-0071) is one static file for every tenant host. Research: `epic-07-live-meeting-mode/research.md §2–§3`.

## Decision drivers
- Bank proxies: no `Upgrade`, and survive buffering and idle timeouts, or detect them and fall back.
- No new CSP source, no new library (overview A7), no broker.
- Recusal and RLS stay where they are: a message must never carry anything the normal authorised read would not show.
- Bounded load: connections per node, the reconnect storm after a deploy, slow clients, and the commit lock that `NOTIFY` takes.

## Considered options
1. **Server-sent events with ids-only messages, and polling as the fallback** (chosen).
2. WebSocket with STOMP, and SockJS as its fallback.
3. Shorter polling only.

## Decision outcome
Chosen option 1.

### The stream
- **One stream per browser tab:** `GET /api/v1/live` (`text/event-stream`), signed in, same origin. It carries:
  - the user's own topic, always;
  - at most one meeting: `?meeting=<id>`, and the meeting's officers topic when the viewer manages it. The topics are checked when the stream opens. Changing the meeting means reopening the stream.
- **At the start:** a 2 KiB padding comment, then `hello`. After that, a heartbeat every 20 s, `retry:` set randomly between 2 and 20 s, and the headers `Cache-Control: no-store` and `X-Accel-Buffering: no`. The heartbeat is an event (`event: heartbeat`), not a comment: `EventSource` never shows comments to the page, and the client must see heartbeats to fall back to polling (E07 T1).
- **A stream lives about 5 minutes** (± 30 s). It then ends with `bye` and the client reconnects. That re-checks the session, the absolute timeout and the meeting's audience.
- **The stream touches the session only when it opens,** so it keeps a session alive no longer than today's 60 s poll of a visible tab. Hidden tabs close their stream after 2 minutes.
- **The stream holds no database connection and no transaction.** It authenticates, checks the topics in one short read and then holds none.

### Messages: ids and versions, never content
- **An event name and a small JSON body:**
  - `user.notifications`;
  - `meeting.progress {meetingId, itemId, seq}`;
  - `meeting.state {meetingId, version}`;
  - `meeting.attendance`, `meeting.votes`, `meeting.decisions` and `meeting.declarations`, each `{meetingId}`;
  - `meeting.agenda {meetingId, revision}`;
  - `meeting.notes {meetingId, itemId, seq}`, on the officers topic only;
  - and `resync`, `bye`.
- **What never goes into a message:** a user id, a vote id or an item id other than the current item's. The recused keep an item's number and title (ADR-0062), so the current item's id is no news to them.
- **On a message the client refetches through the normal endpoints,** which apply the access rules, recusal and RLS as always.
- **No replay.** After any gap (a reconnect, a lost listener, an overflowing queue) the client gets `resync` or reconnects. Either way it refetches every live query it shows.

### Fan-out across nodes
- **Publishing:** `Live.publish(tenant, topic, kind, id?, n?)` registers the message after commit and queues it on the node.
  - One publisher thread flushes every 50 ms: identical messages are folded, and the rest go out in one short transaction, `select pg_notify('memo_live', p) from unnest(?)`.
  - **Business transactions never issue `NOTIFY` for live updates,** so they never take its commit lock.
  - Domain events are mapped by a synchronous `@EventListener` that registers an `afterCommit` action. It is not a `@TransactionalEventListener`, because the Modulith registry would then store a row for every hint.
- **Listening:** the node's one existing listener connection (ADR-0020) also `LISTEN`s on `memo_live`.
  - It decodes each message and checks the tenant. It hands the message to the local streams subscribed to `(tenant, topic)` and never writes to a socket itself.
  - **On a reconnect** it flushes the caches (as before) and sends `resync` to every local stream.
- **Payload:** at most 256 bytes, versioned (`v1|tenant|topic|kind|id|n`). Unknown or malformed payloads are dropped and counted.

### Load and back-pressure
- **Each stream has a bounded queue of 64 messages.** A new message replaces an unsent one with the same key; on overflow the queue is cleared and one `resync` is sent.
- **A writer on a virtual thread per stream.** A write blocked for 10 s, or a heartbeat that fails, closes the stream.
- **Caps** (settings, measured in T5):
  - streams per node: default 2,000;
  - streams per user per node: default 10, and the oldest gets `bye`;
  - stream opens per user: 30 a minute (ADR-0025).
- **Over a cap the answer is 503 or 429 with `Retry-After`,** and the client polls meanwhile.
- **On shutdown** each stream gets `bye` with a random retry of 1–20 s before the node stops, so reconnects after a deploy are spread over 20 s.
- **Metrics:** open streams, messages sent, folded and dropped, resyncs, flush time, and the gauge `pg_notification_queue_usage()`.

### The fallback
- **The client falls back to polling** in four cases:
  - no `hello` within 10 s;
  - no heartbeat for 50 s;
  - 3 failures within 2 minutes;
  - `memo.live.enabled=false`, an install setting, when `/api/v1/live` answers 404.
- **It polls at the old rates** (60 s, 15 s, 5 s) and tries live again after 10 minutes.
- **While live, the same queries still refetch every 5 minutes as a safety net.**

### Amendments
- **ADR-0020:** a second channel, `memo_live`, on the same listener connection, published after commit by a batching publisher rather than in the transaction (see the ADR's amendment).
- **ADR-0030:** the unread count is pushed as `user.notifications`. Polling stays as the fallback.
- **ADR-0064:** the attendance views update through `meeting.attendance` and `meeting.progress`. The **presiding chair** (the chair, or the vice-chair when the chair is not present), recorded present, may now move the item in progress besides the secretaries. A move takes the last `seq` as `If-Match` (409 `PROGRESS_MOVED`).

### Consequences
- Good:
  - no new library, no new CSP source, no broker;
  - writes keep every existing check;
  - messages cannot leak what the reads do not;
  - the hot business paths take no `NOTIFY` lock.
- Good: buffering proxies are detected, and users get polling at today's rates instead of a broken page.
- Bad: a hint can be lost if a node dies in the 50 ms between commit and flush. Clients recover at the next reconnect (at most about 5 minutes) or at the safety refetch.
- Bad: changing the meeting reopens the stream, and the 6-connection limit applies where a proxy forces HTTP/1.1. One stream per tab and closing hidden tabs' streams keep this small.
- Bad: a recused member learns *when* the meeting's votes changed, not which item or how (threat-model I3, accepted).

### Confirmation
- `LiveStreamIT`: committed vs rolled-back changes, tenant and topic isolation, caps, lifetime.
- `LiveTwoNodesIT`: publish on node A, receive on node B; killing B's listener sends `resync`. This is the overview's "real-time updates across multiple nodes" special test.
- `LiveSessionEndIT`: signing out on A closes the stream on B.
- The recusal leak suite gains the stream as a surface.
- The load stage's `LiveSimulation` runs two nodes, 2,000 streams per node and a restart of one node.

## Pros and cons of the options
- **Option 1, SSE:** + plain HTTPS, `connect-src 'self'`, no library, built-in reconnect, one-way as our messages are; − buffering proxies (detected, then fallback), the HTTP/1.1 connection limit, topics changed by reopening the stream.
- **Option 2, WebSocket with STOMP:** + two-way, subscribe frames on one socket, a mature Spring stack; − `Upgrade` blocked or killed by proxies (Spring's own docs), so SockJS's HTTP fallback is needed anyway; a CSP `wss:` source the static policy cannot name per host; Origin checks for cross-site hijacking; two new libraries.
- **Option 3, polling only:** + nothing new; − 15–60 s late, or a query storm at 1–2 s.

## More information
- WHATWG HTML, server-sent events: <https://html.spec.whatwg.org/multipage/server-sent-events.html> (accessed 2026-12-20).
- PostgreSQL 19 `NOTIFY`: <https://www.postgresql.org/docs/current/sql-notify.html>; the commit lock: <https://recall.ai/blog/postgres-listen-notify-does-not-scale> (accessed 2026-12-20).
- Spring Framework 7.1, WebSocket fallback: <https://docs.spring.io/spring-framework/reference/web/websocket/fallback.html> (accessed 2026-12-20).
- ADR-0020 (listener), ADR-0023 (sessions), ADR-0025 (rate limits), ADR-0030 (notifications), ADR-0062 (recusal), ADR-0064 (attendance), ADR-0071 (CSP), ADR-0076 (votes).
