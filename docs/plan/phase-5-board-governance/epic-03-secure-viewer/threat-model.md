# E03 Secure book viewer — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over the new flows. ASVS 5.0 chapter IDs as in E01 and E02.

## Data flows
1. A member asks for `mine` or a copy's detail (items map, changes, versions, policy).
2. The viewer reads the copy's ranges (PDF.js) and keeps the session alive while in use.
3. Search: a query goes to the server, which decrypts and scans the copy's book text and answers hits.
4. Print: the server records it, then the browser draws pages and prints them.
5. Download: the server streams the copy as an attachment.
6. The committee type's book policy is edited and reviewed.
7. Idle and session end close the book in the browser.

## Threats
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | A member opens another member's copy by guessing or reusing a copy id | 1–5 | Every member endpoint checks owner = caller and `servesCopy`; 404, not 403, for anything not theirs; random UUIDv7 ids are not the control, the check is | V8 |
| T1 | A member changes the print range or policy on the client to print more than allowed | 4 | The server records the range and refuses outside the policy, the copy's pages or the 300-page cap; the client cannot print without the 201; stated as deterrence (the pages are on screen anyway) | V8, V2 |
| T2 | A policy is weakened without review | 6 | The policy is part of the reviewed type version (maker-checker, step-up on approve; ADR-0056); range checks; pinned per meeting | V8, V2 |
| R1 | A member denies printing or downloading a leaked copy | 4, 5 | `book.copy.printed` and `book.copy.downloaded` in the hash-chained audit, with the copy code that is printed on every page | V16 |
| I1 | **After a late declaration, the viewer, search or print still reaches the withdrawn copy** | 1–5 | Each request checks the view now (`servesCopy`); `mine` turns PREPARING; ranges answer 404 and the viewer closes; a leak test declares while the viewer has the copy open | V8 |
| I2 | **The items map, the changes or search hits name a hidden or recused item** | 1, 3 | Built only from the caller's own book (their view) and the `to` plan; the items map gives ids only for lines the caller sees; canaries in the leak suites | V8 |
| I3 | Search queries (possibly sensitive words) in logs, traces, the audit or URLs that proxies log | 3 | The query goes in a POST body, never in a URL. It is never echoed in Problem Details and never audited; metrics carry no query; a log scrub test greps for a canary query. | V14, V16 |
| I4 | The book stays on an unattended screen, or in the print container, after use | 2, 4, 7 | Idle close (destroy, clear canvases, text layers and the print container); the session's idle and absolute limits; the print container emptied after `afterprint` and on close | V7, V14 |
| I5 | The member keeps the file under READ_ONLY (network log, screenshots, print to PDF) | 2 | Not preventable in a browser (research §3). The name and code on every page, the open audit, and honest words in the screen and the runbook | V14 |
| I6 | The download filename or response headers leak a title or name | 5 | Fixed name `board-book-revision-{n}.pdf`; `no-store`; `nosniff`; ADR-0029's headers | V14 |
| D1 | Search or print used to load the server (decrypt a large text file repeatedly) | 3, 4 | Rate limits per user (search 60 a minute, print 20 and download 10 an hour); the scan stops at 100 hits; a 2 s time limit per search | V15 |
| E1 | An officer uses a member endpoint to print or download someone else's copy | 4, 5 | Print, download and search require owner = caller; previews of others stay read-only | V8 |

## PR #409 review
- **L1 (with I5):** a whole-file GET of one's copy under READ_ONLY or PRINT is audited as `book.copy.opened`, like a view, so `book.copy.downloaded` undercounts what left. Accepted as I5. A distinct audit and a rate limit for whole-file fetches go to E10.
- **L4:**
  - Both downloads (the copy, and the copy with notes) refuse a request whose `Sec-Fetch-Site` is present and not `same-origin`, with 403 `CROSS_SITE`.
  - A navigation from another site can therefore no longer record a download in a member's name, spend their quota or claim their prepared copy.
  - A browser that sends no `Sec-Fetch-Site` is let through: SameSite=Lax still covers what it covers.
- **L5:** a meeting whose policy cannot be read is READ_ONLY (fails closed). Only a version without `book` reads as the defaults.
- **L9 (with D1):** search has a rate (60 a minute) but no concurrency cap. A per-user cap of 1–2 and a node-wide semaphore go to E10.
- **L3:** see E02's threat model. The font for non-Latin names waits for the owner.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the PR #409 review's changes.
- **L1 (with I5), E10 T3:** a whole-file GET of one's copy (no range, or `bytes=0-`) is now audited as `book.copy.fetched`, apart from the view (`book.copy.opened`), and limited to 20 an hour per person (429). PDF.js does not always ask for ranges (its first request has none; a copy under 128 KiB it reads whole), so the viewer is told apart by its fetch metadata (`Sec-Fetch-Dest: empty`, `Sec-Fetch-Mode` `cors`/`same-origin`) and its reads are never limited; a script that forges those headers passes as the viewer, as its ranges always could. I5 itself stays: a member can still capture what they may read. Tests: `MemberBookApiIT`.
- **L9 (with D1), E10 T3:** search allows at most 2 searches in flight per person (429 `BUSY`) and 8 per node (503 with `Retry-After`), beside the rate of 60 a minute. Test: `BookSearchPrintIT`.
- **L4, L5:** as the PR #409 review built them.
- Print and download stay deterrence plus audit (ADR-0080). Known and accepted in the pen-test scope.
- New ASVS rows: V16 (the whole-file fetch) and V15 (the search caps).
