# E07 Live meeting mode — research

> Step 1 of `AGENTS.md §5`. Answers overview §6 R7 and adds R8 for live meetings. It also re-verifies what E07 touches. Every source was accessed 2026-12-20 unless marked otherwise.

## 1. Versions and licences
**E07 adds no new dependency** if the recommendation in §2 holds. Server-sent events use Spring MVC's `SseEmitter`, which is already on the classpath, and the browser's own `EventSource`.

| Component | In the repo | Latest stable | Licence | Use in E07 | Source |
|---|---|---|---|---|---|
| Spring Boot (BOM) | 4.1.1 | 4.2.1, 4.1.4 (both 2026-12-18) | Apache-2.0 | `spring-boot-starter-webmvc` already gives us `SseEmitter`. Version bumps are Renovate's job, not E07's | <https://github.com/spring-projects/spring-boot/releases> |
| Spring Framework `SseEmitter` | 7.1.x, through the BOM | 7.1.1 | Apache-2.0 | The stream. Its notes for us: the servlet API says nothing when a client disconnects, so "send data periodically" (a comment as a heartbeat); timeouts can be set per emitter | <https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-ann-async.html> |
| `spring-websocket` with STOMP | not used | 7.1.1 | Apache-2.0 | Option B only | <https://docs.spring.io/spring-framework/reference/web/websocket/fallback.html> |
| `@stomp/stompjs` | not used | 7.5.0 | Apache-2.0 | Option B only. It would be a new web dependency | <https://registry.npmjs.org/@stomp/stompjs/latest>, <https://github.com/stomp-js/stompjs/releases> |
| PostgreSQL `LISTEN/NOTIFY` | 18.6 (compose) | 19.0 (released 2026-11-19) | PostgreSQL | Fan-out across nodes. See the limits in §3 | <https://www.postgresql.org/docs/current/sql-notify.html>, <https://www.postgresql.org/docs/19/release-19.html> |
| PostgreSQL JDBC (`PGConnection.getNotifications(timeout)`) | managed by the Boot BOM | 42.7.x | BSD-2 | The listener we already have (ADR-0020) | <https://jdbc.postgresql.org/> |
| nginx (web image) | 1.31.6 | — | BSD-2 | `/api/` proxy. `proxy_buffering` is on by default, and the backend can turn it off per response with `X-Accel-Buffering: no`. `proxy_read_timeout` defaults to 60 s *between two reads* | <https://nginx.org/en/docs/http/ngx_http_proxy_module.html> |
| Caddy (TLS edge) | 2.11.7 | — | Apache-2.0 | It flushes `text/event-stream` responses at once, whatever `flush_interval` says. Its `encode` default matches `text/*`, so the stream is excluded from compression, as files already are | <https://caddyserver.com/docs/caddyfile/directives/reverse_proxy>, <https://caddyserver.com/docs/caddyfile/directives/encode> |
| `EventSource` (browser) | — | Baseline "widely available" since January 2020 | — | The web client. Over HTTP/1.1 a browser allows only 6 connections per domain across all its tabs. Over HTTP/2 the limit is negotiated, usually 100 streams | <https://developer.mozilla.org/en-US/docs/Web/API/EventSource> |
| Gatling | 3.16.0 | — | Apache-2.0 | The load stage. Gatling has SSE support (`sse("…").get(url)`) | <https://docs.gatling.io/reference/script/protocols/sse/> |

## 2. R7 — the real-time transport behind bank proxies

### What we have to fit
- **One origin.** The CSP is a static file used by every tenant host (`web/security-headers.json`), with `connect-src 'self'`.
- **The proxy chain:** the browser, then the bank's proxy (often TLS-inspecting), then Caddy or an ingress, then nginx in the web image, then the backend.
- **The backend:** Spring MVC on Tomcat with virtual threads, and sessions in PostgreSQL. We have no message broker and add none (AGENTS §2).

### Option A — server-sent events, one stream per tab, ids only (recommended)
- **Pros:**
  - **It is plain HTTPS GET.** It is a normal request and response with `Content-Type: text/event-stream`, so it needs no `Upgrade` header, no new CSP source and no CORS. The session cookie and the `SameSite` policy work as they do for every API call.
  - **Nothing new to install.** `SseEmitter` on the server and `EventSource` in the browser; no new library on either side.
  - **It suits what we send.** Our messages only go one way, server to browser. Writes stay on the normal REST endpoints, with idempotency keys, `If-Match` and step-up.
  - **Reconnecting is built in.** `EventSource` reconnects by itself and follows the server's `retry:` field, which lets the server spread out reconnects.
- **Cons:**
  - **Buffering proxies.** A proxy that buffers responses holds the events until the response ends. The WHATWG spec warns that legacy proxies "drop HTTP connections after a short timeout" and recommends a comment line "every 15 seconds or so" (<https://html.spec.whatwg.org/multipage/server-sent-events.html>). Broadcom's article on Symantec Edge SWG reports that with SSL interception on, SSE requests time out after about 30 s because the proxy buffers them for scanning (<https://knowledge.broadcom.com/external/article/433716/http-responses-fail-or-time-out-when-ssl.html>, seen as a search excerpt only).
    - Mitigations: a heartbeat every 20 s, a 2 KiB padding comment first, and `X-Accel-Buffering: no` for nginx-style proxies.
    - Detection: the client expects a `hello` event within 10 s and a heartbeat at least every 50 s. When either is missing it falls back to polling (design §4).
  - **The 6-connection limit over HTTP/1.1.** It matters if a bank proxy downgrades the connection to HTTP/1.1. Mitigations: one stream per tab carrying every topic, and the stream is closed in tabs hidden for 2 minutes.
  - **The servlet API gives no signal when a client disconnects.** The heartbeat write fails instead, and that is how dead streams are found and removed.

### Option B — WebSocket with STOMP (`spring-websocket` and `@stomp/stompjs`)
- **Pros:**
  - Two-way, so subscriptions are STOMP frames on the open socket.
  - Spring has a mature broker relay.
- **Cons:**
  - **It needs `Upgrade`.** Spring's own docs say "restrictive proxies … may preclude WebSocket interactions, either because they are not configured to pass on the `Upgrade` header or because they close long-lived connections that appear to be idle", and recommends emulation through SockJS, which falls back to HTTP streaming or long polling (<https://docs.spring.io/spring-framework/reference/web/websocket/fallback.html>). We would build the HTTP-streaming path anyway, plus a second protocol.
  - **Zscaler ZIA classifies WebSocket and WebSocket-over-TLS as their own categories in URL policy.** Inspecting two-way WebSocket traffic must be enabled through Zscaler Support (<https://help.zscaler.com/zia/understanding-ssltls-inspection>, search excerpt). One more place where a bank's policy can block us.
  - **The CSP.** CSP3 says `'self'` matches `wss:` on the page's origin, but this is a Working Draft (8 December 2026) and older engines differ (<https://www.w3.org/TR/CSP3/>). An explicit `wss://<host>` cannot go into our one static header file for every tenant host. Only a scheme-wide `wss:` would fit, and that weakens the policy.
  - **Cross-site WebSocket hijacking** needs an `Origin` check of our own, and a new attack surface (ASVS V4 WebSocket requirements).
  - Two new libraries (A7 allows at most one for R7).
- ONLYOFFICE already uses WebSocket under `/office/`, but its socket.io client falls back to long polling by itself. That is no evidence that WebSocket gets through a bank's proxy.

### Option C — no push; shorter polling only
- **Pros:** nothing new to run or secure.
- **Cons:**
  - It does not meet the epic: the current item would move up to 15 s late, or we would poll every 1–2 s, which means 15 members × 4 queries every second for a meeting.
  - Bells would still wait up to 60 s.

**Recommendation: A (ADR-0079), with C as the automatic fallback.** It is the only option with no new CSP source, no new library and no `Upgrade`, and its known failure (buffering) can be detected, so the client falls back to polling.

## 3. `LISTEN/NOTIFY` for fan-out: limits that shape the design
- **Payload:** less than 8,000 bytes. Ours is under 200: tenant, topic, kind, an id and a number.
- **Queue:** 8 GB. When it is full, transactions that call `NOTIFY` fail at commit. A listener that sits inside a long transaction stops the clean-up. `pg_notification_queue_usage()` shows how full the queue is.
- **Delivery and duplicates:**
  - Notifications are delivered only at commit, in commit order.
  - Identical payloads within one transaction are folded into one (source: <https://www.postgresql.org/docs/current/sql-notify.html>, the 19 docs).
- **The global lock at commit.** A transaction that issued `NOTIFY` takes a lock at commit that serialises every other committing transaction that also notified.
  - Recall.ai traced outages in March 2025 to it (<https://recall.ai/blog/postgres-listen-notify-does-not-scale>).
  - PostgreSQL 19's only `NOTIFY` change wakes only the backends that listen (release notes above).
  - A patch to remove the lock is still under discussion on pgsql-hackers, as of December 2026 (<https://www.postgresql.org/message-id/54e97953-34e2-4400-8ae1-8128671df3a0%40app.fastmail.com>).
  - **What follows for us:**
    - **ADR-0020's cache invalidation notifies inside the business transaction.** It is rare and stays as it is.
    - **Live messages are much more frequent:** every notification, attendance event and ballot. They must not put the lock on business commits. So they are sent **after commit, batched per node, by one publisher thread**: at most one small `NOTIFY` transaction per node every 50 ms (ADR-0079).
- **Connections:** `LISTEN` needs a session connection outside the pool, and a direct one behind PgBouncer (`memo.db.listen-url`, ADR-0020). E07 reuses the existing listener connection for a second channel, so every node keeps one listening connection.

## 4. R8 — what board portals do in live meetings
- **Diligent Boards:** any user can Present and the others Follow, page by page. Following stops when a follower annotates or browses, and a Follow button resumes it. Followers see the presenter's name (October 2025). Sources: <https://help.diligentoneplatform.com/helpdocs/boards/en-us/Content/boards-web-director/book-navigation/follow-the-presenter-bwd.htm>, <https://www.diligent.com/resources/blog/diligent-ai-innovations-automated-meeting-minutes>.
- **Sherpany:** the presenter mode follows the **agenda item**, not the page. Others see "the same exact agenda item" and can Pause and come back (<https://support.sherpany.com/en/support/solutions/articles/3000119501-presenter-mode>).
- **Nasdaq Boardvantage:** "Presenter Mode … keeping everyone on the same page" (a 2018 fact sheet, seen as a search excerpt: <https://nrchealth.com/nasdaq-boardvantage-factsheet>).
- **OnBoard:** Presenter Mode hides your own notes and annotations. Minutes Builder takes notes, attendance and motions "as the meeting progresses" (<https://www.onboardmeetings.com/board-portal/features/>).
- **Convene:** page synchronisation driven by the chair or the company secretary (<https://www.azeusconvene.com/en-gb/articles/page-syncing-and-annotations-for-board-meetings>, a search excerpt; the page refused automated access).
- **BoardPro:** the secretary takes minutes per agenda item, with notes, decisions and actions (<https://help.boardpro.io/en/articles/11362712-take-minutes>).
- **Admincontrol and iBabs:** no public evidence of a follow mode. Their voting is per document or live, with results in real time (<https://admincontrol.com/en/help/board-management-solution/voting>).

**What we adopt:**
- Follow by agenda item, as Sherpany does; the book follows the item once the book lane has landed (`log/plan.md` L4).
- Following pauses when the member browses, with a visible way back, as Diligent does.
- The presenter is named.
- Only the secretary and the presiding chair present, not any user. Who moves the meeting on is a minute-worthy fact, and the item in progress already drives the minutes' "joined during item 4" (ADR-0064).

**What we do better:** we push no content. Anyone who loses access mid-meeting gets nothing more than "something changed", and the papers stay behind the one paper rule.
