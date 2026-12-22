---
status: accepted
date: 2026-12-21
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); the lead and the owner decided the open questions in `phase-5-board-governance/epic-05-voting-approvals/log/plan.md` and the review of PR #407; the owner accepted E05's boards as recommended (2026-12-21); proposed 2026-12-20, accepted at the close of E05 (T10, 2026-12-21), as built below
---

# 0076 — Voting: one vote engine for meetings and circulations, pass rules on the committee type, a sealed secret ballot, results written into the decision

## Context and problem statement
Phase 4 records decisions by hand: the secretary types the counts and names (ADR-0065). Phase 5 E05 needs four things on top of that:
- electronic votes in the meeting, approvals between meetings, written consents and circular resolutions with deadlines;
- pass rules per committee type;
- "stays but does not vote";
- an optional secret ballot (overview Q4: built, off by default).

Results must be locked, audited and written into the decision, with step-up before voting and one vote per person. Overview risk R3 is that a secret ballot conflicts with an audit that records who did what. Research: `epic-05-voting-approvals/research.md §2–§4`.

## Decision drivers
- The record is append-only and the audit complete (AGENTS §3.3). A secret ballot must still be secret from that audit.
- One recusal rule across every surface (ADR-0062).
- Configuration over code (AGENTS §3.5): the pass rule is committee-type policy, under maker-checker (ADR-0056).
- Company law: majority of votes cast, abstentions not counted (Robert's Rules); a conflicted director is not counted (model articles art 14); written decisions need every eligible director and a quorum (art 8, art 18, DGCL §141(f)); circulars pass by a majority of directors entitled to vote (Companies Act 2013 s.175).
- No new library; fewer moving parts on-prem (AGENTS §7).

## Considered options
**A. Where between-meeting votes live:** (1) a meeting of kind CIRCULATION (chosen); (2) a circular aggregate of the voting module's own.
**B. The secret ballot:** (1) anonymous ballot rows; (2) per-choice counters; (3) the choice sealed under a per-vote key in the "who voted" row, decrypted only at close, then destroyed (chosen); (4) cryptographic voting.
**C. A ballot once cast:** (1) final (chosen, open question L2 in the epic's `log/plan.md`); (2) changeable until close for open ballots.

## Decision outcome
Chosen options A1, B3 and C1.

### Votes
- **A vote** (`voting_vote`) is one motion on one agenda item. It holds:
  - the motion text (0–4,000 characters, fixed once open; its SHA-256 is audited);
  - the outcome if carried (one of the pinned type version's outcomes);
  - what happens if not carried: REJECT, which writes REJECTED, or NO_DECISION, which writes nothing so another motion may follow;
  - the conditions and valid-until of the outcome;
  - `secret` (allowed only where the type permits; off by default);
  - the rule, copied from the pinned type version when the vote opens.
- **States:** PREPARED → OPEN → CLOSED, with AWAITING_CASTING_VOTE between OPEN and CLOSED on a tie when the type gives the chair a casting vote. PREPARED, OPEN and AWAITING_CASTING_VOTE → CANCELLED, with a reason. At most one vote per item is not CLOSED or CANCELLED. Guarded updates on (state, version).
- **Kinds:**
  - **MEETING:** the secretary opens and closes it while the meeting is IN_PROGRESS.
  - **CIRCULATION:** opened when the circulation is circulated; closed by the system at the deadline, or as soon as every eligible seat has voted. Never closed early by hand.
- **Forms:**
  - MOTION (in meetings), CIRCULAR_RESOLUTION and APPROVAL (between meetings) share the engine;
  - WRITTEN_CONSENT is fixed: the choices are "consent" and "do not consent", and it passes only with every eligible seat consenting and those seats forming a quorum.
- **Eligibility, checked when a ballot is cast:**
  - the seat is a voting seat in office;
  - its holder is not recused (ADR-0062) and not "stays but does not vote" from the item;
  - **in a meeting:** the person is present and has not stepped out of the item. An alternate votes for an absent member's seat (ADR-0064) and never for a recused member;
  - **in a circulation:** members in office; no alternates.
- **One ballot per seat and per person:** primary key (vote, seat) and unique (vote, user), with an `Idempotency-Key`. A ballot is final.
- **Choices:** FOR, AGAINST, ABSTAIN.
- **On-behalf ballots:** the secretary may record an open ballot on a member's behalf (show of hands, phone, email, paper), with a step-up, audited, and the member is told. This is never allowed for a secret ballot.
- **Step-up:** casting a ballot needs a fresh second factor within the approval window (`security.stepup.approval.minutes`, ADR-0036), unless the committee type's `stepUpToVote` is off (default on).
- **No running counts** are shown for any vote until it closes. Officers see who has voted and who has not; others see "n of m have voted".

### Pass rules (committee-type policy, `voting`, ADR-0056 amended)
- **A rule:**
  - `threshold`: MAJORITY (more than half), TWO_THIRDS (at least ⌈2B/3⌉), UNANIMITY, FRACTION n/d (at least ⌈B·n/d⌉, with 0 < n/d ≤ 1), or COUNT k (n-of-m);
  - `base` B: VOTES_CAST, ELIGIBLE_PRESENT or ELIGIBLE_IN_OFFICE;
  - `abstentionsInBase` (default false);
  - `tie`: NOT_CARRIED (default) or CHAIR_CASTING.
  - A **tie** is a result not carried with as many FOR as AGAINST (at least one), and one vote short of the votes needed (FOR + 1 ≥ needed), so that one casting vote can decide it; FOR then carries. Equal votes that one more FOR could not carry (two thirds of a base with many abstaining, say) are not a tie: the vote closes NOT_CARRIED. (Amended in the review of PR #407.)
- **Carried** when FOR ≥ max(1, needed(B)). B = 0 is never carried.
- **The eligible base at close** is the eligible seats at close plus every seat that voted.
- **Circulars** add a `quorumOfVotes` (ballots returned, abstentions included, against the eligible in office). If it is not met, the result is NO_QUORUM.
- **Defaults:**
  - meetings: majority of votes cast, abstentions not counted;
  - circulars: majority of the eligible in office (s.175);
  - written consent off;
  - secret ballot `NEVER`.
- **One pure evaluator,** `PassRules.evaluate(rule, tally, base)`, lives in the forum module next to `Quorum`. It answers the needed number, carried or not, a tie, and the reasons. Property tests and nightly Jazzer cover it.

### The secret ballot
- At open, a random 256-bit key is made for the vote and wrapped by the KEK (`KeyProvider`, ADR-0028); the AAD names the tenant and the vote. As built (T5): a Tink AES-256-GCM keyset kept only encrypted under the KEK (`TinkProtoKeysetFormat`, as the files' keysets), never cached.
- Each ballot row records who voted (seat, person, time) and holds the choice **sealed**: AES-256-GCM under the vote key, with a random nonce and an AAD naming the tenant, the vote and the seat. The plain `choice` column stays NULL. As built (T5): the choice is sealed as one byte, so every choice seals to the same 29 bytes; a database trigger stores a secret vote's ballot only sealed. Double voting stays impossible through the "who voted" keys (one ballot per seat and per person), which need no choice.
- **At close,** in one transaction:
  - the key is unwrapped;
  - every sealed choice is decrypted and counted (the count must equal the number of ballot rows, or the close fails as a security event);
  - the counts are written;
  - **the sealed choices and the wrapped key are set to NULL** (the sealed choices in one statement, so they change together and in no order a choice could set).
  - A tie waiting for the chair's casting vote is counted, and cleared, the same way when it ties.
  - A cancelled secret vote clears them without decrypting.
  - If a sealed choice does not open, the close fails and rolls back (the vote stays open) and a security event is raised (an error log, a metric, an audit entry in its own transaction); the officer cancels and votes again.
- Nothing decrypts a sealed choice before close. No endpoint shows a voter their secret choice.
- The idempotency fingerprint of a secret ballot covers the vote only, not the choice. The audit, events, logs and notifications never carry any ballot's choice, open or secret.
- The result shows counts only. With fewer than three eligible seats the secretary is warned at open that the counts may reveal each choice.
- **What it does not protect against,** stated in the runbook (`docs/runbooks/voting.md`) and the threat model: someone holding **database backups taken before the close, or WAL or not-yet-vacuumed row versions from before it, together with the KEK** can recover who voted how; so can a modified server, or one whose memory is read while it counts. The ballot is secret from every user, administrator, auditor, the audit log and a database reader without the KEK. The KEK moves to an HSM in Phase 7, which narrows the first case to someone who can also use the HSM.

### Into the decision (ADR-0065 amended)
- Closing a vote takes the item's quorum snapshot (meetings; ADR-0064, with the override path when the type allows it) and writes the decision entry in the same transaction:
  - the outcome comes from the result;
  - `vote_mode` is ELECTRONIC, with `vote_id` and the counts;
  - for an open ballot, `dissent` names every AGAINST voter (reasons may be added later) and `abstentions` names every ABSTAIN voter; a secret ballot names no one;
  - "took no part" is derived as before.
- A decision from a vote is **locked**: a correction may change the text, the conditions, valid-until and dissent reasons, never the outcome kind (409 `VOTE_RESULT`) or the vote fields. The secretary cannot record a decision by hand on an item while a vote on it is open (409 `VOTE_OPEN`).
- **Circulations:**
  - a NO_QUORUM result, or not carried with NO_DECISION, writes DEFERRED to the next meeting, so the submission goes back to the tray;
  - decisions are released and numbered when the circulation ends (the minutes-release job, in agenda order) and are final at once, since a circulation has no minutes;
  - the next meeting's minutes list the circular resolutions since the last meeting (open question L6).

### Circulations (ADR-0060 amended)
- A meeting of kind CIRCULATION with a form, an agenda built in the usual builder, and a deadline of 1–30 days (`ends_at`).
- **Circulate** publishes revision 1, which pins the papers and sends the declaration prompt, and opens one vote per decision item in one transaction. It is refused (409 `NOT_QUORATE_ELIGIBLE`) when the eligible members could not form a quorum under the type's rule.
- No revisions after circulation: withdraw and start again.
- No invitations, RSVPs, attendance register, live quorum, minutes or attendance analytics.
- Its own number series per committee and year, labelled `{code} C{n}/{year}`.

### "Stays but does not vote" (ADR-0062 and ADR-0064 amended)
- A declaration's intent and the chair's ruling gain STAY_NO_VOTE, and the declaration state gains NOT_VOTING.
- A NOT_VOTING member keeps the papers and the discussion but cannot vote. For the item's quorum they count as a recused member does (`recusedCount`).
- The minutes say "present for the discussion; did not vote".
- If a person who has already voted on an open vote becomes recused or NOT_VOTING, that vote is cancelled. The secretary is told to open it again. This holds for secret ballots, whose choices cannot be removed one by one.

### As built (E05, 2026-12-21)
The decision stands. What the build settled or changed (details in E05's `design.md` "as built" notes, `log/T01.md`–`log/T10.md` and `log/review-407.md`):
- **Owner's and lead's answers:** a ballot is final once cast, open or secret, after a confirmation step (L2); property tests use Kotest property, not jqwik (L7); ending a meeting with a vote open or waiting for the casting vote is refused (409 `VOTE_OPEN`), and a vote still prepared when its meeting ends is cancelled (`MEETING_ENDED`).
- **Eligibility:** two more reasons, `NO_SEAT` (a guest, a reader) and `SEAT_TAKEN` (an alternate whose holder is there). A member not voting on the item reads the vote and is refused a ballot (`NOT_ELIGIBLE` `NOT_VOTING`); only the recused get 404. A declaration waiting for the chair's ruling also cancels a vote its declarant voted on.
- **The casting vote:** the chair if eligible for the item, else the vice-chair on the same terms, always with a fresh second factor; with nobody eligible, the tie closes NOT_CARRIED. The casting vote is stored beside the counts, never added to them. A tie is only ever one vote short (amended in the review of PR #407, above).
- **One lock order** for every change to a vote (review of PR #407): the items' submissions, the meeting row, then the votes in id order; a meeting's ballot holds its vote `FOR SHARE`. A declaration in flight and a ballot in flight never both go ahead, nor a vote opened and a decision recorded by hand, nor a vote and the meeting's end.
- **The secret ballot (T5, and the review of PR #407):** a Tink AES-256-GCM keyset per vote, kept only encrypted under the KEK; each choice sealed as one byte, so every seal is 29 bytes; a trigger stores a secret vote's ballot only sealed. The request carries a `pad` that is never stored, hashed or logged, and on a secret ballot the choice and the pad are 16 characters together (422 `pad` `SHAPE` otherwise, SR6), so every ballot body has one length; a secret ballot's answer has one length too. Seals that do not open: the counter `memo.voting.ballot_seal.broken` counts every failed close, and the error log line and the audit entry `vote.ballot_seal_broken` are written the first time for that vote only (the sweep retries a due circulation vote every minute; E05 T10).
- **Circulations (T6, T7):** the secretaries prepare one motion per item of a draft; circulating opens them and is refused with 409 `NO_MOTION` or `NOT_QUORATE_ELIGIBLE`, and re-checks each motion's validity against the day it goes out; a secret motion fewer than three may vote on goes out with the warning `FEW_VOTERS`. The electorate is the seats in office held by their holders. A vote closes when every seat that may vote has voted (in the last ballot's transaction, under a savepoint, so a failed close never takes the ballot down) or at the deadline (`voting-circulation-sweep`, every minute per tenant); never by hand (409 `CLOSES_BY_ITSELF`), and never cancelled alone (withdraw the circulation; the members are told). The system is recorded as closing it. A result that decides nothing records DEFERRED only where the type has a DEFERRED outcome that is not a resolution. Reminders: `reminderHours` before the deadline, once per vote and person, and "Remind now" at most once an hour (409 `REMINDED_RECENTLY`), never to the recused.
- **Live progress (E07):** vote hints `meeting.votes` carry `{meetingId}` only; an open vote's card polls every 5 s only while the live stream is down.
- **Measured:** see E05 `design.md` §7 and `log/T10.md`.
- **The runbook:** `docs/runbooks/voting.md` (pass rules, the secret ballot's limit, the sweep, a broken seal, a vote cancelled by a declaration).

### Consequences
- **Good:**
  - one engine for four kinds;
  - a circular reuses every Phase 4 guarantee (papers, recusal, numbers, the memo's release);
  - the pass rule is reviewed policy, not the secretary's arithmetic;
  - the secret ballot holds against the bank's own administrators and DBAs during and after the vote, with no new library.
- **Bad:**
  - meeting-only features must each skip CIRCULATION, which is a guard list with a test per guard;
  - a secret ballot cannot be recounted after close (the counts are the server's), and a late recusal cancels the whole vote;
  - no running tally, which some portals show.
- **Follow-ups:**
  - E07 pushes vote progress live (polling every 5 s until then; done, ADR-0079);
  - India's "one-third may require a meeting" for circulars;
  - weighted votes (shareholder meetings) are out of scope.

### Confirmation
- Property tests (Kotest property, ADR-0008) over pass rules × tallies × recusal:
  - monotonic in FOR and AGAINST;
  - a stricter threshold carried implies a weaker one carried;
  - recused and not-voting seats are never counted, and their ballots are refused;
  - the tally equals a reference model, secret or open.
- Jazzer target `VotingPolicyFuzz` (nightly): the policy reader and the evaluator never throw except as refusals.
- `SecretBallotPrivacyIT` (Phase-5 special test):
  - after close, no row, audit detail, event, log line, idempotency row or notification relates a person to a choice;
  - during the vote, no API response (officers included) and no database column readable without the KEK does.
- `VoteIntegrityConcurrencyIT`: parallel and repeated casts give one ballot per seat; closing races casting.
- State-machine tests for every allowed and forbidden transition; matrix `p5-e05-votes.yaml` with recused and not-voting columns; the recusal leak suite gains VOTES.
- As built: `PassRulesTest` and `PassRulesProperties`, `VotingPolicyChecksTest`, `VoteStateMachineTest`, `EligibilityTest`, `BallotSealTest`, `VoteOutcomesTest`; `VotesIT`, `VoteDecisionIT`, `VoteDecisionProperties`, `CastingVoteIT`, `SecretBallotIT`, `VoteLockOrderIT` (each race both ways), `CircularVotesIT`, `CirculationSweepIT`, `VotingCrossTenantIT`; matrix files `p5-e05-votes.yaml`, `p5-e05-circulations.yaml`, `p5-e05-declarations.yaml`, `p5-e05-type-voting.yaml`; e2e `web/e2e/smoke/voting/`.

## Pros and cons of the options
- **A1:** + every Phase 4 guarantee reused, one recusal rule; − guards across the meeting, minutes and analytics modules. **A2:** + a clean lifecycle; − duplicated papers, recusal and decisions, and a second recusal path.
- **B1:** − linked through `xmin`. **B2:** − linked by observation during the vote; no recount. **B3:** + no plaintext link, ever; − no recount after close; backups before close plus the KEK can recover it. **B4:** + verifiable; − new library, key ceremonies, UX.
- **C1:** + simple, append-only, the only choice for secret ballots; − a misclick needs a cancelled and reopened vote. **C2:** + matches Admincontrol; − a mutable record, and different behaviour for open and secret ballots.

## More information
- Research: `docs/plan/phase-5-board-governance/epic-05-voting-approvals/research.md` (sources accessed 2026-12-20).
- Related: ADR-0028 (keys), ADR-0036 (approval step-up window), ADR-0056 (committee types), ADR-0057 and ADR-0064 (quorum), ADR-0060 (meetings), ADR-0062 (recusal), ADR-0065 (decisions).
