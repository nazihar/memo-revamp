# E05 Voting and approvals — tasks

> Step 5 of `AGENTS.md §5`. Lane **voting** (`phase5/voting`, worktree `E:/memo-p5-voting`). Tasks run one after another; E07 follows on the same branch. Per Phase 5 working rules: no PR per task, one PR for the lane; each task commits, pushes the branch and writes `log/TNN.md`. **Backend first (T1–T7, buildable now). T8–T9 wait for the owner's review of boards B1–B7** (design §9; overview Q1). Screen tasks never change the contract.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | Pass rules and the committee type's voting policy | M | — |
| T1b | Property tests from jqwik to Kotest property; jqwik removed (owner, 2026-12-20, L7) | M | T1 |
| T2 | "Stays but does not vote" | M | T1b |
| T3 | Votes in the meeting (open ballots) | L | T2 |
| T4 | Results into the decision; casting vote | L | T3 |
| T5 | Secret ballot | L | T4 |
| T6 | Circulations: the meeting side | L | T4 |
| T7 | Circulation votes, forms, the sweep | L | T5, T6 |
| T8 | Web: secretary and administrator screens (B1, B2, B5, B6; B7 for the chair and secretary) | L | T7; **owner's board review** |
| T9 | Web: member screens (B3, B4; B7 for the member) | L | T7, T8; **owner's board review** |
| T10 | Close: volumes, seed, journeys, runbook, ASVS, ADR accepted | M | all |

---

### T1 — Pass rules and the voting policy (M)
- **Goal:** committee types carry a reviewed `voting` policy; one pure evaluator answers carried, needed and tied.
- **Files:**
  - `forum/PassRules.kt` (rule types, `evaluate`, the written-consent check using `Quorum`);
  - `forum/VotingPolicy.kt` (policy, defaults, checks, presets);
  - `ForumTypePolicy.voting`; `forum/V10__voting_policy.sql`;
  - the changes view; review plumbing as for `minutes`/`actions`;
  - `nightly.yml` fuzz step.
- **Acceptance:**
  - Given MAJORITY of VOTES_CAST without abstentions, when the tally is 3–2–2, then carried (needed 3, base 5); 3–3–1 is a tie, not carried.
  - Given TWO_THIRDS of ELIGIBLE_PRESENT with E = 7, when for = 5, then carried (needed 5); for = 4 is not.
  - Given UNANIMITY of VOTES_CAST and 0–0–3, then not carried (B = 0).
  - Given a written consent with 5 eligible, the quorum rule needing 4 and 5 consents, then carried; with 3 eligible (quorum 4), refused.
  - Given a type draft with `FRACTION 0/3`, when it is submitted, then 422 `RANGE` at `voting/meeting/threshold`.
  - `secretBallot` defaults to NEVER, and a type without `voting` reads the defaults.
- **Tests:**
  - unit (`PassRulesTest`, `VotingPolicyChecksTest`);
  - property (`PassRulesProperties`: monotonic in for and against; UNANIMITY ⇒ TWO_THIRDS ⇒ MAJORITY on the same base; `abstentionsInBase` never makes something pass; 1 ≤ needed ≤ max(B, k));
  - fuzz (`VotingPolicyFuzz`: JSON → checks → evaluate on fuzzed tallies; seed inputs under `…/VotingPolicyFuzzInputs`; nightly entry);
  - integration (`ForumTypeVotingPolicyIT`: maker-checker, pinned per meeting);
  - matrix `p5-e05-type-voting.yaml`;
  - PIT target list gains `PassRules`.

### T1b — Property tests from jqwik to Kotest property (M)
- **Goal:** every property test runs on Kotest property (`io.kotest:kotest-property`, added in T1) from JUnit 5, and jqwik leaves the repository (owner, 2026-12-20, L7: jqwik 1.10+'s maintainer asks AI coding agents not to use it).
- **Files:**
  - the 28 test files that imported `net.jqwik` (listed in `log/T01b.md`), plus `testsupport/PropertyArbs.kt` for the shared generators Kotest lacks (a subset, any UTF-16 string);
  - `gradle/libs.versions.toml`, `backend/build.gradle.kts`, the backend lockfile, `build-logic` (`-PjqwikTries`), `nightly.yml`, `renovate.json`;
  - `docs/dependencies.md`, ADR-0008 (amendment), `TESTING_STRATEGY.md` and the docs that name jqwik as the tool.
- **Acceptance:**
  - `grep -r net.jqwik backend/src` finds nothing, and jqwik is in no build file or lockfile.
  - Each test keeps its class and method name, its properties, the shape and ranges of its generators, its fixed examples, and its explicit count of tries. A test without one uses `PropertyRuns.iterations`, so the nightly's 100,000 applies.
  - Every converted class passes. PIT's `targetTests` still name the same classes.
- **Tests:** the converted classes themselves.

### T2 — "Stays but does not vote" (M)
- **Goal:** the third per-item state (ADR-0062/0064 amendments), ready for votes.
- **Files:**
  - `meeting/V11__stay_no_vote.sql` (intent, ruling and state values);
  - the declaration service and rules;
  - `Recusals.notVoting`; `QuorumSnapshotPresence.notVoting` (left out of the canonical form when false);
  - the live presence builder; `DecisionRules.voters` excludes NOT_VOTING (a manual decision cannot name them);
  - the minutes template tag `item.notVoting` ("present for the discussion; did not vote").
- **Acceptance:**
  - Given `director2@` declares with intent STAY_NO_VOTE, then the state is AWAITING_RULING and papers are withheld.
  - When the chair rules STAY_NO_VOTE, then the state is NOT_VOTING and item 5's papers are readable again.
  - Given `recusedCount` false and NOT_VOTING `director2@` present, then item 5's quorum counts one fewer.
  - Naming them as dissenting in a manual decision answers 422 `NOT_VOTING_NAMED`.
  - Every stored Phase 4 snapshot re-hashes to its stored SHA-256.
- **Tests:**
  - unit and state-machine (every allowed and forbidden declaration transition with the new values);
  - property (`QuorumProperties` extended: a not-voting seat never adds to an item's quorum; adding NOT_VOTING never widens paper access beyond TAKING_PART);
  - integration (`DeclarationStayNoVoteIT`, `QuorumSnapshotHashCompatIT`);
  - the leak suite unchanged and green;
  - matrix rows for the ruling.

### T3 — Votes in the meeting, open ballots (L)
- **Goal:** prepare, open, cast, close (result stored), cancel, on behalf; eligibility; step-up; one ballot per seat.
- **Files:**
  - `voting/V1__votes.sql` (`voting_vote`, `voting_ballot`, `voting_reminder`, triggers, grants, RLS);
  - `voting/internal/*` (store, rules, eligibility from `MeetingAttendance` and `Recusals`, service, controller);
  - the `OpenVotes` port (minutes) and `ItemVotes` port (meeting) implemented;
  - the `DeclarationChanged` listener (cancel if the declarant voted);
  - the `MeetingChanged` CANCELLED listener;
  - events; audit; `GET /me/votes` (meeting kind);
  - the leak registry gains `VOTES` and the module `com.memo.voting`.
- **Acceptance:**
  - Given the BRC meeting IN_PROGRESS with item 5 in progress, when `secretary@` prepares and opens a vote, then six eligible members may vote and `director@` (recused) gets 404 on the vote.
  - When `director3@` casts FOR without a fresh step-up, then the step-up problem comes back; with one, 200, and a repeat with the same key replays.
  - A second ballot with a new key answers 409 `ALREADY_VOTED`; the alternate of an absent member votes for that seat once.
  - When the secretary closes at 4–1–1, then the vote is CLOSED with CARRIED, base 5, needed 3, and `vote.closed` is audited with no ballot choice in any audit row.
  - Given `director4@` voted and then declares an interest, the vote is CANCELLED with that reason and secretaries are notified.
  - Recording a decision by hand on item 5 while the vote is open answers 409 `VOTE_OPEN`.
- **Tests:**
  - unit (`VoteRulesTest`, `EligibilityTest`);
  - state-machine (`VoteStateMachineTest`: every allowed and forbidden transition of design §1.4);
  - integration (`VotesIT`, `VoteIntegrityConcurrencyIT`: 50 parallel casts, double submit, an alternate and their member arriving, a close racing casts);
  - cross-tenant (`VotingCrossTenantIT`);
  - matrix `p5-e05-votes.yaml` (recused and not-voting columns, endpoint-coverage meta-test);
  - the leak suite (VOTES probes, canary motion text).

### T4 — Results into the decision; casting vote (L)
- **Goal:** closing writes a locked decision entry (ADR-0065 amendment); ties go to the chair where the type says so.
- **Files:**
  - `minutes/V9__electronic_votes.sql`;
  - `minutes/VoteDecisions.kt` (published, system actor, the same validation as `DecisionRecorder`);
  - the snapshot at close with the override reason; the correction lock (`VOTE_RESULT`);
  - the AWAITING_CASTING_VOTE path;
  - `DecisionEntryRef.voteMode` ELECTRONIC (E08's register reads it);
  - minutes template tags (`item.vote.*`);
  - notifications VOTE_RESULT and BALLOT_RECORDED_FOR_YOU.
- **Acceptance:**
  - Given an open ballot closed 4–1–1 with "Approve with conditions", then the decision is APPROVED_WITH_CONDITIONS with counts, `director2@` named dissenting, `director5@` abstaining, took no part = `director@`, and a quorum snapshot.
  - A correction changing the outcome answers 409 `VOTE_RESULT`; a correction adding a dissent reason succeeds.
  - Given not carried with REJECT, then the decision is REJECTED; with NO_DECISION, then no decision is written and another vote may be prepared.
  - Given `tie: CHAIR_CASTING` and 3–3, when the secretary closes, then the state is AWAITING_CASTING_VOTE; the chair casts FOR with step-up, and then the vote is CARRIED and the decision written.
  - Given the item not quorate at close and the override allowed, close with a reason marks the decision "to be ratified".
- **Tests:**
  - unit (the mapping from result to decision);
  - property (`VoteDecisionProperties`: random rosters × recusals × not-voting × ballots through the service with a reference model; the decision never names a recused or not-voting person, and the counts equal the model);
  - integration (`VoteDecisionIT`, `CastingVoteIT`; `ForumEscalationIT` extended: memo → item → vote → resolution number → memo resumes);
  - matrix rows; state-machine rows for the casting state.

### T5 — Secret ballot (L)
- **Goal:** ADR-0076's sealed ballot. Counts only; no link outside the sealed column; cleared at close or cancel.
- **Files:**
  - `voting/internal/BallotSeal.kt` (per-vote key via `KeyProvider`, AES-GCM with AAD, unwrap, decrypt and count, clear);
  - the secret path in cast, close and cancel;
  - the idempotency fingerprint without the choice; responses without the choice;
  - the open-time warning (fewer than 3 eligible);
  - the policy gate (`secretBallot` ALLOWED); on-behalf refused.
- **Acceptance:**
  - Given a type with `secretBallot` NEVER, when a vote is prepared with `secret: true`, then 422 `SECRET_NOT_ALLOWED`.
  - Given a secret vote with 6 ballots, at no time before close does any response (officers included) or any column other than `sealed_choice` hold a choice.
  - When it closes, the counts are right, every `sealed_choice` and the `wrapped_key` are NULL, and `vote.secret_key_destroyed` is audited.
  - A tampered `sealed_choice` makes the close fail with a security event and leaves the vote OPEN.
  - Cancelling clears without decrypting.
  - On behalf answers 409 `SECRET_BALLOT`.
  - The resulting decision names nobody.
- **Tests:**
  - unit (`BallotSealTest`: AAD binding, ciphertext copied to another seat fails);
  - integration (`SecretBallotPrivacyIT`, the Phase-5 special test: scans every table of the voting, minutes, audit, system and notification modules, the captured logs, events and idempotency rows for any (user, choice) relation after close, and every API response during the vote);
  - property (the secret tally equals the model);
  - matrix rows.

### T6 — Circulations: the meeting side (L)
- **Goal:** a meeting of kind CIRCULATION (ADR-0060 amendment) that the rest of the app ignores where it should.
- **Files:**
  - `meeting/V12__circulations.sql` (kind, form, counter series, kind-aware checks);
  - the published `Circulations` (create through the existing endpoint with `kind`, circulate, withdraw, end);
  - the number series `C{n}`;
  - guards in invitations, iCal, RSVP and meeting reminders, attendance, live quorum and forecast, "Now: item n", minutes creation at HELD, the release at end with `final_at`, and attendance analytics (`codegraph callers MeetingKind`, `MeetingStatus`);
  - `MEETING_NUMBER` renders `C3`;
  - the minutes template block `circulars`, if L6 is yes.
- **Acceptance:**
  - Given a BRC circulation with 2 items, when it is circulated, then revision 1 is published, members get the declaration prompt, no invitation or iCal is sent, and it is labelled `BRC C1/2026` while the next ordinary meeting stays `BRC 4/2026`.
  - Revising it answers 409 `CIRCULATED`.
  - When it ends, then no minutes row exists, its resolutions are numbered in agenda order with `C1`, released to their memos, and final, and the meeting is CLOSED.
  - Attendance analytics exclude it.
  - Withdrawing it cancels it and returns its submissions to the tray.
- **Tests:**
  - integration, one test per guard (`CirculationGuardsIT`), `CirculationLifecycleIT`;
  - state-machine (the circulation's diagram, design §1.4);
  - cross-tenant;
  - matrix rows; the leak suite (the circulation page as MEETING).

### T7 — Circulation votes, forms, the sweep (L)
- **Goal:** circular resolutions, approvals and written consents with deadlines, reminders and a quorum of votes.
- **Files:**
  - circulate opens one vote per decision item (`NO_MOTION`, `NOT_QUORATE_ELIGIBLE`);
  - eligibility in office, no alternates;
  - forms and choices (written consent: FOR and AGAINST only);
  - the auto-close when all eligible have voted;
  - `voting-circulation-sweep` (deadline, reminders, end);
  - NO_QUORUM and NO_DECISION → DEFERRED next meeting;
  - `/me/votes` with circulations;
  - notifications VOTE_TO_CAST, VOTE_REMINDER and VOTE_RESULT; `remind-voters`.
- **Acceptance:**
  - Given a BOD circular resolution to 7 eligible members with a 3-day deadline and the circular rule MAJORITY of ELIGIBLE_IN_OFFICE, when 4 vote FOR and the deadline passes, then the sweep closes it CARRIED, the circulation ends, and the resolution is numbered.
  - With 2 ballots and the quorum of votes at a majority, the result is NO_QUORUM and the item is DEFERRED to the next meeting.
  - Given a written consent to 5, when one answers "do not consent", then it stays open until all have answered or the deadline, and ends NOT_CARRIED.
  - When the 7th eligible member votes, the vote closes at once.
  - Closing it by hand answers 409 `CLOSES_BY_ITSELF`.
  - A reminder is sent once per person, 24 h before the deadline.
  - A ballot after the deadline but before the sweep answers 409 `VOTE_NOT_OPEN`.
- **Tests:**
  - integration (`CircularVotesIT`, `CirculationSweepIT` with a clock: idempotent re-runs, one transaction per vote, the tenant context);
  - property (circular quorum of votes);
  - matrix rows; leak probes for `/me/votes` and notifications.

### T8 — Web: secretary and administrator screens (L) — after the owner's board review
- **Goal:** boards B1, B2, B5 and B6 as approved, and B7's ruling and recording controls.
- **Files:**
  - `web/src/features/voting/*` (vote panel, circulation create and track);
  - the committee type's Voting tab in `features/forum-types`;
  - the decision panel's locked block in `features/decisions`;
  - messages in en and ar (`ar.json` by hand, then `pnpm --filter web i18n`).
- **Acceptance:** each board's states as drawn. While the vote is open the panel reads `GET /votes/{v}` with `refetchInterval: useLiveInterval(5_000, meetingId)` (E07 T4: at once on a `meeting.votes` hint while live, every 5 s otherwise), and stops when it closes.
- **Tests:**
  - component (Vitest: every state of B2 and B5; the rule sentence of B1);
  - axe;
  - e2e `web/e2e/smoke/voting/T08-secretary.spec.ts` (prepare, open, close with a seeded ballot, result, locked decision; a circulation circulated and tracked);
  - visual baselines.

### T9 — Web: member screens (L) — after the owner's board review
- **Goal:** boards B3 and B4, and B7's declare sheet.
- **Files:**
  - the vote card on the meeting page;
  - "Votes waiting for you" on Home and My meetings;
  - the circulation page;
  - the step-up dialog reused;
  - a secret ballot's request body has one shape whatever the choice: the choice's name and `pad` are 16 characters together (FOR with 13, AGAINST or ABSTAIN with 9), else the server answers 422 `pad` `SHAPE` (review of PR #407, SR6);
  - the vote card's and "Votes waiting for you"'s polls through `useLiveInterval` (E07 T4: `meeting.votes` and `user.notifications` refetch them);
  - en and ar.
- **Acceptance:** a member votes For in the meeting with a step-up and sees "You voted For"; a secret ballot shows "Your vote is recorded…"; a recused member sees no card; a circular is voted from Home, and the deadline is shown in the user's time zone.
- **Tests:**
  - component (every state of B3 and B4);
  - axe;
  - e2e `web/e2e/smoke/voting/T09-member.spec.ts`;
  - a keyboard-only path in the spec;
  - visual baselines.

### T10 — Close (M)
- **Goal:** the epic is ready for the lane's PR.
- **Work:**
  - **volumes:** the generator gains votes and circulations; `EXPLAIN` for `/me/votes`, the meeting's votes and the sweep; the budgets of design §7 in `VotingPerformanceIT`;
  - **demo seed:**
    - in the BRC meeting: an open-ballot vote carried with a dissent, a secret ballot, and `director2@` staying but not voting on one item;
    - a BOD circular resolution with a deadline, one written consent and one approval;
  - **journeys:** `voting-meeting.spec.ts` and `voting-circular.spec.ts`;
  - a manual keyboard and screen-reader pass over B3 and B4;
  - **docs:** runbook `docs/runbooks/voting.md` (pass rules, secret-ballot limits, a stuck sweep, a cancelled vote after a recusal); ASVS rows; ADR-0076 and its amendments accepted;
  - the epic's demo notes in `log/T10.md`.
- **Tests:** the journeys; the full backend suite and the lane's e2e specs before the lane's PR (working rules).

**What runs in parallel:** nothing inside the lane (one branch). T1–T7 need no board review and can start now. While T8–T9 wait for the owner, E07's plan can be written.
