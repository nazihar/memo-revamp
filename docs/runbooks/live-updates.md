# Live updates

**When:** a meeting's page does not move with the chair ("my screen still shows item 4"), the header says "Updates every 15 seconds" instead of "Live", the vote card or the bell comes late, a proxy or firewall is being put in front of memo, PgBouncer is added, or the backend's live metrics look wrong. Background: ADR-0079 (server-sent events), ADR-0020 (the listener connection), Phase 5 E07 `design.md` (§1.2 messages, §7 budgets, §8 shutdown; "As built" notes for T1–T6). The meeting screens are in [meetings-and-agendas.md](meetings-and-agendas.md); votes in [voting.md](voting.md).

## How it works, in one paragraph

Each signed-in browser tab holds one stream, `GET /api/v1/live` (`text/event-stream`), on one backend node. The stream carries only hints ("the attendance of meeting X changed", "item n is now in progress"), never content; the page then reads the change through the usual endpoints, so permissions and recusal are applied as for any read. Nodes tell each other through PostgreSQL `LISTEN/NOTIFY` on the channel `memo_live` (one listener connection per node, shared with the cache channel). A stream lives about 5 minutes and is opened again, which re-checks the session and the meeting's audience. **When the stream cannot be held, every screen polls as it did before live updates** (the register and the quorum every 15 s, an open vote every 5 s, the bell every 60 s). Nothing breaks; it is only slower.

## What a user sees

| State | Header of a meeting in progress | Everything else |
| --- | --- | --- |
| Live | "Live" with a green dot | The bell, the Inbox counts, the register, the quorum, the vote card and the item in progress change within about a second |
| Polling (fallback) | "Updates every 15 seconds" | The same screens change at their polling interval; no message, no toast |
| Connecting (first seconds) | nothing | — |

The page falls back to polling when no `hello` arrives within 10 s, when nothing (not even the 20 s heartbeat) arrives for 50 s, or after three failed opens in two minutes; it tries live again after 10 minutes. A 404 from `/api/v1/live` (live switched off) means polling until the page is reloaded. A user who says "it says Updates every 15 seconds" is on the fallback: look at the proxy first (below).

## Proxies in front of memo

The stream is a long, plain HTTPS GET. Whatever sits in front of the backend must **pass it unbuffered, uncompressed and open for at least 75 s of quiet** (the heartbeat is every 20 s). The backend sends `Cache-Control: no-store`, `X-Accel-Buffering: no` and a 2 KB padding comment first, which gets most buffering proxies to flush.

| In front | What to set |
| --- | --- |
| The web image's nginx (Compose, Helm) | Done in `web/nginx/default.conf.template`, `location = /api/v1/live`: `proxy_buffering off`, `proxy_cache off`, `gzip off`, `proxy_http_version 1.1`, `Connection ""`, `proxy_read_timeout 75s`; and in the image, `worker_connections 16384` (each stream holds two connections in the proxy; the base image's 1,024 ran out at 3,900 streams, E10 T2). Nothing to change. |
| Your own nginx or a Caddy/edge proxy | The same as above for `/api/v1/live`. Caddy streams `text/event-stream` by itself; keep any `read_timeout` ≥ 75 s. **Connections:** every open tab holds two connections in an nginx proxy (the browser's and the backend's): raise `worker_connections` from nginx's default 1,024 to at least 2 × the streams you expect, per worker (nginx does not share them evenly), and `worker_rlimit_nofile` with it. |
| ingress-nginx (Helm `ingress.enabled`) | `nginx.ingress.kubernetes.io/proxy-buffering: "off"` and `proxy-read-timeout: "75"` (in `values.yaml`). Other controllers need their equivalents. |
| F5 BIG-IP | An HTTP profile with response chunking "Preserve" (or "Unchunk" off), no compression and no response buffering for `/api/v1/live` (or `text/event-stream`), and an idle timeout of at least 120 s on the virtual server's TCP profile. |
| A TLS-inspecting proxy (Zscaler, Blue Coat, Palo Alto, …) | **Do not inspect `text/event-stream`**: exempt memo's host, or at least `/api/v1/live`, from content inspection and buffering. Inspection holds the stream until it ends, so the page sees no `hello` and polls. |
| Load balancer between nodes | Any algorithm; no stickiness needed (a stream reopens on any node). Idle timeout ≥ 120 s. |

**Checking a proxy:** from a machine behind it, `curl -N -H 'Accept: text/event-stream' -b 'MEMO_SESSION=<a session>' https://<host>/api/v1/live`. Within a second you should see `retry:`, then `event: hello`, then a `heartbeat` every 20 s. Nothing for 10 s means the proxy buffers. A browser's developer tools (Network, `live`, EventStream) show the same.

## Switching live off

When a proxy cannot be fixed, switch live off: the clients poll as before, and nothing else changes.

- Compose: `MEMO_LIVE_ENABLED=false` in `.env`, then `deploy.sh` (restarts the backend).
- Helm: `live.enabled: false`.
- Spring property: `memo.live.enabled=false`.

`/api/v1/live` then answers 404; open pages poll until they are reloaded. It is an install switch, not a tenant setting: whether a proxy lets the stream through is a fact of the network.

## Settings (`memo.live.*`)

| Setting | Default | Notes |
| --- | --- | --- |
| `enabled` (`MEMO_LIVE_ENABLED`) | true | See above |
| `max-streams` (Helm `live.maxStreams`) | 2,000 per node | The next open gets 503 with `Retry-After`; the browser polls meanwhile. Size nodes so that the busiest hour's tabs fit with one node down (see "Capacity"). |
| `max-streams-per-user` | 10 per node | The 11th tab replaces the user's oldest (`bye REPLACED`), which then polls |
| `heartbeat` | 20 s | Keep proxies' idle timeouts above 2.5 × this |
| `lifetime` / `lifetime-jitter` | 5 min / 30 s | Each reopen re-checks the session and the meeting's audience |
| `write-timeout` | 10 s | A stream whose write blocks this long is dropped (client gone) |
| `flush-interval` | 50 ms | How often a node sends its queued hints with one `NOTIFY` |

Opens are also limited to 30 a minute per user (429 with `Retry-After`).

## PgBouncer and the listener connection

`LISTEN` needs a session that stays on one server connection. **PgBouncer in transaction pooling mode drops it.** If the application's `MEMO_DB_URL` points at PgBouncer, set `memo.db.listen-url` (environment `MEMO_DB_LISTEN_URL`, added to the backend's environment) to a direct PostgreSQL URL; the listener (one connection per node, for caches and live hints) uses it, everything else keeps the pool. `NOTIFY` itself works through PgBouncer. Symptoms of a listener on PgBouncer: other nodes' changes never arrive (only the node that made the change updates its streams), cache invalidation is late, and `memo.live.resyncs{cause=listener}` keeps rising.

## Metrics and alerts

Exported with the other application metrics (OTLP, `MEMO_OTEL_EXPORT`); the management port's HTTP metrics endpoint stays closed.

| Metric | Meaning | Alert when |
| --- | --- | --- |
| `memo.live.streams` (gauge, per node) | Open streams | above 90 % of `max-streams` for 10 min (add a node or raise the cap with memory) |
| `memo.live.streams.refused` | Opens refused at the cap (503) | rising for 10 min |
| `memo.live.streams.closed{cause}` | Closes by reason: `lifetime`, `replaced`, `shutdown`, `session_ended`, `client_gone`, `blocked` (a write held 10 s) | `blocked` a large share: a proxy is holding streams |
| `memo.live.messages{outcome}` | Hints offered to streams: `queued`, `folded`, `overflowed` (became `resync`), `closed` | `overflowed` rising: slow clients or a proxy buffering |
| `memo.live.resyncs{cause}` | `listener`: the listener reconnected and every stream was told to refetch | more than a few an hour: the listener connection is unstable (PgBouncer? network?) |
| `memo.live.published{outcome}` | Hints sent with `NOTIFY`: `sent`, `folded`, `dropped` (queue over 10,000), `failed` | any `dropped` or `failed` |
| `memo.live.flush` (timer) | One `NOTIFY` transaction; its count per second is the node's `NOTIFY` rate | p99 above 100 ms; rate above 20 a second sustained |
| `memo.live.notify.queue.usage` | PostgreSQL's `pg_notification_queue_usage()` (0–1) | above 0.1 (a listener somewhere is not reading) |
| `memo.live.rejected{reason}` | Notifications on `memo_live` that failed the checks (spoofed or malformed); a warning is logged without the payload | any |

Logs: each open and close is logged with tenant, user id, stream id, node and the close reason, never a payload.

## Restarts and deploys

On shutdown a node stops accepting streams (503 with `Retry-After`), sends every stream `bye SHUTDOWN` with a random retry of 1–20 s, flushes its last hints and stops its listener. The browsers reconnect, through the load balancer, to whichever node answers, and read their screens again once (1–4 reads per page). A rolling deploy therefore moves streams to the remaining nodes for a while: **one node must be able to hold the streams of the node being restarted** (or they poll until it is back), which is what `max-streams` and the node's memory decide. The weekly load stage restarts a node under load and records how long the streams take to be live again (`log/T05.md` of E07).

## Capacity

- **Memory:** about 115 MB of heap per 1,000 streams (measured +193 to +231 MB at ~1,980 streams a node), on top of the backend's own.
- **CPU:** an idle stream costs almost nothing (3–5 % of a core for ~2,000); the cost is the screens' refetches after a hint (a meeting of 65 reading the register and the quorum after every move kept two nodes at about 85 % of a core each on a shared workstation).
- **Database:** no extra pooled connections; one listener connection per node. A node at its cap refuses before it reads anything.
- **Rolling restarts:** the surviving nodes take the restarted node's streams only up to their own cap. **A rolling restart keeps everyone live only while each node holds at most half its cap** (with two nodes and the default 2,000: up to 1,000 streams a node, 2,000 in all). Above that, raise `max-streams` (Helm `live.maxStreams`) together with the node's memory limit, about **115 MB of heap per 1,000 streams** more; otherwise, during a restart, the users of the node being restarted get 503 and poll (every 15 seconds on a meeting page) until it is back.
- **The default stays 2,000 streams a node** (lead's decision, 2026-12-21, E07 T7). A single organisation is expected far below it: a tab holds one stream, so 2,000 a node is 2,000 open tabs on one node at once.

The weekly load stage measures it (`.github/workflows/load.yml`, job `live-load`, `LiveSimulation`): two nodes behind the web proxy, a steady run of 3,900 streams with a meeting of 65 followed while the secretary moves once a second, and a run of 1,900 streams with one node restarted. Its summaries (`live-steady.json`, `live-restart.json` in the job's artifact) give the commit-to-browser time per node, each node's heap and `NOTIFY` rate, and the reconnect times. The figures so far are in Phase 5 E07 `log/T05.md` and design §7 "As built (T5)".
