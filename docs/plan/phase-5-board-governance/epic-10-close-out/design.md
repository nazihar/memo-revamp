# E10 Close-out — design

> Short plan (owner's working rules, `overview.md §2`): this design and `tasks.md`; the security note is §6 here, since only T3 touches security. Written 2026-12-22 on `phase5/close` (from `master` 10daa473). E10 is one lane, one branch, one PR at the end. It runs after the book (#409), voting part 2 and director lanes are on `master`. Rooms (E09) and the close ship as one PR: `phase5/rooms` is merged into this branch when its screens are done (lead, 2026-12-22, `log/plan.md`).

## 1. What is carried in

Every item below was checked against the source. Where the source is cited:
- `[d]` = `origin/phase5/director:docs/plan/phase-5-board-governance/` (it contains the book, voting and signatures lanes' docs);
- `[r]` = `origin/phase5/rooms:…/epic-09-review-rooms/`;
- `[409]` = `epic-03-secure-viewer/log/review-409.md`, and `[v2]` = `epic-05-voting-approvals/log/review-voting2.md`. Both are in the lane worktrees, not yet pushed on 2026-12-22, so their line numbers may move.

| # | Item | Origin | Task |
|---|---|---|---|
| C1 | The exit journey `board-cycle.spec` through the screens, on CI and against dev | `overview.md:157`, `:185` | T1 |
| C2 | A representative Board of Directors with a published book with history | `overview.md:161` | T1 (check only, §3) |
| C3 | The nightly `book-volume` job (1,500-page compile, copies, P2 bytes to page 1) green on CI once on `master` | `[d]epic-01…/log/T06.md:15`, `epic-02…/log/T05.md:29`, `epic-03…/log/T07.md:10` | T2 |
| C4 | Weekly `voting-volume` on `master` by hand: run id and p95s in E05 design §7. Over budget locally: `/me/votes` 851 ms (100), the sweep 334 ms (50), an open secret vote read by a director 129 ms (50). The N+1 in the first two was fixed in review round 2 | `[d]epic-05…/log/T10.md:20-29`, `:94-96`; `[v2]:15`, `:19-35` | T2 |
| C5 | Weekly `live-load` on `master` by hand: run ids, `live-steady.json` and `live-restart.json`, the register refetch (80 ms p95, 65 clients), and the ASVS V13 proxy row moved from partial to met | `[d]epic-07…/log/T07.md:21`, `:72`; `log/T05.md:28-32` | T2 |
| C6 | Signing a 500-page record: timed only in the weekly `load` | `[d]epic-06…/log/T06.md:46` | T2 |
| C7 | Budgets that only CI or dev can settle: the shared annotation list (184 ms against 150), a copy's first `issue` (200 ms against 150), director Home on dev (600 ms) | `[d]epic-04…/log/T07.md:13`; `epic-02…/log/T05.md:137`; `epic-08…/design.md:239` | T2 |
| C8 | The lanes' journeys against dev after the merges: `live/*`, voting, director, book, sign | `[d]epic-07…/log/T07.md:65-71`; `epic-08…/log/T06.md:8` | T2 |
| C9 | Security low, recorded for E10: L1 (a whole-file GET is audited like a view; needs its own audit and a rate limit), L8 (a prepared copy with notes left after a crash; needs a purge sweep; also N3), L9 (search has no concurrency cap) | `[409]:114-120`, `:74` | T3 |
| C10 | Security low, already handled by the runbook (L2: list every opener is mandatory; L7: a dedicated, encrypted filesystem is required) and L3 (the mark is a separable last text block; drawing it interleaved and as outlines). Voting I1–I4 settled in round 2 | `[409]:116-118`; `[v2]:45` | T5 (recorded as known and accepted) |
| C11 | Non-Latin names print "?" in the watermark. The owner chose Q1 (a) on 2026-12-22: the Latin name when there is one, else the sign-in name, never "?" | `[d]epic-02…/log/T01.md:76-78`, `log/T05.md:25`; `[409]:117`; ADR-0078 line 47 | T3 |
| C12 | Small fixes recorded for E10: N4 (key the storage idempotency keys on `version`), voting N6 (a circulation's default dates on `orgToday()`), `signature-apply` storing through the generated-files path instead of the scanning upload, the `RenditionView` schema clash | `[409]:75`; `[v2]:56`; `[d]epic-06…/log/T06.md:13`; `epic-02…/log/T05.md:136` | T3 |
| C13 | Orphan stored file versions after a crash between store and READY (books and copies) | `[d]epic-01…/log/T06.md:14`; `epic-02…/log/T05.md:28` | T3 (with L8) |
| C14 | Visual baselines the suite could not reach: the member's book card, the viewer (with a shared note, the share dialog, the band, the print dialog's checkbox), the committee type's Board book section, the voting card and panel, the live screens | `[d]epic-03…/log/T07.md:20`; `epic-04…/log/T07.md:10`; `epic-05…/log/T10.md:98`; `epic-07…/log/T07.md:74` | T4 |
| C15 | Director places beyond Home: decided at E08, covered by the e2e size and reflow checks, not baselines. Not reopened | `[d]epic-08…/design.md:238` | none |
| C16 | The Playwright P2 timing `web/e2e/perf/book-first-page.spec.ts` (20 Mbit/s, 40 ms, under 2 s); it needs the same fixture as C14 | `[d]epic-03…/log/T07.md:11` | T4 |
| C17 | A nightly search timing over a real 1,500-page copy | `[d]epic-03…/log/T07.md:12`; `log/T04.md:69` | T4 |
| C18 | Manual keyboard and screen-reader passes: E03 viewer, E04 highlights and notes, E05 B3/B4, E06 S1/S3, E07 the follow announcement, E08 frame, Home, follow and vote | `[d]epic-03…/log/T07.md:19`; `epic-04…/log/T07.md:9`; `epic-05…/log/T10.md:97`; `epic-06…/log/T06.md:16`; `epic-07…/log/T07.md:73`; `epic-08…/log/T06.md:17`; `overview.md:211` | T4, T6 (by Q3) |
| C19 | The reader check in Acrobat and Edge, before and after trusting the test root. E06's acceptance criterion stays open until it is done | `[d]epic-06…/log/T06.md:11`, `:60-67` | T6 (owner) |
| C20 | Director frame width (N5) and the 12 px phone labels (N13): the owner decides on the walk | `[d]epic-08…/log/review.md:24`, `:32` | T6 (owner) |
| C21 | The pen-test scope for the viewer, voting and signatures (Q2 (b)) | `overview.md:159`, `:187`, `:293` | T5 |
| C22 | ASVS rows closed; threat models reviewed; runbooks (index) | `overview.md:160`, `:210` | T5 |
| C23 | Demo script from the epics' demo notes; the owner's walk; retrospective; STATUS and MASTER_PLAN | `overview.md:160`, `:206-209`; demo notes in each epic | T6 |
| C24 | E09 rooms: T6–T8 (screens, close) wait for the owner's board review. Rooms and the close ship as one PR (lead, 2026-12-22) | `[r]tasks.md:16-17`, `log/plan.md:3` | merged in before T6 |
| C25 | `LiveStreamIT` "a committed hint reaches the stream once, a rolled-back one never…" got the stream's end with no `bye` within 600 ms of the rollback on CI (PR #409 run 50963549586, backend shard 1); it passes locally | the lead, 2026-12-22 | T3 |
| C26 | The book viewer opened from `?copy=mine` can leave keyboard focus on the page body: the pages are not there while the copy loads | the director merge (`book-follow.test.tsx` adjusted around it) | T3 |
| C27 | Revoking a session (`SessionRevocation`, `SessionEndings`) deletes by `SESSION_ID`: a revoke that read id A while a step-up moved the session to B deletes nothing, and the session lives on as B. Delete by `PRIMARY_ID`, keeping identity/V6's `retired_ids` guard | the lead, 2026-12-22 | T3 |
| C28 | CI: Maven Central answered 429 to the backend test shards whenever the lockfile changed (each shard resolves the dependencies itself). The shards resolve once | the lead, 2026-12-22 (several runs) | T3 |
| C29 | `BookCopyIT` "with the jobs on, … the backfill reaches meetings whose copies were never issued" timed out (3 min) on CI, again on run 50991401207: another test context with the copy jobs off (the scheduler table is shared) took the `book-copy` runs and left their lease held. A node with the jobs off now puts the run back (`NOT_HERE`), as the copy-with-notes job already did | the lead, 2026-12-22 | T3 |
| C30 | e2e `e03-t5-member-viewer.spec.ts:137`: the idle screen not shown after `fastForward('15:01')`; a scroll at the jump counts as use and restarts the 15 minutes | the lead, 2026-12-22 | T3 |
| C31 | `FileNamesProperties` on CI (run 50991401207, seed -3073739480953866550): `"\u08F7\u0000\u031C"` came out not NFC: removing the control brought two combining marks together that need reordering. The sanitiser normalises again after cleaning; the shrunk input is a fixed case | the lead, 2026-12-22 | T3 |

**Not for E10** (checked, left where they are):
- The retention purge of notes, annotated copies and books waits for Phase 7's retention. The order is in the runbook. Source: `[d]epic-04…/log/T07.md:15-16` and the #409 body.
- M5's "stamp once per book by reference" is an optimisation. The per-page deadline bounds each copy today (`[409]:97`).
- The other recorded nits stay with their epics: #409 N2 (rate limit bounds it); voting N3, N4, N8, N11, N12; E08 N9, N10; E01's vice-chair-without-chair matrix column; `book.pages.max` having no screen.

## 2. The exit journey (C1)

`web/e2e/smoke/board-cycle.spec.ts`, in the shape of Phase 4's `committee-cycle.spec.ts`:
- Set-up by API: the meeting, an item for decision and a PDF paper (as E08's cycle does).
- Each step of the cycle goes through the screens, by keyboard, with axe at each state.

1. **Compile and publish:** the secretary publishes the agenda. The Board book panel shows the book compiled and the copies ready.
2. **Late change:** the secretary replaces the paper, the chair agrees, and the secretary publishes revision 2.
3. **Read and annotate:** in director mode, the director opens their own copy and sees "What changed". They add a highlight with a note and share it with the secretary.
4. **Vote:** the secretary starts the meeting and records attendance. The chair presents the item. The secretary opens an open-ballot vote. The director votes after step-up, and the secretary closes the vote: carried. The decision carries the counts.
5. **Minutes:** the minutes are drafted and approved, and the record is READY.
6. **Sign:** the chair and the secretary sign the minutes (step-up). The resolution extract is issued and signed. Details shows "Valid, test certificate", and Check signatures passes.
7. **Audit:** as the auditor, the audit viewer lists each step's entry against the meeting.

Where it runs:
- **The PR stack has no document server**, so steps 5–6 skip honestly when the record is FAILED, as `sign-minutes.spec.ts` does.
- It **runs in full** in the nightly's Firefox and WebKit legs (`E2E_DOCUMENTS=1`), on the local stack and against dev.
- **Committee:** the Board of Directors if its seats give the vote a quorum with the demo directors; otherwise the BRC, as E05's journeys do. The builder records which.
- **Against dev:** the seeded rows are found by title and the rest are the journey's own, so it can run again on drifting data.

## 3. What "done" means

| Exit criterion or item | Done when | Status expected at close |
|---|---|---|
| Full board cycle by pilot users (A1: none) | `board-cycle.spec` green in the nightly documents leg on `master` and against dev (run ids in the retrospective), and the owner walks the cycle on dev (`ux-review.md`) | Met under A1; a customer's real cycle carried |
| Signed PDFs validate in readers and DSS | DSS in CI (E06, met). The owner's reader check in Acrobat and Edge is recorded with screenshots | Met after the walk; Edge's RSASSA-PSS support recorded either way |
| Independent review of viewer, voting, signatures | The Phase 5 section of `docs/security/pen-test-scope.md` is written | **Carried** to the one external test before the first client (Q2 (b)) |
| 1,500-page compile within budget | Nightly `book-volume` green on `master`, with its run id | Met |
| Watermark correctness; vote integrity and secret ballot; signature tamper | E02, E05 and E06 tests (met in their epics), re-read in T5 | Met |
| Real-time across nodes | `live-load` green on `master`, with its run id; V13 proxy row met | Met |
| External pen test before M3 | As the review above | Carried; **M3 is declared with it carried**, as Phase 3 and 4 did for M1 and M2 |
| Demo script | `phase-5-board-governance/demo.md` | Done |
| Usability check | The owner's walk on dev, recorded in `epic-10-close-out/ux-review.md` | Done |
| ASVS | Every Phase 5 row is `met`, or `partial` with a reason | Done |
| Manual accessibility | By Q3: the agent's own recorded pass plus ARIA snapshots; a pass by an assistive-technology user carried | Partly carried |
| CI, nightly and weekly green on `master` | The master-only workflows were run by hand after the last merge (Phase 4's lesson) | Done |
| Representative board (C2) | Check only: the BOD exists (`DemoForums.kt:57`) with the Board type and E05's three circulations; the book with history is seeded on the BRC's Quarterly risk review (E03/E04 T7). No new seed unless the walk needs one | Done |

## 4. Pen-test scope pack (outline for T5)

A Phase 5 section is added to `docs/security/pen-test-scope.md`, in the same shape as Phase 4's.
- **What the tester gets:**
  - a copy of dev with `MEMO_SIGNING_PROVIDER=software` and the test root;
  - the demo accounts with their Phase 5 roles: secretary, BRC chair, director (in director mode, with declarations), head.credit (an alternate), admin and reviewer (maker and checker of the book, voting and signing policy);
  - the matrices `p5-*.yaml`, `PaperSurfaceRegistry` (BOOK, DIRECTOR and ROOM surfaces), the E01–E09 threat models and the Phase 5 runbooks.
- **The claims under test:**
  - a member reads only their own watermarked copy of what they may read now;
  - nobody learns how anyone voted in a secret ballot;
  - a vote counts once;
  - a signature covers exactly what the signer saw;
  - the live channel carries no content.
- **Areas** (attack, where, what it resists, in-house evidence):
  1. Books and copies: the compiler and sanitiser fed hostile PDFs, the spool, the officers' unwatermarked fetch (step-up, audit), the copy owner rule, ranges.
  2. The viewer: the print and download policy, `Sec-Fetch-Site`, idle and session close, search.
  3. Annotations: sharing, recusal both ways, the quota, the copy with notes.
  4. Voting: the secret ballot's seal and "who" against "how", double votes, step-up, the electorate under recusal, the circulations' sweep.
  5. The live stream: topics checked at open, cross-site requests, caps, ids only.
  6. Signatures: the reading rule, `expectedHeadSha256`, tampering, `software` refused under `prod`, wrapped keys.
  7. Director mode: the same permissions as the full app.
  8. Review rooms, if merged.
- **Known and accepted:**
  - L1 if not built, L2, L3, L7;
  - print and download are deterrence plus audit;
  - PAdES B-B with test certificates and no timestamp;
  - an officer who steps up can save the unwatermarked file (E02 I7).
- **Not in this test:** the CA, the TSA, mobile.

## 5. The owner's walkthrough (outline for T6, one walk on dev)

Private windows for `secretary@`, `board.member@`, `director@`, `admin@`, and `head.credit@` for live mode. The steps follow the epics' demo notes, shortened. One walk of about 60 minutes, at the end, once rooms and the close are on dev; its script is `phase-5-board-governance/demo.md`, the single walk script for the phase (2026-12-22: this replaces the split into two walks).
1. Publish, compile and copies; the mark on a page.
2. Late change and "What changed".
3. Director mode: Home, open the book, annotate and share (decide N5 and N13 here).
4. Live mode in three windows, and the polling fallback.
5. A vote in the meeting, including a secret ballot; the circulations on Home.
6. Sign the minutes, then Details.
7. **The reader check:** download the signed PDF and the test root. Look at it in Acrobat and Edge before and after trusting the root, take screenshots, then remove the root.
8. Review rooms.
9. The owner's verdict on the cycle (exit criterion 1 under A1).

Feedback goes in `ux-review.md`. Anything to build is built on this branch before the PR (the live-loop rule: no PR until the owner says feedback is done).

## 6. Security note (T3 only)

T3 changes three security controls in the book module. STRIDE for each (as built; the rows below record what was built where it differs from the plan):

| Change | Threat | Mitigation | ASVS |
|---|---|---|---|
| L1: a whole-file GET of one's own copy (no Range, or `bytes=0-`) under READ_ONLY or PRINT | I: bulk saving of copies looks like reading | Its own audit action `book.copy.fetched` (actor, copy, owner, code). A per-user limit in Bucket4j, `BOOK_FETCH_PER_USER` 20 an hour, giving 429 before a byte. **As built:** PDF.js does not always ask for ranges (its first request has none and is cut after the headers; a copy under 128 KiB it reads whole), so a whole fetch counts only when it is not a page's own fetch: `Sec-Fetch-Dest: empty` with `Sec-Fetch-Mode` `cors`/`same-origin` is the viewer. Opening the address in the browser, a download manager or a script without those headers is counted; a script that forges them passes as the viewer, as its ranges always could (deterrence and audit, threat model E03 I5). Ranges are unchanged | V8, V16 |
| L9: search inside a book | D: concurrent searches exhaust CPU | At most 2 searches per user at once, refused with 429 `BUSY` (`Retry-After: 1`). A node-wide semaphore of 8 answers 503 `BUSY` with `Retry-After: 2` (`SearchSlots`) | V13 (resource limits) |
| L8, N3, C13: purge sweep | I: files that outlive their purpose (a copy with notes, an orphan version) | `book-purge-sweep`, daily at 03:40 UTC, one task per tenant with its context bound; it fails closed without one. It deletes only the **objects** of copies with notes past their hour (or deleted or failed) and of generated versions (`book.file`, `book.text`, `book.copy`, `book.annotated`) stored 6 hours to 30 days ago that no row points to, skipping a row still at work; rows and hashes stay (no hard delete of records, `AGENTS.md §3.3`). Each purge is audited `file.version.purged` with ids only | V14 (data retention) |

Tests:
- `MemberBookApiIT` for L1 (the viewer's reads never counted, the three whole fetches audited, the 429), `BookSearchPrintIT` for L9 (429 and 503 `BUSY`), the matrix comments in `p5-e02`/`p5-e03`;
- `BookPurgeSweepIT`: a planted orphan, an earlier attempt's file, a live copy, a copy with notes being prepared and the book (only the first two purged), a copy with notes past its hour;
- cross-tenant: a sweep in tenant A never touches B's stray; B's own sweep does.
