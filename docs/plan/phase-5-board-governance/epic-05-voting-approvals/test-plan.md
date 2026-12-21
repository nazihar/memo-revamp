# E05 Voting and approvals — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13`.
> - **Phase-5 special test** (`§12`): vote integrity and secret-ballot privacy.
> - **Overview §5:** state-machine tests for votes; property tests over pass rules × votes × recusal; the recusal leak suite over the new surfaces; Jazzer nightly on the vote-rule evaluator.
> - **CI stages:** PR (unit, short property runs, integration, matrix, leak suite, smoke e2e); nightly (Jazzer, PIT, long property runs, browsers, visual).
> - Per the Phase 5 working rules, the lane runs its changed tests while building and the full suite before its PR.

## Risks covered
- Double votes.
- A recused or not-voting person voting or counted.
- A wrong pass-rule result.
- A result changed after close.
- A secret choice linked to its voter anywhere.
- A circular left open or closed early.
- A recused member reading a motion.
- A meeting-only feature acting on a circulation.

## Seed
- **The Phase 4 seed:**
  - the BRC (7 voting members, 3 independent, a vice-chair, `secretary@`, an alternate);
  - `director@` recused from item 5;
  - the override committee type.
- **Added by E05:**
  - the BRC type's `voting` policy with `secretBallot` ALLOWED and `tie` CHAIR_CASTING;
  - `director2@` NOT_VOTING on item 7;
  - a BOD (Board of Directors) circulation with 7 eligible members.
- **Canaries:** `CANARY-MOTION-…` in motion texts, checked in every response, notification, email and audit detail seen by recused readers.

## Tests per slice
| Task | Layer | Tests |
|---|---|---|
| T1 | Unit | `PassRulesTest` (every threshold × base × abstentions, ties, B = 0, the written-consent quorum); `VotingPolicyChecksTest` (ranges, defaults, presets) |
| T1 | Property | `PassRulesProperties`: monotonic in for and against; stricter-carried implies weaker-carried; abstentions in the base never make something pass; 1 ≤ needed ≤ max(B, k). 1,000 tries in PR, 100,000 nightly |
| T1 | Fuzz | `VotingPolicyFuzz` (Jazzer, 5 min nightly; stored inputs replay in PR): policy JSON → checks → `evaluate` on fuzzed tallies never throws except as refusals, and needed and carried stay in their invariants |
| T1 | Mutation | PIT on `PassRules` and `VotingPolicy` checks (nightly) |
| T1 | Integration, matrix | `ForumTypeVotingPolicyIT` (maker-checker, pinned version); `p5-e05-type-voting.yaml` |
| T2 | State machine | Declarations: every allowed and forbidden transition with STAY_NO_VOTE and NOT_VOTING |
| T2 | Property | `QuorumProperties`: a not-voting seat never adds to an item's quorum (with `recusedCount` false); paper access with NOT_VOTING ⊆ with TAKING_PART |
| T2 | Integration | `DeclarationStayNoVoteIT`; `QuorumSnapshotHashCompatIT` (every Phase 4 snapshot re-hashes unchanged) |
| T3 | Unit, state machine | `EligibilityTest` (each NOT_ELIGIBLE reason); `VoteStateMachineTest`: every transition of design §1.4, allowed and forbidden, with its code |
| T3 | Concurrency | `VoteIntegrityConcurrencyIT`: 50 parallel casts on one vote; the same key twice; two keys; an alternate and their arriving member; a close racing 10 casts. Exactly one ballot per seat, and the result equals the committed ballots |
| T3 | Integration | `VotesIT` (prepare → open → cast → close → cancel; step-up refused and accepted; the `DeclarationChanged` cancel; `VOTE_OPEN` on a manual decision) |
| T3 | Authorisation | `p5-e05-votes.yaml`: every endpoint × secretary, chair, eligible member, alternate, recused, not voting, observer, `forums.manage`, `forum.read`, outsider; the endpoint-coverage meta-test |
| T3 | Recusal leak | `PaperSurfaceRegistry` gains VOTES (vote, meeting votes, `/me/votes`, notifications); `RecusalLeakIT` runs the recused member and their alternate over it; canary motion absent |
| T3 | Cross-tenant | `VotingCrossTenantIT` (both tables; joins through ids) |
| T4 | Property | `VoteDecisionProperties` (100 tries in PR): random rosters × recusals × not-voting × presence × ballots through the services against a reference model. The decision's counts equal the model; dissent and abstentions name exactly the open ballot's AGAINST and ABSTAIN voters; nobody recused or not voting is ever counted or named |
| T4 | Integration | `VoteDecisionIT` (REJECT, NO_DECISION, override "to be ratified", the correction lock `VOTE_RESULT`); `CastingVoteIT`; `ForumEscalationIT` extended through a vote |
| T5 | Unit | `BallotSealTest` (round trip; the AAD binds tenant, vote and seat; a copied ciphertext fails; tamper fails) |
| T5 | **Special** | `SecretBallotPrivacyIT`: during the vote, every API response for every role, events, audit rows, logs (captured appender), idempotency rows and notifications hold no choice; after close, a scan of every column of every table of the voting, minutes, audit, system and notification modules finds no row relating a user id to a choice, `sealed_choice` and `wrapped_key` are NULL, and the counts are right |
| T5 | Integration | The close fails safely on a tampered seal (the vote stays OPEN, a security event); cancel clears without decrypting; on behalf refused |
| T6 | Integration | `CirculationLifecycleIT` (circulate, end, release, numbers `C{n}`, final, CLOSED; withdraw returns submissions); `CirculationGuardsIT`: one test per guard listed in design §2 |
| T6 | State machine | The circulation diagram: every allowed and forbidden transition |
| T7 | Integration | `CircularVotesIT` (forms, written consent, quorum of votes, auto-close on the last ballot, `CLOSES_BY_ITSELF`, after-deadline refusal); `CirculationSweepIT` with a fixed clock (idempotent re-run, one transaction per vote, the tenant context required, reminders once) |
| T8, T9 | Component, a11y | Vitest for every board state; axe on each screen; RTL snapshot in Arabic |
| T8, T9 | E2E | `e2e/smoke/voting/T08-secretary.spec.ts`, `e2e/smoke/voting/T09-member.spec.ts` (keyboard-only path included) |
| T10 | Performance | `VotingPerformanceIT` against design §7 on generated volumes; `EXPLAIN` reviewed for `/me/votes`, the meeting's votes and the sweep |
| T10 | Journeys | `voting-meeting.spec.ts` (open ballot, secret ballot, result in the decision and minutes); `voting-circular.spec.ts` (circulate → vote from Home → deadline → resolution number). Run on CI and against dev at the lane's merge |
| T10 | Manual | Keyboard and screen reader (NVDA) over B3 and B4; result in `log/T10.md` |
