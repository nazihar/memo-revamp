# E07 plan — notes (2026-12-21)

## What I decided (under the delegated gate; the lead may overturn any)
- **Transport: server-sent events** (ADR-0079), one stream per tab, `GET /api/v1/live`.
  - It is plain HTTPS GET: no `Upgrade`, no new CSP source (`connect-src 'self'` covers it), no CORS, and no new library on the server or in the browser.
  - The known failure is a proxy that buffers the stream. It is detected (no `hello` within 10 s, or no heartbeat for 50 s), and the client falls back to today's polling.
- **Messages carry ids and sequences only.** The kinds and fields are fixed (design §1.2):
  - never a user, vote or seat id;
  - no item id other than the current item's, which the recused already know (ADR-0062).
  - Clients refetch through the existing endpoints, so recusal and RLS do not move.
- **No replay log.** Any gap becomes `resync`, and the client refetches its active live queries. Streams live about 5 minutes and reconnect, which re-checks the session and the meeting's audience.
- **Fan-out:**
  - One listener connection per node now listens on both channels: caches (ADR-0020) and `memo_live`.
  - Live hints are **sent after commit by one batching publisher per node** (every 50 ms), never from inside business transactions, because `NOTIFY` takes a commit lock across the cluster (research §3).
  - The domain events are mapped by synchronous listeners with `afterCommit`, not by `@TransactionalEventListener`, so the Modulith registry writes nothing per hint.
- **Back-pressure and storms:**
  - a queue of 64 per stream, with folding, where overflow becomes `resync`;
  - a 10 s write timeout;
  - caps of 2,000 streams per node, 10 per user per node and 30 opens a minute per user;
  - `bye` with a random retry of 1–20 s on shutdown.
  - T5 measures and tunes these defaults.
- **The presenter:**
  - secretaries and `forums.manage` (as today), plus the presiding chair (the chair, or the vice-chair when the chair is not PRESENT), recorded PRESENT;
  - `If-Match: seq`, with 409 `PROGRESS_MOVED` for a stale move;
  - no migration (`seq` is the count of progress rows).
- **Notes per item** already exist (E06). E07 only tells other officers when the notes change (the officers topic), and T6 places the editor beside the current item.
- **No new table, migration or dependency.**
- **Install switch** `memo.live.enabled` (default on), not a tenant setting: whether a proxy lets the stream through is a fact of the network, not of the organisation.
- **E05 T8/T9's 5 s vote poll** uses T4's `useLiveInterval` if T4 lands first.

## For the lead to know
- **The ADR index check** (`ci/check-adr-index.mjs`, CI only) fails on this branch until the lanes merge. It wants contiguous numbers: it already failed at 0076 (0075 is the book lane's), and 0079 also needs 0077 (signatures) and **0078**, which I have not seen reserved. If 0078 stays unused, E07's ADR has to be renumbered at merge.
- **Reading research §3:** the `NOTIFY` commit lock is still present in PostgreSQL 19. Only a patch under discussion would remove it. ADR-0020's cache invalidation keeps `NOTIFY` inside the transaction, which is fine because it is rare.

## Open questions for the lead (each with my recommendation)
- **L1 — The transport.**
  - (a) Server-sent events, with polling as the fallback.
  - (b) WebSocket with STOMP, and SockJS for the fallback.
  - (c) Shorter polling only.
  - **Recommend (a).** (b) needs `Upgrade` through bank proxies (Spring's own docs warn about it), a `wss:` CSP source that the static policy cannot name per host, Origin checks and two libraries, and it still needs an HTTP fallback. (c) is 15 s late or a query storm.
- **L2 — When live hints are sent.**
  - (a) After commit, batched by one publisher per node (a hint can be lost if a node dies within 50 ms; the safety refetch covers it).
  - (b) Inside the business transaction, exact as ADR-0020's caches are, but every notification and ballot commit would take the `NOTIFY` lock.
  - **Recommend (a).**
- **L3 — Who presents** (moves the current item).
  - (a) Secretaries and the presiding chair (the chair, or the vice-chair when the chair is not present).
  - (b) Any member who presses Present, as Diligent and Sherpany allow.
  - (c) Secretaries only, as today.
  - **Recommend (a).** The overview says "the chair or secretary". Who moves the meeting on is a fact of the minutes ("joined during item 4", ADR-0064), so it should stay with the officers.
- **L4 — The book following the current item.** It depends on the book lane (E01–E03), which is not on this branch.
  - (a) Built in E07 after the lanes merge, which would hold E07's close.
  - (b) E07 publishes `meeting.progress` and the web hook `useCurrentItem(meetingId)`, and **E08 (director mode)** makes the book follow, since E08 depends on E03 and E05 anyway.
  - (c) E10.
  - **Recommend (b).**
- **L5 — Boards for T6** (live mode on the meeting page).
  - (a) Ask the board drawer in `E:/memo-p5-boards` to add the live pieces to the meeting boards beside B2/B3 now, so the owner reviews them in the same sitting: the "Now" badge, the presenter strip, the follow chip, notes beside the item and the live status line.
  - (b) Draw them in T6 after B2/B3 are approved, reviewed by the lead only (E07 is not on the owner's list).
  - **Recommend (a)** if the E05 review has not happened yet, otherwise (b). The owner sees the meeting page once, and T6 then builds only what the boards show.
- **L6 — A recused member learns *when* the meeting's votes and declarations changed** (threat I3: `{meetingId}` only, no item).
  - (a) Accept it.
  - (b) Filter vote and declaration hints per recipient by recusal on every node, which needs recusal state per stream, kept current through `DeclarationChanged`.
  - **Recommend (a).** They left the room for that item and learn the decision anyway (ADR-0062), and the reads stay closed. (b) adds a second place where recusal is decided, which is what the "keep recusal where it is" rule avoids.

## Lead's decisions (2026-12-21, under the delegated gate)
- **L1:** server-sent events, as recommended.
- **L2:** after commit, batched, as recommended.
- **L3:** secretaries plus the presiding chair (or the vice-chair when the chair is absent), as recommended.
- **L4:** E07 publishes the current item and provides the web hook; E08 makes the book follow it.
- **L5:** the board drawer adds the live pieces next to B2/B3 now, so the owner reviews them together with the E05 boards.
- **L6:** accepted. A recused member may learn *when* the meeting's votes and declarations changed, never which item.
- **ADR numbers:** 0078 is reserved for the book lane (E02 watermarks, accepted there), so ADR-0079 keeps its number. The index check passes once every lane has merged.
- **Order:** T1–T5 now; T6 after the owner has reviewed the boards and E05 T8/T9 are built.
