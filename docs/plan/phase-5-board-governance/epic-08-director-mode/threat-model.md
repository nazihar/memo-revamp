# E08 Director mode — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over E08's new flows (design §1–§7). ASVS 5.0 references are at section level, the repo's usual granularity. E08 adds one write (the choice) and recomposes reads that E03–E07 already threat-modelled. Their models stay the reference for the book, annotations, votes, signatures and the live stream.

## Data flows
1. At sign-in, the shell reads `GET /me/director-mode`. The person may change it with `PUT`.
2. The director pages compose existing per-user reads: `/me/meetings`, `/me/votes`, `/me/signatures`, `/me/actions`, `book/mine`.
3. While a meeting is in progress, the viewer follows E07's current item through E03's items map.

## STRIDE

| # | Threat | Mitigation | ASVS |
|---|---|---|---|
| S1 | Someone changes another person's mode | There is no user id in the path: the endpoint writes the session's own row. CSRF token as on every write. RLS forced | V8.2, V3.5 |
| T1 | A tampered client turns the mode into access (for example, it believes director mode hides an item, or shows one) | The mode is never an access input (ADR-0082 §2). `DirectorModeArchTest`: only `forum.internal` reads the table, and no other module calls `DirectorModes`. Every page reads the same endpoints as in the full app | V8.1, V8.2 |
| R1 | A person denies switching modes | `user.director_mode.changed {from, to}` in the hash-chained audit | V16.2 |
| I1 | The composed Home shows something a reader may not see (a recused item's title in "Waiting for you", a vote on a recused item) | Each row comes from an endpoint already in ADR-0062's leak suite: `/me/votes` and `/me/signatures` exclude recused items; `book/mine` is built from the reader's own copy. E08 adds the director pages to the leak suite's screen probes with the canaries (test plan) | V8.2, V8.3 |
| I2 | Following leaks the current item's title to a recused reader | The chip uses the items map, which gives ids only for FULL or TITLE lines. A hidden item is named by its number only, which the stream and the book's placeholder page already give (E07 L6 accepted) | V8.3 |
| I3 | Older users on a shared or family computer leave the book or the account open | E03's idle close of the book (default 15 min) and the server's session limits are unchanged. Sign out is visible in the director bar. The intro card stores no personal data in Web Storage (`preferences.ts`, Semgrep) | V7.3, V14.3 |
| I4 | The rule's inputs (positions, grants) are revealed to the user | The response gives only `on`, `available` and `byDefault`, never the positions or grants | V8.3 |
| D1 | Home's fan-out multiplies requests at sign-in | Bounded: 5 reads and at most 3 `book/mine`, all per user and already rate-limited by the session. No polling beyond E07's | V2.4 |
| D2 | A signed-in script toggles ON and OFF in a loop, and each change grows the hash-chained audit | `PUT /me/director-mode` takes a token from `DIRECTOR_MODE_WRITE_PER_USER` (30 a minute) before its transaction; the 31st is 429 with `Retry-After` (added after review) | V2.4 |
| E1 | A person in director mode reaches a full-app page | Allowed: the full app's frame and its server checks apply. The mode only offers less | V8.2 |

## Residual risks
- A full-app page reached by a typed address shows the full frame with a band. This is intended: the mode is not a sandbox.
- The intro card shows again on a new browser.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the review's changes (`log/review.md`).
- **The review:** in the frame an officer gets the member's view of a meeting (S2); `PUT /me/director-mode` has a rate limit (N7, D2 above) and answers 403 for an actor that is not a user (N6); the table's UPDATE grant is limited to its columns (N8; `DirectorModeRlsIT`).
- **N5 (frame width) and N13 (12 px phone labels):** not security; the owner decides them on walk 1 (E10 T6).
- Review rooms in director mode come with E09, when rooms merge into `phase5/close`.
- The residual risks above are unchanged.
