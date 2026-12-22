# E07 Live meeting mode — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over E07's flows. ASVS 5.0 IDs are chapter-level, as in `docs/security/asvs-checklist.md`. It builds on ADR-0020, 0022, 0023, 0062, 0064, 0071 and 0076 and the E05 threat model. Overview risk R5 (proxies) is D5.

## Data flows
1. **A tab opens the stream**, `GET /api/v1/live`, with or without a meeting. The node checks the session and the topics, then holds the connection.
2. **A change commits** (a notification, attendance, a vote, notes…). The node queues the hint after commit. The publisher sends it with `pg_notify('memo_live')`, and every node's listener hands it to the local streams.
3. **The client refetches** through the existing endpoints.
4. **The secretary or the presiding chair moves the item in progress.**
5. **A session ends** (sign-out, ended elsewhere, timeout), or a node shuts down, and the streams close.

## STRIDE
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | **Another site opens a stream with the user's cookie** (the SSE equivalent of cross-site WebSocket hijacking) | 1 | Same-origin `EventSource` only: no CORS headers on `/api/v1/live`. The session cookie is `SameSite` (ADR-0023). The stream carries no content anyway | V3, V7 |
| S2 | **A stream outlives its session** (sign-out, an administrator ends it, the absolute timeout) | 1, 5 | `SessionEnded` closes matching streams on every node within 2 s. Each stream lives about 5 minutes and re-checks the session when it reconnects. A stream touches the session only when it opens, so it does not stretch the idle timeout beyond today's polling | V7 |
| S3 | **Someone who is not the presenter moves the meeting on** | 4 | Secretaries, `forums.manage`, or the presiding chair recorded PRESENT, checked server-side; 403 `NOT_PRESENTER` for anyone else; audited with the role | V8 |
| T1 | **A forged `memo_live` payload.** Any database role can `NOTIFY` on any channel | 2 | It can only cause refetches. The payload is parsed strictly (versioned, a length cap, a known kind, UUIDs) and dropped otherwise; the tenant is checked against the registry; a counter and a warning log. The app role and the migrator are the only roles with database access | V1, V13 |
| T2 | **Two officers move at once**, and one silently undoes the other | 4 | `If-Match: seq`, then 409 `PROGRESS_MOVED`; the progress log is append-only | V2 |
| R1 | **"Who moved us on?"** | 4 | `meeting.item.progressed` with the actor and role (ADR-0019 chain); "Moved by the chair, 10:42" on screen | V16 |
| I1 | **Content in a message** (a title, a motion, a count, a choice, a name) | 2 | §1.2's fixed list of kinds and fields; no free text in the codec. `LiveMessageCodecTest` refuses anything else. The leak suite's canaries never appear on the stream | V14, V8 |
| I2 | **Another tenant's or another user's hints** | 1, 2 | Topics are keyed by tenant; the user topic is only the caller's own; the meeting topic is checked through `MeetingViewers` at open; the officers topic needs `manages`. Cross-tenant and other-user tests | V8 |
| I3 | **A recused member learns *when* votes or declarations in the meeting changed** | 2 | Accepted residual risk. They get `{meetingId}` only, never the item, the vote or the user. They know the meeting is on that item anyway (they left the room for it, ADR-0062), and they learn the decision later. The reads they would make answer 404 or redacted | V8 |
| I4 | **Hints after losing access mid-meeting** (removed from the committee, an audience change) | 1, 2 | At most about 5 minutes of content-free hints, until the stream reconnects and the topic check refuses. Every refetch is refused at once | V8 |
| I5 | **Hints in logs or in the database** | 2 | Payloads are not logged, only kinds and counts. `NOTIFY` payloads hold ids only, and the session is identified by a hash, never by its id or cookie | V14, V16 |
| D1 | **Connection exhaustion** (many tabs, a script) | 1 | Caps: 2,000 streams per node, 10 per user per node (the oldest gets `bye`), 30 opens a minute per user (ADR-0025); 503 or 429 with `Retry-After`. No database connection is held | V2, V13 |
| D2 | **A reconnect storm after a deploy** | 5 | `bye` with a random 1–20 s retry; `retry:` randomised per stream; caps answer 503, and the client polls meanwhile; only the active queries refetch on resync | V13 |
| D3 | **A slow or stuck client fills the node's memory** | 2 | Queue of 64 with folding; overflow becomes one `resync`; a write blocked for 10 s closes the stream; one virtual thread per stream | V13 |
| D4 | **The `NOTIFY` queue fills, or its commit lock stalls business commits** | 2 | No `NOTIFY` in business transactions for live hints; one batching publisher per node; the listener never holds a transaction; a gauge and an alert on `pg_notification_queue_usage()` above 0.1 | V13, V16 |
| D5 | **A bank proxy blocks or buffers the stream** (overview R5) | 1 | Padding, a heartbeat every 20 s, `X-Accel-Buffering: no`. The client detects a missing `hello` or heartbeat and falls back to polling at today's rates. `memo.live.enabled=false` per install. The runbook gives the proxy settings | V13 |
| E1 | **Refetching on a hint skips a check** | 3 | The hint names no endpoint and grants nothing. The client refetches the same generated queries, with the same authorisation, recusal and RLS. No new read endpoint | V8 |

## Residual risks for the lead
- **I3:** timing of vote and declaration changes is visible to recused members of the meeting.
- **A lost hint** if a node dies between commit and flush (≤ 50 ms). It recovers at the next reconnect or at the 5-minute safety refetch.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the reviews' changes.
- **PR #407:** a stream needs an explicit `text/event-stream` (406 otherwise) and `Sec-Fetch-Site` same-origin or absent (403) (SR5, S1); a session check that throws ends the stream as SESSION_ENDED (SR1); the registry cannot drop a stream off its topic, and a writer always frees its place (CR3, CR4; `LiveHubTest`).
- **Voting part two:** the presenter rule is item-aware (S9): a recused chair does not move the meeting on that item.
- **E10 T3:** a stream that ended without `bye` on CI (C25) and a session revoke racing a step-up's new id (C27, S2) were looked at; what they became is in `epic-10-close-out/log/T03.md`.
- **D5:** the ASVS V13.1 row stays `partial` until the weekly `live-load` job has run on `master` (E10 T2).
- The residual risks above (I3 timing, a lost hint) are unchanged.
