# Phase 5 — retrospective (built 2026-12-20 to 2026-12-22; closed 2026-12-23)

> **Built in three days**, from the overview's approval (#402, 2026-12-20) to the last lane's merge (#412, 2026-12-22). Every epic is on `master`: signatures (#404), voting and live mode (#407, #410), the book (#409), director mode (#411), and review rooms with the close (#412). Dev runs `master` at 05e1cf3b (`deploy-dev` 51083924298), and `board-cycle.spec` passed twice in a row against it.
>
> **Closed on 2026-12-23, and M3 is declared** (recorded in `overview.md §10`). The owner checked part of the walk on dev, found it OK and accepted the phase ("Owner walk" below). The full walk and the reader check go into the owner's later review of the whole application. The independent review (criterion 3) is carried, as overview Q2 (b) decided.

## Exit status (MASTER_PLAN Phase 5 exit criteria, overview §5)

| Criterion | Status | Evidence |
|---|---|---|
| **A full board cycle (compile → publish → late change → annotate → vote → minutes → PAdES-signed resolution) by pilot users** | **Met (2026-12-23)** for a representative cycle: the agent's half is `board-cycle.spec` on dev twice, and the owner accepted the phase on a partial walk on dev. No pilot (A1), so a customer's real cycle is carried | **`board-cycle.spec`** (E10 T1) goes through the screens by keyboard, with axe at each state, on an MCC meeting of its own: publish revision 1 with its book and copies; replace the paper late, the chair agrees, revision 2; the director in director mode opens his copy, reads "What changed", searches, highlights and shares a note; start, attendance, the chair presents, an open-ballot vote carried; held, numbered, minutes approved by circulation; the record signed by the chair and the secretary, and a certified extract signed ("Valid, test certificate"); the auditor finds each step's entry. <br>**Runs:** local stack 3/3 in 4.6 min; **dev on 05e1cf3b, twice: 3/3 in 3.0 min and 2.9 min**; the PR stack runs steps 1–5 and skips signing (no document server). The nightly's Chromium documents leg now runs it too, and it passed there on 05e1cf3b (nightly 51098613430; step 6 passed on its retry, "Generic exit items" below). <br>**Owner:** accepted on a partial walk on dev, 2026-12-22/23 ("Owner walk" below). The full walk is carried into the owner's later review of the whole application. A customer's real cycle is carried |
| **Signed PDFs validate in standard PDF readers and with DSS** | **DSS met; the reader check is carried** to the owner's later review | E06: PAdES B-B with EU DSS 6.5.2, offline validation against the tenant's anchors in five statuses, tampering detected, and B-B extended to B-T/B-LT/B-LTA without signing again (test). Every signed file is validated in CI against the test root. The nightly's Chromium leg runs `board-cycle.spec`, whose step 6 checks DSS's verdict on the signed minutes and the extract on screen ("Valid, test certificate"); DSS's `SignedDocumentValidator` shows in that job's backend log. <br>**On dev (2026-12-22):** poppler's `pdfsig` reported both signatures on MCC 64/2026's minutes as "Signature is Valid", with the certificate not trusted, because it is the test root (`demo.md`, part 6, "The signed PDF in Acrobat and Edge"). <br>**Carried (C19):** Acrobat and Edge, before and after trusting the test root, with screenshots, in the owner's later review |
| **Independent security review of viewer, voting and signatures; findings fixed** | **Carried** (Q2 (b)) | The Phase 5 section of `docs/security/pen-test-scope.md` (E10 T5): what the tester gets, five claims under test, eight areas, known and accepted. It joins the one external test before the first client goes live. **M3 is declared with it carried**, as M1 and M2 were |

## Phase 5 special tests (TESTING_STRATEGY §12)

| Special test | Status | Evidence |
|---|---|---|
| 1,500-page book within budget | Met (nightly `book-volume`) | 8.1 s and 97 MiB heap against 180 s and 256 MiB (nightly on `master`, E10 `log/T02.md`) |
| Per-member watermark correctness | Met (every PR) | `CopyStamperTest` and the Kotest property over random books and names (E02). Names the font cannot draw now print the Latin or sign-in name, never "?" (owner's Q1 (a), E10 T3) |
| Signature validation and tamper detection | Met in CI; the readers are carried to the owner's later review | E06 above |
| Vote integrity and secret-ballot privacy | Met (every PR; Jazzer nightly) | `PassRulesProperties`, `SecretBallotIT`, the leak suite over votes, `VotingPolicyFuzz` nightly (E05) |
| Real-time updates across nodes | Met (`load`) | `LiveTwoNodesIT`; `live-load` green on 51006676769 after the nginx fix (below); the ASVS V13.1 proxy row is `met` |
| External pen test before M3 | Carried | As criterion 3 |

## Budgets (E10 `log/T02.md`)

All met, or decided by the lead. Figures are from the CI runners unless noted.

| Area | Figure against budget |
|---|---|
| Book compile | 500 pages 5.2 s (60 s); 1,500 pages 8.1 s, 97 MiB (180 s, 256 MiB); every view 1.3× the first (2×); page 1 in 4–6 requests and 230–423 KB (8, 1 MB) |
| Copies | one of 1,500 pages 3.3 s, 47 MiB (15 s, 128 MiB); 15 copies READY 36.7 s after the book (120 s), 1.0× its size (1.1×); the first `issue` for 63 readers 89–106 ms (150) |
| Annotations | list p95 63 ms at 2,000 own, 73 ms at 500 shared (150); export of 1,000 marks 1.1 s, 48 MiB (3 s, 128 MiB) |
| Voting (3,600 meetings) | every read 3–27 ms against 50–200. `/me/votes` for the secretary of 30 committees **112–113 ms against 100: accepted** as the far case, inside the suite's 2× gate (the lead's decision 2) |
| Live | commit → event p95 82 ms, p99 141 ms (1 s, 2 s); register refetch p95 16 ms (80); +204–208 MB a node at ~2,000 streams (300); restart p95 19.4 s (30 s); `NOTIFY` ≤ 1 a second (20) |
| Signing | request view 13 ms, `/me/signatures` 7 ms (150); a 500-page record 1.8 s (30 s); 40 pages 0.56 s (5 s) |
| Director Home on dev | Home's reads p95 394 and 530 ms (600): met. A whole page load's median of 817 ms is recorded as information (the lead's decision 3) |
| **Search in a 1,500-page copy (C17)** | **Met on CI.** `BookVolumeIT` asserts the p95 of 30 searches over a reader's 1,500-page copy below 500 ms, and it passed in the `book-volume` job of nightly 51098613430 on 05e1cf3b. The job's log prints no figure; its `book-volume` artifact (`it-search.json`, kept 14 days) records p95 140 ms over a 1,507-page copy. Locally it was 489 ms |
| **P2, page 1 within 2 s (C16)** | **Met on CI.** Nightly 51098613430 on 05e1cf3b: the slowest of three was 1,469 ms ([1452, 1449, 1469] ms) against 2 s, at 20 Mbit/s and 40 ms (`book-first-page.spec`). Locally it was 1.68 s |

## Generic exit items (AGENTS.md §5)

- **CI green, including the nightly and `load`:** `ci` 51078398197 and `deploy-dev` 51083924298 are green on 05e1cf3b. Before #412, the nightly and `load` were run by hand on `master` (7f0bc0f8). Their failures (the `build` job's time limit, `live-load`'s nginx) were fixed in #412. The runs after #412, by hand on 05e1cf3b:
  - **`load` 51098621265: green**, all eleven jobs, `live-load` and `SigningTimingIT` included.
  - **Nightly 51098613430: red, with the Phase 5 jobs green.** Passed: `build`, the book volume (with the search and P2 figures above), PIT, Jazzer, Lighthouse, Helm on kind, ZAP and Gatling, the placeholders, the re-scan, and the Chromium documents leg with `board-cycle.spec`. In that leg the cycle's step 6 failed once and passed on its retry: its step-up wait at the certified extract gave up after 5 s. ec8b9a71, in the close, lets that wait also accept "The extract is being made.", as dev showed.
  - **Failed, as on the two nightlies before #412** (51006455326, 51011436379, on 7f0bc0f8): the Firefox and WebKit legs. Firefox 1/3: app-sweep's keyboard pass over the Arabic memo document page (the skip link does not move focus to the main area). Firefox 3/3: `platform/audit.spec` (Clear filters still shown), with `workflow.spec` and `minutes-approval.spec` flaky. WebKit 3/3 failed and WebKit 1/3 was cancelled at its time limit; WebKit 2/3 passed. The failing tests change from run to run. Carried.
  - **Failed, new with #412:** the visual job (named "e2e (Firefox, WebKit, pseudo-locale, visual)"; it runs the visual and pseudo-locale projects). `visual/book-viewer.spec`'s new shot of the committee type's Board book section did not find the Meetings tab within 30 s in any of its four looks; the other 332 tests passed. **Fixed on `phase5/walk-prep` (d96cff92):** the fixture was captured before rooms (E09) added the room policy (`rooms`, required in the contract) to every committee type version, so the type page's checks failed on its absence and the page showed its error instead of its tabs. The fixture's three version answers now carry the defaults (30 days, 24 hours, step-up on); all four looks pass against the existing baselines, as do the other shots on the Phase 5 fixture (`book-viewer`, `live` and `voting`, 32 of 32).
- **Test-plan coverage:** each epic's test plan is covered as its log records.
- **Usability check:** the owner reviewed four board sets before build (2026-12-21) and the rooms boards R1–R6 (2026-12-22), all as recommended. The owner checked part of the walk on dev on 2026-12-22/23 and accepted the phase ("Owner walk").
- **Accessibility:** axe on every new screen, keyboard journeys, visual baselines in four looks and on a phone, and ARIA snapshots of the viewer, the note dialog, the vote card, the live strip and the Sign dialog (E10 T4). **The screen-reader pass by a person is carried** (E10 Q3 (b)).
- **Docs:** ADR-0075 to ADR-0083 accepted (0083, review rooms, at the close). Runbooks for books, voting, live updates, signatures, director mode and rooms, and a new runbooks index. ASVS rows per epic. Each threat model is "Reviewed at phase close". Pen-test scope as above.
- **Demo script:** `demo.md`, the single walk script for the phase.

## How the work ran

### Working rules (owner, 2026-12-20 to 2026-12-22; overview §2)
- **Local lanes, one PR per lane.** Book, voting and signatures in parallel, then director and rooms, then the close. Each lane was built and tested on its own branch, with no PR per task or per epic.
- **No separate fix PRs (from 2026-12-21).** Three fix PRs on 2026-12-21 (#405, #406, #408) cost a day between them. After that, every fix went on its lane's branch.
- **Stacked PRs (from 2026-12-22).** #411 (director) was stacked on #410 (voting part 2), and they merged 17 minutes apart.
- **Rooms and the close as one PR (#412).** The close lane's independent tasks (T3 hardening, T5 pen-test scope and ASVS) started early, before the other lanes merged.
- **A pre-flight merge.** Rooms and the close were merged and checked together while their last tasks ran, so #412 passed CI on its first try.
- **A separate agent wrote the walk script**, beside the builders.
- **One owner walk at the end**, instead of one per lane.

### The PRs

| PR | What | Merged (UTC) |
|---|---|---|
| #402, #403 | The overview; the working rules | 2026-12-20 |
| #404 | Signatures (E06) | 2026-12-21 01:17 |
| #405 | Fix: the signing provider passed only to the backend, not to the migrate run (the dev deploy had rolled back) | 2026-12-21 03:55 |
| #406 | Fix: web unit flakes (focus races), four unit shards (10–15 min → under 2 min a shard) | 2026-12-21 05:31 |
| #407 | Voting part 1: E05's backend and E07's live channel | 2026-12-21 11:08 |
| #408 | Fix: the e2e settle wait held by dropped requests (it had failed `master` after #407) | 2026-12-21 12:15 |
| #409 | The book: E01–E04 | 2026-12-22 05:51 |
| #410 | Voting part 2: the voting and live screens, E05 and E07 closes | 2026-12-22 06:16 |
| #411 | Director mode (E08), stacked on #410 | 2026-12-22 06:33 |
| #412 | Review rooms (E09) and the close (E10) | 2026-12-22 14:10 |

## What changed versus the plan

- **Time:** the overview sized a critical path of 16–22 team-weeks. The phase was built in three days with three builders. As before, the estimate is a staffing figure and is not comparable.
- **PRs:** six lane PRs, inside the rule's "about 4–6". Voting needed two: the backend went first, while the owner reviewed its boards.
- **Decided during the phase:**
  - **CA and TSA deferred** (owner, 2026-12-20). Signing is proven with script-made test certificates at PAdES B-B and is off on real installs.
  - **jqwik replaced by Kotest property** (owner, 2026-12-20, E05 L7): jqwik's maintainer asks AI agents not to use it. 28 test files were converted (E05 T1b).
  - **The screen-reader pass by a person carried** to a later phase (E10 Q3 (b)).
  - **Phase 1b moved to Phase 7** (owner, 2026-12-20).
  - Also: watermark names fall back to Latin or the sign-in name (Q1 (a)); signed PDFs are stored through the generated-files path, so signing no longer needs ClamAV; the nightly `build` job gets 75 minutes; the web image's nginx gets 16,384 connections a worker.

## Problems, and what fixed them

- **Maven Central answered 429** to the backend test shards whenever the lockfile changed, because each shard resolved the dependencies itself. A new `backend-deps` job resolves them once per lockfile hash into the cache, and the shards restore it (C28).
- **A Spring Session id-rotation race after step-up.** A request that loaded the session before a step-up and saved after it wrote the old id back, so the user's session ended (found on #409's CI). A query-level guard failed its security review: a save that waited on the step-up's lock read an older snapshot. The fix is a trigger (identity/V6): a session keeps the ids it has left and never takes one back. Revocation then deletes by primary id (C27).
- **Flakes fixed at their cause, not with longer timeouts:**
  - `BookCopyIT`: another test context with the jobs off took the shared scheduler table's runs. Such a node now puts the run back (C29).
  - `LiveStreamIT`: the watchdog read a stream's write time twice and could see a finished write as blocked (C25).
  - `e03-t5-member-viewer`: a scroll at the clock's jump counted as use and restarted the idle time (C30).
- **A bug the FileNames property test found on `master`:** removing a control character could bring two combining marks together that are not in NFC order. The sanitiser now normalises again after cleaning (C31).
- **The shared local stack's lock was held for hours** by one builder's load runs, and the other lanes waited for it (E04 T6 waited about two hours).
- **One builder ran `gradlew --stop`**, which stopped every Gradle daemon on the machine and killed the other builders' runs.
- **Memory:** with three builders, the machine often had about 1 GB of RAM free. That capped parallelism at three, and slow timing checks failed under load and passed when run again.
- **The rooms lane had not run the full backend suite before the pre-flight.** There, ArchUnit (`PaperAccessArchTest`: rooms read the revision tables directly), SpotBugs (a null path) and detekt (the function count after the ArchUnit fix) caught three issues (f7b197b9, 64f34154, 75b908ea). The pre-flight found them, not CI.
- **Master-only runs at the close:** the nightly `build` job ran past its 50 minutes (now 75), and `live-load` failed when nginx ran out of connections (now 16,384 a worker).

## Owner walk

The owner checked part of the walk on dev on 2026-12-22 and 2026-12-23 and found it OK. On 2026-12-23 the owner wrote: "I checked a little. Looked ok to me. We'll check overall application later. Not specifically this phase. I'll get back to you if I need any change like before. So you can move to close the phase if only my walk is left."

In plain words:
- **The owner accepts the phase on a partial walk on dev.** The walk was the only item left, so the phase closes and M3 is declared.
- **A full review of the whole application comes later.** It is not specific to this phase. The full walk (`demo.md`) and the reader check in Acrobat and Edge (C19) are carried into it.
- **Changes, if any, come as requests**, as they did after earlier walks.

## What to keep

- **Pre-flight merges.** Merge the lanes that will ship together, and run the full suite on the result while the last tasks finish. #412 passed CI on its first try because of it.
- **Fixes on the lane's branch**, not in separate PRs.
- **Stacked PRs** when one lane needs another's code.
- **Starting a close's independent tasks early.**
- **One walk at the end**, with its script written by a separate agent.
- **Flakes fixed at their cause** the day they appear.

## What to change next phase

- **Rule: release the stack lock between runs.** Take the shared stack's lock for one run, and release it when that run ends, failed or not. Long runs (load, volume) use their own database and ports, not the shared stack. Never hold the lock while you wait or work on something else.
- **Rule: never run `gradlew --stop`.** It stops every builder's daemons. To free memory, end your own run, or stop your own daemon by its process id.
- **Rule: run the full backend suite on each lane before its PR**, with ktlint, detekt, SpotBugs and the ArchUnit tests, not only the changed classes.
- **Plan for memory:** with about 1 GB free at three builders, do not add a fourth. Run the heavy suites one at a time.

## Carried

- **Owner:**
  - the owner's full walk (`demo.md`) and the reader check in Acrobat and Edge (C19), in the later whole-application review, with the director frame's width and 12 px phone labels (C20);
  - the screen-reader pass by a person over the viewer, notes, voting, signing, live follow and director mode (Q3 (b));
  - the external pen test, with the Phase 5 scope (Q2 (b)).
- **Later phases:**
  - **CA and TSA**, together, when the first client is known (probably with Phase 7);
  - **the WebKit flakes** in the nightly (WebKit 1/3 and 3/3, failing since 2026-12-21; on 51098613430, 3/3 failed and 1/3 was cancelled at its time limit);
  - **the Firefox legs of the nightly** (on 51098613430: app-sweep's keyboard pass over the Arabic memo document page, where the skip link does not move focus to the main area, and `platform/audit.spec`; `workflow.spec` and `minutes-approval.spec` flaky);
  - **Phase 6 mobile needs its own whole-fetch rule:** the web rule tells the viewer by its fetch headers, and an app downloading a copy for offline reading sends none;
  - **dev testing clutter:** each journey run against dev leaves its own meetings (`E2E board cycle …` and others) and numbers.
