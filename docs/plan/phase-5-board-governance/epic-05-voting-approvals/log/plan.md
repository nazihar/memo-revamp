# E05 plan — notes (2026-12-20)

## What I decided (under the delegated gate; the lead may overturn any)
- **One vote engine** for four kinds. MEETING votes are opened and closed by the secretary. CIRCULATION votes come in three forms: circular resolution, approval and written consent.
- **The pass rule is committee-type policy** (`voting`, maker-checker):
  - a threshold (majority, two-thirds, unanimity, fraction, n-of-m), a base (votes cast, eligible present, eligible in office), whether abstentions are in the base, and the tie rule;
  - circulars add a quorum of votes;
  - written consent is fixed at unanimity of the eligible, who must form a quorum.
  - **Defaults:** meetings, majority of votes cast without abstentions; circulars, majority of the eligible in office; secret ballot NEVER; step-up on.
  - The evaluator lives in `forum` beside `Quorum`.
- **The secret ballot (option S3):** the choice is sealed under a per-vote key wrapped by the KEK, decrypted only at close, then the sealed choices and the key are cleared. No choice ever goes into audit, events, logs, notifications or the idempotency fingerprint. No running counts for any vote until close.
- **"Stays but does not vote"** is a declaration intent and a ruling, with the state NOT_VOTING. The member keeps the papers, does not vote, and counts for quorum like a recused member. If a voter becomes recused or NOT_VOTING mid-vote, the vote is cancelled. That is the only safe answer for secret ballots.
- **Results write the decision** in the close transaction, locked against outcome corrections. A manual decision is refused while a vote is open.
- **Between-meeting votes have no alternates;** circulars close only by deadline or when everyone has voted; on-behalf ballots are for open ballots only, with the recorder's step-up.
- **Polling** every 5 s on an open vote (E07 replaces it). No new dependency.
- **Migrations:** `forum/V10__voting_policy.sql`, `meeting/V11__stay_no_vote.sql`, `meeting/V12__circulations.sql`, `minutes/V9__electronic_votes.sql` and `voting/V1__votes.sql`. The forum and meeting numbers may collide with the E03 (print policy) and E06 (signing policy) lanes; renumber at merge.

## Open questions for the lead (each with my recommendation)
- **L1 — Where between-meeting votes live.**
  - (a) A circulation is a meeting of kind CIRCULATION, reusing agenda, papers, recusal, decisions, numbering and release. This amends ADR-0060 and needs guards in the meeting, minutes and analytics modules.
  - (b) A circular aggregate of the voting module's own. This duplicates papers, recusal and decisions, and creates a second recusal path.
  - **Recommend (a).** T1–T5 do not depend on it, so building can start either way.
- **L2 (owner-facing) — Can a ballot be changed before close?**
  - (a) Final once cast.
  - (b) Changeable until close for open ballots only (Admincontrol allows it).
  - **Recommend (a):** append-only, the same for secret ballots, and a confirmation step. A misclick costs a cancelled and reopened vote.
- **L3 — The chair's casting vote** (model articles art 13).
  - (a) A type setting, default off, adding the AWAITING_CASTING_VOTE state.
  - (b) Not in E05: a tie is not carried.
  - **Recommend (a).**
- **L4 — The secret-ballot storage:** S3 (sealed, then cleared) against S1 (anonymous rows, linkable by `xmin`) and S2 (counters, linkable by observation). **Recommend S3.** It states openly that backups taken before close, together with the KEK, can recover the link; the KEK moves to an HSM in Phase 7.
- **L5 — Circulation numbering.**
  - (a) A separate series per committee and year, `BRC C1/2026`.
  - (b) The same series as meetings, which makes the board's meeting numbers skip.
  - **Recommend (a).**
- **L6 — Noting circular resolutions at the next meeting** (India s.175(2); also good practice).
  - (a) A `circulars` block in the minutes template listing them, built in T6.
  - (b) Later.
  - **Recommend (a):** small, and the minutes record them.
- **L7 — jqwik's "Anti-AI Usage Clause"** (research §1). jqwik 1.10 asks AI agents not to use it, and a secondary source reports that 1.10.0 printed a hidden instruction telling agents to delete tests. The licence is still EPL-2.0.
  - (a) Keep jqwik and tell the owner.
  - (b) Move property tests to Kotest property, which is a new dependency.
  - **Recommend (a) for E05,** writing property tests as the repo does, and raising (b) with the owner as a repo-wide decision. **This needs the owner's view;** I have not hidden the clause.

## For the owner's board review (Q1)
Design §9 describes boards B1–B6. T8 and T9 wait for that review. L2 shows up on B3 and B4 (the confirmation step and its wording).

## The lead's decisions (2026-12-20, delegated gate)
- L1, L3, L4, L5, L6 are decided as recommended: a circulation is a meeting of kind CIRCULATION; the chair's casting vote is a committee-type setting, off by default; the secret ballot uses S3 (sealed per vote, cleared at close, with the backup limit stated); circulations have their own series per committee and year; a `circulars` block in the minutes template (T6).
- **L2 (asked of the owner):** the plan proceeds on "final once cast" until the owner answers; T3 builds that.
- **L7 (asked of the owner):** jqwik 1.10+'s maintainer asks AI coding agents not to use it. Until the owner decides, builders write **no new jqwik tests** and don't change existing ones; T1 builds the evaluator, its example tests and the Jazzer target, and leaves the property tests marked "after the owner's L7 decision".
- **T2's three choices (accepted 2026-12-20):**
  - the web controls to choose and rule STAY_NO_VOTE come with the boards (T8 and T9), and are on the board list in design §9 (B7);
  - TAKING_PART → NOT_VOTING needs no ruling (it only narrows);
  - ASK_CHAIR ↔ STAY_NO_VOTE while AWAITING_RULING answers `WRONG_STATE`.

## The owner's answers (2026-12-20)
- **L2 (a):** a ballot is final once cast (append-only, the same for secret ballots, with a confirmation step). T3 builds that.
- **L7 (a), with Kotest:** property tests move from jqwik to Kotest's property testing (`io.kotest:kotest-property`, Apache-2.0), run from JUnit 5. T1 adds the dependency and writes `PassRulesProperties` with it; the existing 28 jqwik files are converted in T1b, and jqwik is removed after that.

## The lead's decisions on T3 (2026-12-20)
- **Ending a meeting with a vote still open is refused** with 409 `VOTE_OPEN`, the same answer a decision by hand gets. T4 builds it, with a test.
- T3's other deviations stand as built: the `NOT_ELIGIBLE` reasons `NO_SEAT` and `SEAT_TAKEN`; a member not voting reads the vote; a cast takes a share lock on the vote row.

## The lead's decision on T4 (2026-12-20)
- **A vote still PREPARED when its meeting ends is cancelled,** as when the meeting is cancelled: the reason (`cancel_kind`) is MEETING_ENDED ("meeting ended"), it is audited (`vote.cancelled`), and it is tested (`VoteDecisionIT`). T5 builds it first.

## The lead's decision on T5 (2026-12-21)
- **The ballot body's length (option (a)):** `BallotRequest` gains an optional `pad`, a string the server ignores and never stores, hashes or logs, at most 16 characters (longer: 422 `pad` `LENGTH`). T9's client pads every ballot body to the same length.
- **Every ballot response for a secret vote has the same length whatever the choice** (checked by a test).
- The contract and the client are regenerated; both are tested. T6 builds it first.

## The lead's decisions on T6 (2026-12-21)
- **The chair's agreement:** circulating keeps the chair's agreement to revision 1, as for any agenda. The owner is told and may change it later.
- **Withdrawing:** a circulation withdrawn after it went out notifies the members it was sent to (a new notice kind, CIRCULATION_WITHDRAWN, in English and Arabic, ids and codes only) and is audited. T7 builds it.
