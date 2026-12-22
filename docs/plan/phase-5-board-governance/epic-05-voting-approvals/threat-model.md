# E05 Voting and approvals — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over E05's flows. ASVS 5.0 IDs are chapter-level, as in `docs/security/asvs-checklist.md`. It builds on the E04–E06 threat models of Phase 4 and ADR-0028, 0036, 0062 and 0065. Overview risk R3 (the secret ballot against the audit) is I1–I6.

## Data flows
1. **The secretary prepares, opens, closes or cancels a vote** on an item. Close takes the quorum snapshot and writes the decision entry.
2. **A member casts a ballot** after step-up; an open ballot stores the choice, a secret one stores it sealed.
3. **The secretary records an open ballot on a member's behalf.**
4. **The secretary creates and circulates a circulation.** The sweep closes its votes at the deadline and the release job numbers and releases its decisions.
5. **A declaration or ruling changes** during an open vote.
6. **An administrator edits the voting policy,** and a second approves it.

## STRIDE
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | Someone votes as a director (an unlocked laptop, a shared session) | 2 | Step-up within the approval window (ADR-0036), on by default per type; the ballot records the session's step-up time; the member is told of every ballot recorded for them | V6, V7 |
| S2 | A secretary invents a show-of-hands ballot | 3 | Open ballots only; the recorder's step-up; `how` and a note; both names audited; the member notified at once; policy `onBehalf` can turn it off | V8, V16 |
| S3 | A forged casting vote | 1 | Only the chair, eligible for the item, with a step-up; audited | V6, V8 |
| T1 | **Double voting:** a double click, two devices, an alternate and their member, a replay | 2, 3 | Primary key (vote, seat), unique (vote, user), `Idempotency-Key`, the eligibility check in the inserting transaction; `VoteIntegrityConcurrencyIT` | V2 |
| T2 | A result is changed after close (the outcome edited, a dissenter dropped) | 1 | Result columns set once (trigger); the decision entry locked to the vote (409 `VOTE_RESULT`); entries append-only; the audit holds the counts and the eligible-set hash | V16, V2 |
| T3 | A recused or not-voting member votes, or is counted | 2, 5 | Eligibility from the one recusal rule at cast time; a later recusal of a voter cancels the vote; the property tests; the leak suite | V8 |
| T4 | The secretary closes early to catch a favourable moment, or keeps a circular open | 1, 4 | Circulars close only at the deadline or when everyone has voted (409 `CLOSES_BY_ITSELF`); meeting votes close in the room, with the progress shown to all present; every open and close audited with time | V16 |
| T5 | A policy change makes a failed motion pass | 6 | The rule is copied into the vote at open; policy under maker-checker; the decision shows the rule's sentence | V8 |
| T6 | A malformed policy JSON or a tally crashes or skews the evaluator | 6, 1 | Validated with field problems; a pure evaluator; property tests; Jazzer `VotingPolicyFuzz` nightly; PIT | V1, V2 |
| R1 | A director denies voting, or how | 2 | Open: the ballot row with the step-up time and audit. Secret: who voted is audited, how is not, by design; stated in the policy screen | V16 |
| I1 | **The secret choice is linked to the voter in the database** | 2 | Sealed under a per-vote key wrapped by the KEK; no plaintext choice column; cleared with the key at close; nothing decrypts before close | V11, V14 |
| I2 | **The audit, events or logs link the voter to the choice** | 2, 3 | No choice in any audit detail, event, log line or metric, for any ballot; `BallotCast` carries no user and no choice; a test scans the audit and captured logs | V14, V16 |
| I3 | **The idempotency row reveals the choice** (SHA-256 over a body with 3 possible choices) | 2 | A secret ballot's fingerprint covers the vote id only; the stored result is "cast" | V11 |
| I4 | **Counts during the vote let an observer link** the next ballot to a choice | 2 | No running counts for any vote until close, officers included; only "n of m have voted" | V8 |
| I5 | **A small electorate or unanimity reveals choices** | 1 | Inherent; the secretary is warned at open when fewer than 3 may vote; the policy screen says so | V8 |
| I6 | Backups, WAL or not-yet-vacuumed row versions from before close plus the KEK recover the link; a modified server records it | 2 | Out of reach of users, administrators and DB readers; the KEK goes to the HSM in Phase 7; the runbook (`docs/runbooks/voting.md`) and policy screen state the limit. T5's side-channel review is in `log/T05.md` | V11 |
| I7 | A recused member learns the motion or result through a vote surface (card, `/me/votes`, notifications, polling) | 1, 2, 4 | 404 on every vote of their item; VOTES in the leak suite with canary motion text; notifications skip them | V8, V14 |
| I8 | Email subjects or notifications carry the motion | 4 | Subjects take no parameters; bodies name the committee and deadline only | V14 |
| D1 | Polling by a full board, or a flood of casts | 2 | ETag and 304; per-person rate limit; budgets in design §7 | V2 |
| D2 | A sweep failure leaves circulars open past their deadline | 4 | Per-vote transactions; retries; the overdue-open-votes metric alerts; the ballot endpoint refuses after the deadline anyway (409 `VOTE_NOT_OPEN` once `deadline_at` has passed) | V2 |
| E1 | A member reaches officer endpoints (open, close, names of who voted) | 1 | Relationship checks per endpoint; the matrix with an endpoint-coverage meta-test | V8 |

## Residual risks (stated to the owner)
- A secret ballot cannot be recounted after close; the counts are the server's (as in every portal researched).
- I6 holds until the KEK is in an HSM (Phase 7).
- The independent review (overview Q2) includes voting.

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built, with the two reviews' changes (`log/review-407.md`, `log/review-voting2.md`).
- **PR #407:** one lock order for every vote change and decision (CR1, CR7–CR9; `VoteLockOrderIT`); a secret ballot's body has a fixed shape (SR6; `SecretBallotIT`), so its size says nothing of the choice (I3, I4); a FEW_VOTERS warning for a secret motion with fewer than three seats (SR3); "Remind now" leaves out the secretary's recused items (SR4).
- **Part two:** the recused chair does not preside over the item (S9; `PresenterRuleTest`, `PresenterIT`); only those who may vote now are told a vote opened (S5; `VotesIT`); the load overlay's JMX left the install folder, with a guard in the on-prem smoke (L1); `SessionSeeding` is under the seeding-facade rule (L2); the presenter's screen never shows a secret choice large (L3).
- **I1–I4 of the part-two security review:** settled there; I1 accepted as the review says.
- The residual risks above are unchanged. The independent review is carried (overview Q2 (b)); the voting area is in `docs/security/pen-test-scope.md` (Phase 5).
