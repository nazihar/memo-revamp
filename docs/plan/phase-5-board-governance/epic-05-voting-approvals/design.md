# E05 Voting and approvals — design

> Step 3 of `AGENTS.md §5`. Decisions: ADR-0076, which amends ADR-0056, 0060, 0062, 0064 and 0065. Builds on Phase 4 E03–E06: meetings, declarations, attendance, quorum snapshots and decisions. Real-time push is E07; E05 polls.

## 1. Domain model

### 1.1 Vote
- **Fields:**
  - `kind` MEETING or CIRCULATION;
  - `form` MOTION, CIRCULAR_RESOLUTION, APPROVAL or WRITTEN_CONSENT;
  - the item (`meeting_id`, `item_id`) and `forum_id`;
  - the motion: `motion_text` (0–4,000 characters; required for an outcome marked `resolution`), `carried_outcome` (a kind among the pinned type version's outcomes), `conditions` (0–20) and `valid_until`;
  - `not_carried`: REJECT or NO_DECISION. REJECT is allowed only if the type has REJECTED;
  - `secret`;
  - `rule`: the pass rule copied from the pinned type version when the vote opens;
  - `deadline_at`: circulations only;
  - the result: `result` CARRIED, NOT_CARRIED or NO_QUORUM; `votes_for`, `votes_against`, `votes_abstain`; `base`; `needed`; `eligible` (the seat ids at close); `casting` (FOR or AGAINST); `decision_id`;
  - for secret ballots, `wrapped_key` and `kek_id`, cleared at close or cancel;
  - `version`.
- **Invariants:**
  - at most one vote per item in PREPARED, OPEN or AWAITING_CASTING_VOTE (a partial unique index);
  - the motion changes only in PREPARED;
  - the result is set once, at CLOSED;
  - `secret` only if the policy allows it, and never with on-behalf ballots;
  - `wrapped_key` is set exactly while a secret vote is OPEN (as built in T5: it is cleared when the ballots are counted, at close or on a tie waiting for the casting vote, and on cancel).
- **Ballot,** one row per seat: `seat_member_id` (the forum member row), `user_id` (the person who cast it, which may be an alternate), `for_user_id` (the absent member an alternate stands for), `choice` (open ballots) or `sealed_choice` (secret ballots, cleared at close), `cast_at`, `how` (IN_APP, SHOW_OF_HANDS, PHONE, EMAIL or PAPER) and `recorded_by` (on behalf).
  - Primary key (tenant, vote, seat); unique (tenant, vote, user).
  - Never deleted; the only update is clearing `sealed_choice`.

### 1.2 Who may vote (eligibility at cast time)
| | MEETING | CIRCULATION |
|---|---|---|
| Seat | voting seat in office on the meeting's date | voting seat in office today |
| Person | the seat holder present (in person or remote) and not stepped out of the item; or the alternate counted for an absent holder (ADR-0064) | the seat holder only (no alternates) |
| Excluded | recused or NOT_VOTING on the item or its parent, and the alternate of such a member | the same |

**The base at close:** the eligible seats at close (present ones for a meeting, in office for a circulation) plus every seat that voted. A ballot cast while eligible stands if the person leaves. A person who becomes recused or NOT_VOTING after voting cancels the vote (ADR-0076).

### 1.3 Pass rules (`PassRules.evaluate`, pure, `forum` module)
- **The input:**
  - the rule `{threshold, base, abstentionsInBase, tie}` with the threshold MAJORITY, TWO_THIRDS, UNANIMITY, FRACTION{n,d} or COUNT{k};
  - the tally (for, against, abstain) and the eligible count E;
  - for circulars, `quorumOfVotes` {MAJORITY, FRACTION or COUNT; minimum}.
- **The base B:**
  - VOTES_CAST: for + against, plus abstain if `abstentionsInBase`;
  - ELIGIBLE_PRESENT or ELIGIBLE_IN_OFFICE: E.
- **needed:**
  - MAJORITY: ⌊B/2⌋+1;
  - TWO_THIRDS: ⌈2B/3⌉;
  - UNANIMITY: B;
  - FRACTION: ⌈B·n/d⌉;
  - COUNT: k.
  - Then max(needed, 1).
- **Carried** when `for ≥ needed` and B ≥ 1.
- **Tie:** not carried and for = against, **with at least one vote for** (built in T1: B = 0 or 0–0 is never a tie, so the chair never decides a motion nobody supported). With CHAIR_CASTING, and the chair eligible for the item, the vote goes to AWAITING_CASTING_VOTE instead of CLOSED. A NO_QUORUM result is never a tie.
- **Circulars:** ballots (for + against + abstain) below the quorum of votes over E gives NO_QUORUM. The ballots needed are max(minimum, the quorum threshold of E), the threshold being the quorum's own (MAJORITY, FRACTION or COUNT).
- **WRITTEN_CONSENT:** carried when for = E, E ≥ 1, and the eligible seats would be quorate under the type's quorum rule (`Quorum.evaluate` with all eligible present). `PassRules.consentQuorate` answers the quorum part alone, for the check before circulating (T7). A consent has no abstentions.
- **The result** (`PassResult`, built in T1): `outcome` (CARRIED, NOT_CARRIED, NO_QUORUM), `base`, `needed`, `tie`, `quorumOfVotes` (the ballots a circulation needed) and `reasons` (NO_BASE, BELOW_NEEDED, TIE, NO_QUORUM_OF_VOTES, NOT_UNANIMOUS, NOT_QUORATE; empty exactly when carried). Counts that cannot be (negative, more ballots than eligible) are refused with `IllegalArgumentException`.
- **The plain-language echo,** as for quorum: "Carried when more than half of the votes cast are For; abstentions are not counted."

**The policy** (`forum_type_version.voting`, `VotingPolicy`, built in T1). Field problems are under `voting/…`:

| Field | Default | Check |
|---|---|---|
| `meeting` (a rule: `threshold {kind, numerator, denominator, count}`, `base`, `abstentionsInBase`, `tie`) | majority of the votes cast, abstentions out, tie not carried | FRACTION 1/10 to 1/1 (`voting/meeting/threshold` RANGE); COUNT 1–100 (`…/threshold/count` RANGE) |
| `circular` (a rule, for circular resolutions and approvals) | majority of the eligible in office | as above; never ELIGIBLE_PRESENT and never CHAIR_CASTING (`voting/circular/base` or `/tie` NOT_FOR_CIRCULARS) |
| `quorumOfVotes {threshold, minimum}` | a majority of the eligible in office, at least 1 | threshold as the quorum's; minimum 1–100 |
| `circularResolutions`, `approvals` | allowed | — |
| `writtenConsent` | off (the Board preset: on) | — |
| `deadlineDays`, `maxDeadlineDays` | 7, 30 | 1–30, and the default ≤ the longest |
| `reminderHours` | 24 | 1–168, or 0 (off) |
| `stepUpToVote`, `onBehalf` | on | — |
| `secretBallot` | NEVER | NEVER or ALLOWED |

The presets use the defaults, except that the Board preset allows written consent (model articles art 8, DGCL §141(f)). The rule's worked example for B1 comes from `POST /api/v1/forums/voting-preview` (`{rule, tally, eligible, quorumOfVotes?}` → the result; `forum.types.manage` or `forum.types.approve`; nothing saved), like the quorum's preview, so the screen never re-implements the evaluator.

### 1.4 State machines

```mermaid
stateDiagram-v2
  [*] --> PREPARED: prepare (secretary) / circulation drafted
  PREPARED --> PREPARED: edit motion (If-Match)
  PREPARED --> OPEN: open (meeting IN_PROGRESS) / circulate
  PREPARED --> CANCELLED: cancel / withdraw circulation
  OPEN --> CLOSED: close (secretary; meeting) / deadline or all eligible voted (system; circulation)
  OPEN --> AWAITING_CASTING_VOTE: close on a tie with CHAIR_CASTING
  AWAITING_CASTING_VOTE --> CLOSED: chair casts
  OPEN --> CANCELLED: cancel (reason) / a voter becomes recused / meeting or circulation cancelled
  AWAITING_CASTING_VOTE --> CANCELLED: cancel
  CLOSED --> [*]
  CANCELLED --> [*]
```

**Forbidden transitions, with their codes:**
- cast when not OPEN: 409 `VOTE_NOT_OPEN`;
- a second ballot for a seat or person: 409 `ALREADY_VOTED` (a repeat with the same key replays);
- not eligible: 403 `NOT_ELIGIBLE` with a reason (NOT_VOTING, NOT_PRESENT, STEPPED_OUT, NON_VOTING_SEAT, and as built NO_SEAT and SEAT_TAKEN; the recused get 404);
- open a MEETING vote when the meeting is not IN_PROGRESS: 409 `WRONG_STATE`;
- open on a decided item: 409 `DECIDED`;
- a second vote on the item: 409 `VOTE_OPEN`;
- open when the item is not quorate: 409 `NOT_QUORATE`, unless the type allows the override (then a warning);
- edit the motion after PREPARED: 409 `VOTE_NOT_PREPARED`;
- close a CIRCULATION vote by hand: 409 `CLOSES_BY_ITSELF`;
- a casting vote by anyone but the chair: 403.

**Circulation meeting (ADR-0060 amended):**

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> SCHEDULED: circulate (publishes revision 1, opens votes)
  DRAFT --> CANCELLED
  SCHEDULED --> HELD: last vote closed (system)
  SCHEDULED --> CANCELLED: withdraw (reason; votes cancelled)
  HELD --> CLOSED: minutes-release numbered and released every decision (system)
```

### 1.5 ERD

```mermaid
erDiagram
  meeting ||--o{ meeting_agenda_item : has
  meeting_agenda_item ||--o{ voting_vote : "motions on"
  voting_vote ||--o{ voting_ballot : "one per seat"
  voting_vote |o--o| minutes_decision : "writes (decision_id)"
  minutes_decision ||--|{ minutes_decision_entry : entries
  minutes_decision_entry }o--o| voting_vote : "vote_id"
  forum_type_version ||--o{ voting_vote : "rule copied at open"
  forum_member ||--o{ voting_ballot : "seat"
```

The tables of other modules are referred to by id only (ADR-0006/0007).

**Declarations: "stays but does not vote" (T2, as built; ADR-0062 and ADR-0064 amended):**

```mermaid
stateDiagram-v2
  [*] --> RECUSED: declare LEAVE
  [*] --> AWAITING_RULING: declare ASK_CHAIR or STAY_NO_VOTE
  RECUSED --> AWAITING_RULING: intent ASK_CHAIR or STAY_NO_VOTE
  AWAITING_RULING --> RECUSED: intent LEAVE / ruling LEAVE
  AWAITING_RULING --> TAKING_PART: ruling TAKE_PART
  AWAITING_RULING --> NOT_VOTING: ruling STAY_NO_VOTE
  TAKING_PART --> NOT_VOTING: intent STAY_NO_VOTE (no ruling: it only narrows) / ruling STAY_NO_VOTE
  TAKING_PART --> RECUSED: intent LEAVE / ruling LEAVE
  NOT_VOTING --> RECUSED: intent LEAVE / ruling LEAVE
  NOT_VOTING --> TAKING_PART: ruling TAKE_PART
  RECUSED --> TAKING_PART: ruling TAKE_PART
  RECUSED --> NOT_VOTING: ruling STAY_NO_VOTE
  RECUSED --> WITHDRAWN: withdraw
  AWAITING_RULING --> WITHDRAWN: withdraw
  TAKING_PART --> WITHDRAWN: withdraw
  NOT_VOTING --> WITHDRAWN: withdraw
```

- **Anything else is 409 `WRONG_STATE`:** a ruling to the state the declaration is in, any change to WITHDRAWN, and an intent that does not move it (ASK_CHAIR or STAY_NO_VOTE while AWAITING_RULING, ASK_CHAIR from TAKING_PART or NOT_VOTING). To change "ask the chair" into "stay without a vote" while waiting, the declarant leaves and asks again, or the chair rules it. The database guard (`meeting_declaration_guard`, V11) allows exactly these pairs; `DeclarationStayNoVoteIT` checks every pair against `DeclarationRules`.
- **Papers:** NOT_VOTING is not effective (`DeclarationState.effective` is still RECUSED or AWAITING_RULING), so the papers are as for TAKING_PART. Awaiting the ruling they are withheld, as for ASK_CHAIR.
- **`Recusals.notVoting(item)`:** the NOT_VOTING declarants on the item or its parent and the alternates standing in for them, minus anyone recused from it (recusal wins). `notVotingOfMeeting` gives it per item for the forecast.
- **Quorum:** `QuorumPresence.notVoting` counts exactly as `recused` does: only with the rule's `recusedCount`. The live builder does not let an alternate stand in for a not-voting holder on that item. The forecast's `declared` counts recused and not-voting people together. Live and snapshot seats carry `notVoting` in the API. `QuorumSnapshotPresence.notVoting` is in the canonical form only when true, so Phase 4 snapshots re-hash unchanged (`QuorumSnapshotHashCompatIT`, golden rows in `golden/quorum/phase4-snapshots.json`).
- **Carry-over to a later meeting:** a NOT_VOTING declaration carries as intent STAY_NO_VOTE, so it waits for that meeting's chair (AWAITING_RULING), as a TAKING_PART one does with ASK_CHAIR.
- **Decisions and minutes:** `DecisionRules.voters` leaves NOT_VOTING seats out of the counts; naming one as dissenting or abstaining is 422 `NOT_VOTING_NAMED`. The declarations sentence reads "… and stayed for the discussion but did not vote."; the item tag `item.notVoting` reads "Ms S. Ali: present for the discussion; did not vote." from the decision's snapshot. `DeclarationChanged` gains `notVoting` (for T3's vote cancellation).
- **Web (T2):** the new states and outcomes are shown wherever declarations are listed (register, officers' list, member line, notifications), with their Arabic. The controls to choose STAY_NO_VOTE or to rule it wait for the board screens (T8, T9); the ruling dialog offers LEAVE and TAKE_PART for a NOT_VOTING declaration.

**Votes in the meeting, open ballots (T3, as built):**
- **Where it lives:** `voting/V1__votes.sql` (`voting_vote`, `voting_ballot`, `voting_reminder`), the `com.memo.voting` module (store, rules, eligibility, services, three controllers), and two published types in `meeting`: `ItemVoters.now(meeting, item)` (the item's electorate from `LiveQuorum`, exactly as `GET …/quorum?itemId=` evaluates it) and the `ItemVotes` port. `minutes` has the `OpenVotes` port. The module comes after `search` in the module order (its migrations run there).
- **Eligibility** (`Eligibility`, pure): recused first, then NOT_VOTING (T2), then the seat the person fills now for the item: the holder, or the alternate the live quorum counts for an absent holder (`forUserId` is that holder). Two reasons beyond §1.4's list: `NO_SEAT` (no seat held or stood in for: a guest, a reader) and `SEAT_TAKEN` (an alternate whose seat its holder fills). A recused person gets 404, never `NOT_ELIGIBLE` (threat I7).
- **Who reads a vote:** anyone who sees its item in full and is not recused from it (`VoteScenes`). A member **not voting** on the item reads it (board B3 shows them "not voting") and is refused a ballot with `NOT_ELIGIBLE` `NOT_VOTING`; §4's "Recused / not voting → 404" holds for the recused only. Officers (`MeetingView.officer`: the secretaries, `forums.manage` and the chair) see who has voted and who may not vote now and why (`progress.voters`, `progress.excluded`, board B2); members see the count only.
- **Ballots:** final once cast (L2). Eligibility is decided in the inserting transaction from the live register; the keys (seat, person) decide a race (`ALREADY_VOTED`, never a 500). The step-up is ADR-0036's approval window (`APPROVAL_STEP_UP_MINUTES`, 30 by default) when `stepUpToVote`, and always for a ballot recorded on behalf; the ballot keeps `step_up_at`. A ballot recorded on behalf keeps the recorder and an optional note (≤ 500, audited as its hash); `how` must not be IN_APP (422 `how:FORMAT`) and nobody records their own (422 `userId:SELF`).
- **Locks:** a cast holds the vote row `FOR SHARE`, a close or cancel `FOR UPDATE` (§7 said "no lock while casting"): casts do not wait for one another, but a close waits for the casts in flight and a cast after it reads CLOSED, so a result counts exactly the committed ballots (`VoteIntegrityConcurrencyIT`).
- **Close in T3:** no body yet, always CLOSED with the tie flag stored; the casting vote (AWAITING_CASTING_VOTE), `overrideReason`, `returnMinutesToDraft` and writing the decision are T4. The base is §1.2's: the eligible seats now (or in office for ELIGIBLE_IN_OFFICE) plus every seat that voted.
- **Secret ballots** were refused in T3 and T4; T5 builds them (below, "The secret ballot (T5, as built)").
- **Cancellation:** BY_OFFICER (reason 1–500, only its hash audited), VOTER_DECLARED (in the declaring transaction, when the declarant or their alternate voted on the item or a sub-item of it; the secretaries not recused get `VOTE_CANCELLED_BY_RECUSAL`), MEETING_CANCELLED (every active vote) and, as decided on T4, MEETING_ENDED (a vote still prepared when its meeting ends; T5). The vote keeps `cancel_kind` and, for a declaration, `cancelled_for` (the declarant, shown to officers only). Its ballots stay and count for nothing; the item may have a new vote.
- **Polling:** `GET /votes/{v}` answers a weak `ETag` of what the viewer sees and 304 to a matching `If-None-Match`; writes take the vote's `version` (from the body) in `If-Match`, and their answers carry it as the ETag.
- **`GET /me/votes` (meeting kind):** the OPEN votes of meetings in progress in the viewer's audience where they may cast now, by opening then id, with an opaque cursor; T6 puts circulations first by deadline.
- **What else refuses:** recording a decision by hand (and a consent section) on an item with an open vote, and removing an item with an active vote from the agenda, answer 409 `VOTE_OPEN`. Ending a meeting with a vote open is refused from T4; a vote still prepared at the end is cancelled (MEETING_ENDED, T5).

**Results into the decision, and the casting vote (T4, as built; ADR-0065 amended):**
- **Where it lives:** `minutes/V9__electronic_votes.sql` (the entry gains `vote_id`, `secret_ballot` and `casting`; `vote_mode` adds ELECTRONIC; a trigger refuses a correction that changes a vote's result), `search/V6__electronic_votes.sql` (the search copy's `vote_mode` check), `voting/V1` edited in place (lane-local, never applied anywhere: `snapshot_id`, the tally set once). The published `minutes.VoteDecisions` writes the decision; in `voting`, `VoteOutcomes` (pure: the tally, who gives the casting vote, what a result decides, the decision's people), `VoteResults` (closes a vote into its decision) and `CastingVotes`.
- **Close:** `POST /votes/{v}/close` takes an optional body `{overrideReason, returnMinutesToDraft}`. Lock order: the meeting row, then the vote row `FOR UPDATE` (as the meeting-cancel listener); since the review of PR #407 the item's submission before both (see "Lock order"). The result decides the motion's carried outcome when CARRIED, REJECTED when NOT_CARRIED and the motion says REJECT, and nothing otherwise (NO_DECISION: no snapshot, no decision, another motion may be prepared). When it decides something, the item's quorum snapshot is taken at close with the override reason (409 `NOT_QUORATE` without one; `OVERRIDE_NOT_ALLOWED` where the type does not allow it; with it the decision is to be ratified), and `VoteDecisions.record` writes the decision in the same transaction; the vote keeps `snapshot_id` and `decision_id`. As changed in T5: an item not quorate at close needs the override reason before anything is counted, whatever the result (409 `NOT_QUORATE`, then `OVERRIDE_NOT_ALLOWED`), so a refused close never tells the officer how the vote stands; a NO_DECISION result still takes no snapshot.
- **The decision:** ELECTRONIC with `vote_id`, the motion's wording (its conditions and validity only when carried), the counts; for an open ballot those voting AGAINST named as dissenting (no reason yet) and those abstaining as abstaining; a secret ballot (T5) names nobody (`secret_ballot`). "Took no part" is the snapshot's (recused and stepped out) less anyone who voted. The same checks as a decision by hand (window, outcome against the pinned version, `DECIDED`) except presence: a ballot cast while eligible stands; naming someone recused or not voting is still 422. Audited as `minutes.decision.recorded` with `source: VOTE` and the vote's id (`source: HAND` for the rest).
- **Corrections:** a correction of a vote's decision must keep its outcome, ELECTRONIC, the counts, the people named, the time and the snapshot (no recheck, no override, the same ratification): otherwise 409 `VOTE_RESULT`. The wording, conditions, validity and the reasons for dissent may change. The V9 trigger refuses the same in the database, and a decision by hand claiming ELECTRONIC is 422 `voteMode` `VOTE_MODE`. The web's decision form keeps an electronic decision's mode and counts (T8 shows the locked block).
- **Tie with CHAIR_CASTING:** when the rule's tie is CHAIR_CASTING and someone may give the casting vote, close moves the vote to AWAITING_CASTING_VOTE, keeps the tally and takes the snapshot then (with the override reason given at close). Who gives it: the chair, if eligible for the item now (present, not recused or not voting), else the vice-chair on the same terms; nobody → the tie closes NOT_CARRIED at once. `POST /votes/{v}/casting {choice}` (operation `castCastingVote`): the vote read as for a ballot (404 to the recused), 409 `WRONG_STATE` unless waiting, 412 on the version, 403 `NOT_CHAIR` for anyone else, 422 `choice` `FORMAT` for ABSTAIN, always a fresh second factor. FOR carries (a tie is only ever one vote short: as changed in the review of PR #407, equal votes one casting vote could not carry close NOT_CARRIED), AGAINST does not; the casting vote is stored beside the counts on the vote and the entry (`casting`), never added to them. The officer may cancel a waiting vote. `GET /votes/{v}` shows a waiting vote's `tie` (the counts and `chairId`) and `me.casting` to the one who gives it.
- **Minutes template:** `item.vote.method` ("Decided by electronic vote." / "…, by secret ballot.") and `item.vote.casting` ("The votes being equal, the chair gave a casting vote for/against the motion."); counts show for any vote but consensus.
- **Notifications:** `VOTE_RESULT` (workflow, in-app) to the committee's seats in office but the recused and the one who closed it; `BALLOT_RECORDED_FOR_YOU` (workflow, with email) to the member a secretary recorded a ballot for, at once, saying how (never the choice).
- **Ending the meeting** with a vote OPEN or AWAITING_CASTING_VOTE is refused with 409 `VOTE_OPEN` (the lead's decision on T3), through `ItemVotes.openIn(meeting)`. A vote still PREPARED is cancelled with the end (the lead's decision on T4, built in T5): `cancel_kind` MEETING_ENDED, audited `vote.cancelled`, by the `MeetingChanged` ENDED listener as for CANCELLED.
- **Audit:** `vote.closed` gains the decision's id; `vote.awaiting_casting_vote` (the tally) and `vote.casting_cast` (the choice: the casting vote is minuted) are new.

**The secret ballot (T5, as built; ADR-0076 option S3):**
- **Where it lives:** `voting/internal/BallotSeal.kt` (the cryptography: `BallotSeal`, `WrappedKey`, `SealedBallot`, `BallotSealBrokenException`) and `SecretBallots.kt` (`SecretBallots`, the seal's life in a vote, and `BallotSealAlarm`, the security event). `voting/V1` edited in place again (lane-local): the key exists exactly while a secret vote is OPEN, and a BEFORE INSERT trigger `voting_ballot_sealed` stores a secret vote's ballot only sealed (no `choice`, 29 bytes, IN_APP) and an open vote's only with its choice.
- **The key:** at open, a Tink AES-256-GCM keyset (no key-id prefix) generated for the vote and kept only encrypted under the KEK (`KeyProvider`, ADR-0028) with `memo/voting/key/v1/<tenant>/<vote>` as associated data, with its `kek_id`. Unwrapped for each cast and at close, never cached.
- **A ballot:** the choice as one byte (so every choice seals to 29 bytes: 12-byte nonce, 1 byte, 16-byte tag) under a random nonce, with `memo/voting/ballot/v1/<tenant>/<vote>/<seat>` as associated data, in `sealed_choice`; `choice` stays NULL. The row keeps who voted (seat, person, time, step-up), as for an open ballot. The answer is `{cast: true, choice: null, castAt}` whatever the choice.
- **Idempotency:** a secret ballot's fingerprint is the person and the vote (`<vote>\nsecret`), never the body, so its stored hash is not one of the three a reader could compute per voter; a repeat of the key replays "cast" whatever its body (an open ballot's repeat with another body is still 422).
- **The close** (and a tie waiting for the casting vote) opens every seal (`SecretBallots.counts`, the only place that decrypts), returns the counts alone, then clears every `sealed_choice` in one statement and the key with the vote row's update, in the closing transaction, audited `vote.secret_key_destroyed` (`sealedCleared`, `counted: true`, `kekId`). A cancel (by the officer, a voter declaring, the meeting cancelled or ended) clears them without opening them (`counted: false`). The key is gone once the ballots are counted, so AWAITING_CASTING_VOTE has none.
- **A seal that does not open** (changed, copied to another seat or vote, missing): the close fails with 409 `BALLOT_SEAL_BROKEN`, rolls back (the vote stays OPEN with its seals), and the controller raises the security event after the rollback: an error log line, the counter `memo.voting.ballot_seal.broken`, and the audit entry `vote.ballot_seal_broken` (`failed`, `ballots`; never a seat) in a transaction of its own. The officer cancels and votes again.
- **Open:** the warning `FEW_VOTERS` when fewer than three may vote on a secret ballot (threat I5). On behalf: 409 `SECRET_BALLOT` (T3). The policy gate: `secretBallot` ALLOWED on the pinned type version, else 422 `secret` `SECRET_NOT_ALLOWED`; NEVER by default (the owner's Q4).
- **What is shown:** counts only, during and after (no `result.ballots`, no `me.ballot.choice`); the decision names nobody (`secret_ballot`, no dissent or abstentions).
- **Side channels:** closed and open ones are listed in `log/T05.md`. As built (T6, the lead's decision on T5): the request carries a `pad` (at most 16 characters, never stored, hashed or logged) so T9's client sends one body length for every choice (required on a secret ballot since the review of PR #407: see "Lock order, and the review of PR #407"), and a secret ballot's answer has one length whatever the choice (its time to the second).

**Circulations, the meeting side (T6, as built; ADR-0060 amended):**
- **The row:** a meeting of kind CIRCULATION with a `form` (CIRCULAR_RESOLUTION, APPROVAL or WRITTEN_CONSENT, allowed by the pinned type version's `voting`: 422 `form` `REQUIRED` or `FORM_NOT_ALLOWED`). Its mode is stored as ONLINE with no place, link or details (checked), rather than a nullable mode, so `MeetingRef`, the API and the web keep a mode. `startsAt` is when it goes out, `endsAt` its deadline: a day to the type's `maxDeadlineDays` away (422 `deadline` `REQUIRED`, `RANGE` or `UNKNOWN_LOCAL_TIME`), and it may be given again at circulate. A title is required.
- **Create:** `POST /forums/{f}/meetings` with `kind` CIRCULATION, `form`, `title`, `deadline` (and `timeZone`, `classificationId`); a meeting's `startsAt`, `endsAt` and `mode` became optional in the request and are required (422 `REQUIRED`) for a meeting only. Editing a meeting into a circulation, or creating one through `MeetingLifecycle`, answers 422 `kind` `CIRCULATION`. Its agenda starts with one section, "For resolution", receiving submissions, and no standing items; starting it from a meeting answers 409 `CIRCULATION`.
- **The state machine:** its own actions, CIRCULATE (DRAFT → SCHEDULED), END_CIRCULATION (SCHEDULED → HELD, the system, 409 `VOTE_OPEN` while a vote is open) and CLOSE_CIRCULATION (HELD → CLOSED, the release job); CANCEL is shared (withdraw). A meeting's action on a circulation answers 409 `CIRCULATION`, a circulation's on a meeting 409 `NOT_CIRCULATION`. `MeetingChange` gains CIRCULATED and CLOSED (T7 opens the votes on CIRCULATED).
- **Circulate:** `POST /meetings/{m}/circulate` (If-Match, optional `{deadline}`): 409 `NO_ITEMS` without an item or submission; the chair's agreement to revision 1 is still needed (`CHAIR_AGREEMENT_REQUIRED`), as for a meeting; revision 1 is published without notice (`notify` false) and numbered; then the members with items to review get `MEETING_DECLARATIONS_DUE` at once, as the declaration prompt. Audited `circulation.circulated`. Once out, the agenda is not changed or revised: 409 `CIRCULATED` (a draft circulation's agenda is published only by circulating: 409 `CIRCULATION`).
- **Numbers:** `meeting_counter.series` (MEETING or CIRCULATION) in its key; a circulation's label is `BRC C1/2026`, its `numberText` `C1`, which `MEETING_NUMBER` renders in resolution numbers. The uniqueness of a meeting's number became a unique index on (tenant, forum, kind is CIRCULATION, year, number).
- **Withdraw:** `POST /meetings/{m}/withdraw` (If-Match, `{reason}`): 409 `NOT_CIRCULATION` for a meeting; the meeting's cancel underneath (which also accepts a circulation), audited `circulation.withdrawn`, its submissions back to the tray, `MeetingChange.CANCELLED` (the voting module cancels its votes); no invitation is cancelled and nobody is told (T7 may tell the members).
- **End and close:** `Circulations.end` (published, for T7) audits `circulation.ended` and publishes ENDED; `minutes` creates no minutes row for it; the `minutes-release` job numbers its resolutions in agenda order and releases every decision to its memo whatever `memoResumes` says, then, after a pass with no failure, `MinutesRelease.closeCirculation` sets `final_at` on its decisions and calls `Circulations.closed` (audited `circulation.closed`, `MeetingChange.CLOSED`, on which the decision register marks them final). A pass that gives up after the last retry leaves it HELD for the operators (as a meeting's release failure is left).
- **Guards (409 `CIRCULATION`, or left out):** invitations (none created, changed or cancelled), the calendar file (404: no invitation), replies (mine, the list, on behalf), the sweep's agenda-due, meeting and reply reminders and "not held", the attendance register and its changes (arrivals, events, "Now: item n"), the live quorum, its changes and the forecast, asking to discuss an item, the members' "may ask" flag, minutes at HELD, attendance analytics (`MeetingStore.held`), "next meetings", a committee's meeting work, and `Meetings.ofForum` (so the previous and next meeting of actions and minutes are meetings; `Meetings.circulationsOf` lists circulations).
- **The `circulars` block (L6):** the loop `circulars` (number, circulation, title, outcome) and `circulars.count`: the circular resolutions made final since the committee's previous meeting started (one HELD, MINUTES_APPROVED or CLOSED) and before this one was held. Their rows are outside every item's control, so a restricted, members-only or hidden-title item is listed by number and circulation only. The built-in templates (English and Arabic) gained the section.

**Circulation votes (T7, as built):**
- **Motions:** the secretaries prepare one on each item of a draft circulation through the usual endpoint (`POST /meetings/{m}/items/{i}/votes`); only they read the votes of a draft circulation (and not one recused from the item). The vote's form is the circulation's; a meeting's vote stays MOTION.
- **Circulating opens them** on `MeetingChange.CIRCULATED`, in the circulating transaction, as the one circulating: 409 `NO_MOTION` (naming the items) when an item for decision (not a standing item; purpose DECISION or none) has no motion, or there is none at all; 409 `NOT_QUORATE_ELIGIBLE` (`itemId`, `needed`, `present`) when the seats in office that may vote on an item, all counted present, would not form the type's quorum (`PassRules.consentQuorate`'s rule). Either rolls the circulate back. Each vote opens with the circulation's deadline (`deadline_at` = `endsAt`) and the pinned type version's `voting.circular` rule, or written consent's fixed rule (unanimity of the eligible in office). The members who may vote are asked once per circulation (VOTE_TO_CAST, by email too: committee, circulation number, deadline, never an item).
- **The electorate:** the committee's seats in office on the day (the earlier of today and the deadline, in the circulation's zone), held by their holders only (no alternates: NO_SEAT), every seat present; recused and not-voting members are out of it as in a meeting. `ItemElectorate` gained the quorum rule and the seats, for written consent.
- **Ballots:** a circulation's ballot locks its item's submission (since the review of PR #407), the meeting row, then the vote row for update (the last one closes the vote, so ballots on it take turns; the lock order of every close). After the deadline, before the sweep: 409 `VOTE_NOT_OPEN`. A written consent has no abstention: 422 `choice` `FORMAT`.
- **Closing by itself:** when every seat that may vote has voted (in the last ballot's transaction), or at the deadline (the sweep). Never by hand: close answers 409 `CLOSES_BY_ITSELF`, open 409 `CIRCULATION`, and cancelling an open one 409 `CIRCULATION` (withdraw the circulation instead; a prepared one on a draft may still be cancelled). A secret ballot is counted through `SecretBallots` and its seals cleared; seals that do not open keep the vote open, the ballot stands, and `BallotSealAlarm` is raised (the sweep tries again each run; since T10 the counter counts every try, while the error log line and the audit entry `vote.ballot_seal_broken` are written once per vote).
- **The result:** `PassRules.evaluate` with the circular rule over E = the eligible in office and the type's `quorumOfVotes` (short of it: NO_QUORUM), or `PassRules.writtenConsent`. It is written into the item's decision as for a meeting's vote, with no quorum snapshot (`snapshot_id` null, allowed for an entry written by a vote), decided at the close, recorded for the one who circulated it, the people recused or not voting as "took no part". A result that decides nothing (NO_QUORUM, or not carried with NO_DECISION) records DEFERRED to the next meeting where the type has a DEFERRED outcome that is not a resolution; otherwise nothing.
- **The end:** the close that leaves no vote open calls `Circulations.end` (SCHEDULED → HELD), as does a vote cancelled by a recusal when it was the last open one; the release job follows.
- **Hand decisions** on a circulation's items always answer 409 `CIRCULATION` (its decisions are its votes').
- **Withdrawing** a circulation that went out tells the members it went to (CIRCULATION_WITHDRAWN, by email too; not the one withdrawing it), audited `circulation.withdrawal_notified` with how many; a draft withdrawn tells nobody. Its votes are cancelled as before.
- **Reminders:** the sweep's, `reminderHours` before the deadline (0: none), once per vote and person (`voting_reminder` DEADLINE, unique), one VOTE_REMINDER per person and circulation; "Remind now" (`POST /meetings/{m}/remind-voters`, `Idempotency-Key`, the agenda's rate limit; secretaries and `forums.manage`, 403 otherwise; 409 `NOT_CIRCULATION`, `WRONG_STATE` unless it is out, `REMINDED_RECENTLY` within the hour) answers `{reminded, at}`. Both go to those who may vote and have not, never to a recused member, and are audited `circulation.reminded` with the number and kind.
- **`GET /me/votes`** includes the open votes of circulations out, before their deadline; most pressing first: a meeting's vote by its opening, a circulation's by its deadline (so the room's votes come first), then id, with the same opaque cursor. `VoteResponse` gained `deadlineAt`.

**Lock order, and the review of PR #407 (as built):**
- **The one lock order** (`VoteLocks`), taken by every change to a vote, so no two of them wait for each other in a cycle:
  1. the submissions of the items the change may decide, in id order (E03 §1.8's order: a submission's row before its meeting's);
  2. the meeting row;
  3. the votes, `FOR UPDATE`, in id order (one statement, `ORDER BY id`); a ballot on a meeting's vote holds its vote `FOR SHARE` instead and takes nothing before it;
  4. then what the change writes: the decision row (a new one: a vote never closes on a decided item), the minutes.
- **Who takes what:**
  - *prepare* and *open*: the meeting row, then (open) the vote; the meeting's status is read under the lock, so a vote is never prepared or opened on a meeting that ended or was cancelled meanwhile (CR9), and *opening* re-checks the motion's validity against the meeting's date then (422 `validUntil` `RANGE`: the meeting may have moved since the motion was written; CR5); *cancel* by the officer: the meeting row, then the vote;
  - *close* by the officer, the *casting vote*, the *sweep's close* at the deadline and a *circulation's ballot* (the last one closes the vote): the item's submission, the meeting row, then the vote (CR8: they used to take the meeting first and the submission only when writing the decision, the reverse of a meeting's cancel);
  - a *declaration* that recuses its declarant or leaves them without a vote: the item's and its sub-items' submissions, the meeting row, then every open or waiting vote on them for update, and only then the ballots (CR1). A ballot in flight therefore commits before the declaration reads the ballots (and the vote is cancelled), and a ballot after it reads the declarant recused (404). It used to read the ballots without a lock, so each could miss the other and a recused member's ballot stood; and a circulation's vote was locked before its meeting (cancelled, then the circulation ended), the reverse of a circulation ballot: a deadlock;
  - *cancelling* or *rescheduling* the meeting: its submissions, the meeting row (unchanged), then its votes in id order (the cancel listener); *ending* it: the meeting row before it reads its open votes (409 `VOTE_OPEN`), so a vote opened meanwhile is seen;
  - a *decision by hand* (one item, or a consent section): the decision rows, the submissions, the meeting row, and only then it reads the item's open votes (409 `VOTE_OPEN`; CR7). Opening takes the meeting row first, so the two never both go ahead.
  - Tests: `VoteLockOrderIT` (each race run both ways, the same way every time: the first transaction holds once its work is done until `pg_blocking_pids` shows the second waiting) and `CircularVotesIT` (a lock probe with `NOWAIT` while the other waits shows the declaration holds no vote, and the last ballot no meeting, while they wait).
- **The casting vote (CR2):** a tie is not carried with for = against ≥ 1 **and** for + 1 ≥ needed (one casting vote can decide it); otherwise the vote closes NOT_CARRIED at once, and the chair is never asked. So a casting FOR always carries exactly what one more vote for would (`PassRulesProperties`: a tie's needed is for + 1). ADR-0076 amended.
- **A circulation's close never takes its ballot down (CR5):** the close after the last ballot (or after a recusal, below) runs to a savepoint; when it fails (seals that do not open, or a decision the minutes refuse) its statements are rolled back, the vote stays open with every ballot, and the failure is raised (the seals' security event; otherwise an error log line and `memo.voting.circulation_close.failed`); the sweep tries again at the deadline. A database error is not caught. Circulating re-checks each prepared motion's validity against the day it goes out (its new date): 422 `items/<itemId>/validUntil` `RANGE`, and the circulation stays a draft. The voting module's refusals map to their statuses wherever they are thrown (its advice is no longer scoped to its own controllers), so this one, raised inside the meeting module's circulate request, answers 422 and not 500.
- **A recusal on a circulation's item (CR10)** closes its open vote at once when everyone left who may vote has voted, as after a ballot.
- **The system closes a circulation's vote (SR7):** the result's `closedBy` is null, whoever's ballot, declaration or sweep came last.
- **FEW_VOTERS for circulations (SR3):** the circulate answer (`MeetingResponse.warnings`, null on every other answer) lists `{itemId, code: FEW_VOTERS}` for each secret ballot fewer than three seats in office may vote on (the meetings' rule, threat I5), through the `ItemVotes.fewVoters` port.
- **"Remind now" (SR4)** leaves out the votes on items the secretary is recused from: nobody is reminded of them by that secretary, nor counted in the answer.
- **A secret ballot's body (SR6, the lead's decision):** the choice's name and `pad` are 16 characters together (`BallotRequest.SECRET_BODY`: FOR with 13, AGAINST or ABSTAIN with 9), else 422 `pad` `SHAPE`, checked after the vote is read (404 first); in the contract. T9's client sends it.
- The live channel's findings (CR3, CR4, CR6, SR1, SR2, SR5) are in E07's design.

## 2. Modules and events
- **`voting` (new):** votes, ballots, the secret-ballot sealer, the circulation sweep, controllers. It depends on:
  - `forum`: `ForumPolicies.voting`, `PassRules`, `Quorum`, `ForumDirectory`;
  - `meeting`: `MeetingItems`, `Recusals` with `notVoting`, `MeetingAttendance` for presence at t, `QuorumSnapshots`, and the new published `Circulations` (circulate, end, withdraw);
  - `minutes`: the new published `VoteDecisions.record(voteResult)`, a system actor that runs the same validation as `DecisionRecorder` and writes the entry with the snapshot;
  - `common` (`StepUpCheck`, `KeyProvider`), `system` (`Idempotency`), `audit` and `notification`.
- **Ports, so there are no cycles:**
  - `minutes` declares `OpenVotes` (default: none), so recording a decision by hand answers `VOTE_OPEN`;
  - `meeting` declares `ItemVotes` (default: none), so the builder refuses to remove an item with an open vote.
  - `voting` implements both.
- **Listened to:**
  - `DeclarationChanged` (synchronous, in the declaring transaction): cancel an open vote if the declarant already voted;
  - `MeetingChanged` CANCELLED: cancel the meeting's votes;
  - item removal is refused while a vote is open.
- **Published (ids only, `TenantScopedEvent`):** `VoteOpened`, `BallotCast(voteId, seatId)` with no choice and no user, `VoteClosed`, `VoteCancelled`. E07 fans these out.
- **`minutes` skips CIRCULATION:** no minutes row at HELD. The release job sets `final_at` at once and moves the meeting to CLOSED. Template tag `circulars` (L6): the circular resolutions since the committee's previous meeting.
- **`meeting` and `analytics` skip CIRCULATION:** invitations, the iCal feed, RSVP and meeting reminders, the attendance register, live quorum and the forecast, "Now: item n", attendance analytics. `MeetingKind` gains CIRCULATION, which builders find with `codegraph callers MeetingKind` and `MeetingStatus.SCHEDULED`. Each guard gets a test.

## 3. API sketch
Every write takes an `Idempotency-Key`; writes on an existing vote take `If-Match` (version). Rate-limited like the agenda. Errors are RFC 9457 Problem Details with the codes in §1.4.

| Method and path | Body or response | Who |
|---|---|---|
| `POST /api/v1/meetings/{m}/items/{i}/votes` | `{motionText, carriedOutcome, conditions, validUntil, notCarried, secret}` → Vote | secretary or `forums.manage`, not recused from the item |
| `PUT /api/v1/votes/{v}` | the motion (PREPARED only) | same |
| `POST /api/v1/votes/{v}/open` | → Vote, with a `warnings` list (override possible; fewer than 3 eligible on a secret ballot) | same; MEETING kind |
| `POST /api/v1/votes/{v}/close` | `{overrideReason?, returnMinutesToDraft?}` → Vote with its result and decision | same; MEETING kind |
| `POST /api/v1/votes/{v}/cancel` | `{reason}` | same |
| `POST /api/v1/votes/{v}/casting` | `{choice: FOR or AGAINST}` + step-up | the chair (or vice-chair as chair), eligible for the item |
| `POST /api/v1/votes/{v}/ballots` | `{choice}` + step-up → `{cast: true, choice?}` (choice only for open ballots) | an eligible person |
| `POST /api/v1/votes/{v}/ballots/on-behalf` | `{userId, choice, how, note?}` + the recorder's step-up | secretary; open ballots, policy `onBehalf` |
| `GET /api/v1/votes/{v}` | the state, motion, my eligibility and ballot status, progress, and the result after close; ETag for polling | anyone who may read the item and is not recused; progress names for officers only |
| `GET /api/v1/meetings/{m}/votes` | the meeting's votes (one line each) | as above, per item |
| `GET /api/v1/me/votes` | the open votes I may cast, circulations first by deadline; cursor | signed in |
| `POST /api/v1/forums/{f}/meetings` with `kind: CIRCULATION` | `{form, title, deadline}` (existing endpoint, new fields) | secretary or `forums.manage` |
| `POST /api/v1/meetings/{m}/circulate` | → the meeting with its votes; 409 `NOT_QUORATE_ELIGIBLE`, `NO_MOTION` (an item for decision without a motion) | same |
| `POST /api/v1/meetings/{m}/withdraw` | `{reason}` (CIRCULATION; existing cancel underneath) | same |
| `POST /api/v1/meetings/{m}/remind-voters` | nudge the people who have not voted (at most once an hour) | same |
| `voting` section of the type version | `PUT /api/v1/admin/forum-types/{t}/versions/{n}` (existing) | `forum.types.manage`; approve with `forum.types.approve` |
| `POST /api/v1/forums/voting-preview` (T1) | `{rule, tally, eligible, quorumOfVotes?}` → the pass result; 422 with fields for a wrong rule or counts | `forum.types.manage` or `forum.types.approve` |

The Vote response never carries another person's choice before close, and never carries any choice of a secret ballot. After close, an open ballot's names per choice are shown to readers of the decision.

## 4. Authorisation matrix
| Action | Secretary | Chair | Eligible member | Alternate standing in | Recused / not voting | Observer, invitee | `forums.manage` | `forum.read` | Outsider / other tenant |
|---|---|---|---|---|---|---|---|---|---|
| Prepare, edit, open, close, cancel | ✓ (not recused) | — | — | — | 403 `RECUSED` | — | ✓ (not recused) | — | 404 |
| Cast | if eligible | if eligible | ✓ | ✓ (seat counting) | 403 `NOT_ELIGIBLE` | 403 | if eligible | — | 404 |
| Casting vote | — | ✓ (if eligible) | — | — | 403 | — | — | — | 404 |
| On behalf | ✓ open ballot | — | — | — | — | — | ✓ | — | 404 |
| Read vote and progress (count) | ✓ | ✓ | ✓ | ✓ | **404**, nothing (leak suite) | ✓ | ✓ | ✓ | 404 |
| Who has voted (names) | ✓ | ✓ | — | — | — | — | ✓ | — | — |
| Result names (open ballot, after close) | ✓ | ✓ | ✓ | ✓ | the decision only, per ADR-0062's redacted minutes | ✓ | ✓ | ✓ | 404 |
| Create, circulate, withdraw a circulation | ✓ | — | — | — | — | — | ✓ | — | 404 |
| Voting policy | — | — | — | — | — | — | — | — | `forum.types.manage` and `forum.types.approve` only |

The matrix file is `p5-e05-votes.yaml`, with recused and not-voting columns, plus rows in `p5-e05-type-voting.yaml`. As built (T3): the matrix's recusal columns are the leak suite's four recused viewers (`RecusalRow.COLUMNS`), so `p5-e05-votes.yaml` has those on a vote planted on the recused item; a member not voting reads the vote and is refused a ballot (`NOT_ELIGIBLE`), which `VotesIT` and `EligibilityTest` cover.

## 5. Audit events
- `vote.prepared`, `vote.motion_changed`, `vote.opened` and `vote.closed`. Each carries the SHA-256 of the motion text, never the text. `vote.closed` adds the result, counts, base, needed and the hash of the eligible set.
- `vote.cancelled` (reason hash), `vote.casting_cast`.
- `ballot.cast` (vote, seat, user, how). **Never the choice,** for any ballot.
- `ballot.recorded_on_behalf` (adds the recorder; no choice).
- `vote.secret_key_destroyed` (in the closing or cancelling transaction). As built (T5): with `sealedCleared`, `counted` and `kekId`; and `vote.ballot_seal_broken` (`failed`, `ballots`), the security event of seals that do not open at close, in a transaction of its own.
- `circulation.circulated`, `circulation.withdrawn`, `circulation.reminded`, `circulation.ended`. As built (T6): also `circulation.closed` (the release job), and `meeting.created` for a new circulation.
- `forum_type.voting_policy_changed` through the existing review events.

The decision entry written by a vote uses the existing `minutes.decision.recorded`, with `source: VOTE`.

## 6. Tenancy, RLS and migrations
- **`voting/V1__votes.sql`:**
  - `voting_vote` and `voting_ballot`, with `tenant_id` first in every key and index, RLS ENABLE and FORCE with the standard policy;
  - composite foreign key ballot → vote;
  - indexes: vote (tenant, meeting_id, item_id); the partial unique index on (tenant, item_id) for active states; (tenant, state, deadline_at) WHERE state = 'OPEN'; ballot (tenant, user_id);
  - guard triggers: the state only moves forward; the result is set once; the motion changes only in PREPARED; `wrapped_key` and `sealed_choice` only go from a value to NULL;
  - grants: no DELETE or TRUNCATE; UPDATE only on the state, result, key and version columns and `voting_ballot.sealed_choice`.
  - as built (T7): `deadline_at` is set with the opening (granted, then guarded as set once; a circulation's open vote must have one); `voting_reminder` (tenant, vote, user, kind, sent_at), insert only, with a unique index on (tenant, vote, user) for DEADLINE (NUDGE repeats, at most hourly).
- **`forum/V10__voting_policy.sql`:** `forum_type_version.voting jsonb` (≤ 8 KiB). Expand only.
- **`meeting/V11__stay_no_vote.sql` (T2):** declarations gain the intent STAY_NO_VOTE, the ruling STAY_NO_VOTE and the state NOT_VOTING.
- **`meeting/V12__circulations.sql` (T6):**
  - the kind CIRCULATION; `form`;
  - `meeting_counter.series` (default MEETING, now in the primary key, by rebuilding it in the same migration; the table is small);
  - kind-aware checks replacing the mode, location and ≤ 7-day checks (CIRCULATION: no mode or place, up to 30 days).
  - As built (T6): the mode is ONLINE for a circulation (not null), with no location, link or details; the number's uniqueness is a unique index on (tenant, forum, kind is CIRCULATION, year, number).
- For both meeting migrations: old app versions never write CIRCULATION or the new values, so this is a safe expand.
- **`minutes/V9__electronic_votes.sql`:** the entry gains `vote_id` and `secret_ballot`; `vote_mode` adds ELECTRONIC; `snapshot_id` is nullable with `CHECK (snapshot_id IS NOT NULL OR vote_id IS NOT NULL)`.
  As built (T4): the entry also gains `casting`, and `snapshot_id` stays NOT NULL: a meeting's vote always has its snapshot, so making it nullable waits for the circulations (T6, T7) that need it.
  As built (T7): `snapshot_id` is nullable with the check above, since a circulation's vote has no room to snapshot; the history trigger compares it with `IS DISTINCT FROM`.
- **Numbers:** the migration numbers are lane-local. The lead renumbers on merge (the E03 and E06 lanes may also add `forum/V10`).
- Cross-tenant tests for both new tables, and the RLS meta-test picks them up.

## 7. Performance budgets (seeded volumes: 15-member board, 40 items, 200 votes per committee per year)
| Endpoint or job | p95 | How |
|---|---|---|
| `POST …/ballots` | 150 ms | one presence evaluation (ADR-0064's live query) plus one insert; step-up check in memory |
| `GET /votes/{v}` (polled every 5 s while open) | 50 ms | primary key lookup plus a count of ballots by vote; ETag → 304 |
| `GET /meetings/{m}/votes` | 80 ms | one query by (tenant, meeting) |
| `GET /me/votes` | 100 ms | open votes by (tenant, state) joined to eligibility through seats in office; keyset by deadline |
| `close` (15 seats, secret) | 200 ms | unwrap 1 key, 15 AES-GCM decrypts, decision with snapshot; measured in T10 |
| Circulation sweep | 50 ms when nothing is due | every minute per tenant on db-scheduler; one transaction per due vote |
| 50 concurrent casts on one vote | no errors but `ALREADY_VOTED` | row inserts under a share lock on the vote row (T3, as built: casts do not wait for each other; a close waits for them) |

**As measured (T10, `VotingPerformanceIT` at 3,600 meetings on the shared workstation; `log/T10.md`):** no sequential scan; the meeting's votes, a closed vote, a ballot and the secret close within twice their budgets; an open secret vote read by a voter (129 ms), `/me/votes` (851 ms, 209 statements: an electorate read per open vote) and the sweep with nothing due (334 ms, 86 statements: a lookup per vote) over. The weekly `load.yml` job (`voting-volume`) is the measure; the two N+1 reads are carried.

**Measured at the close (E10 T2; weekly `load.yml` run 50991480266, `voting-volume`, a hosted runner, 3,600 meetings; `epic-10-close-out/log/T02.md`):** no sequential scan. The meeting's votes **p95 8 ms** (budget 80); a vote, open or closed, **4–9 ms** (50); a ballot **7–8 ms** (150); closing a secret ballot of 15 **27 ms** (200); the sweep with nothing due **5 ms** (50); `/me/votes` **11 ms** for a member and **18 ms** for the director with 14 waiting (100). The two N+1 reads T10 carried now read electorates per meeting in one pass (S7 of the voting review, commit 35c12e6b). `/me/votes` for the secretary of 30 committees: **113 ms** against 100, and 112 ms in the second run (51006676769), within the suite's 2× limit (200): **accepted, 2026-12-22** (the lead, `log/T02.md`).

## 8. Background work
- **`voting-circulation-sweep`** (recurring, every minute, per tenant, ADR-0018):
  - closes OPEN circulation votes past `deadline_at`, each in its own tenant transaction, guarded on `state = 'OPEN'` (idempotent; a retry finds it closed);
  - ends the circulation when its last vote closes;
  - sends each reminder once, keyed (vote, user, kind) in `voting_reminder`, which also lives in V1.
- The payload carries `tenantId`; the context fails closed without it.
- **The minutes-release job** (existing) numbers and releases circulation decisions; it is scheduled at the circulation's HELD.
- **Notifications** (existing outbox):
  - VOTE_TO_CAST for circulations;
  - VOTE_REMINDER;
  - VOTE_RESULT, to the committee except recused members;
  - BALLOT_RECORDED_FOR_YOU;
  - VOTE_CANCELLED_BY_RECUSAL, to secretaries.
  - Email subjects take no parameters. Bodies name the committee and the deadline, never the motion.

## 9. UX — screens for the owner's board review (no screens built before it)
All screens are at the meeting page's 44 px targets and 17 px text, in English and Arabic (RTL), with polling at 5 s while a vote is open.

**B1. Committee type → "Voting" tab (administrators).**
- **Sections:**
  - In meetings: the rule, tie, step-up and on-behalf settings;
  - Between meetings: whether circulars and approvals are allowed, their rule, the quorum of votes, the default and maximum days, the reminder;
  - Written consent: allowed or not, with the fixed rule shown;
  - Secret ballot: never or allowed.
- Each rule has a sentence echo and a worked example ("7 eligible: 4 for, 2 against, 1 abstains → carried; 3–3 → tied").
- **States:** draft (editable), in review (read-only, with the changes view), published (read-only).

**B2. Secretary — the vote panel on an item (meeting in progress).**
- **No vote yet:** "Prepare a vote".
  - The form: motion text (prefilled from the item's "resolution sought"), "If carried" (outcome), conditions, "If not carried" (Rejected or No decision), "Secret ballot" (shown only if allowed; off).
  - The eligibility preview: "6 may vote", then "Not voting: D. Rahman (declared an interest), S. Ali (stays, does not vote), K. Das (stepped out)".
- **Prepared:** the motion with an Edit link, "Open the vote" and Cancel. Warnings: not quorate (override when allowed); fewer than 3 voters on a secret ballot.
- **Open:**
  - "4 of 6 have voted", with two lists, Voted and Waiting (names, no choices) and a time;
  - "Record a vote for…" (open ballots: person, choice, how);
  - "Close the vote". The confirmation says "2 have not voted. Close now?" and shows the quorum line, plus the override reason if needed;
  - "Cancel the vote" (reason).
- **Tied:** "3–3. The chair has a casting vote", waiting for the chair.
- **Closed:**
  - "Carried, 4 for, 1 against, 1 abstained", "Recorded as the decision: Approved";
  - open ballot: the names per choice; secret: counts only;
  - "Not carried, no decision: prepare another motion".
- **Cancelled:** the reason, including "R. Khan declared an interest after voting. Open the vote again."

**B3. Member — voting in the meeting (meeting page, the item's card).**
- **Not open:** nothing, or "A vote will be taken on this item".
- **Open and eligible:**
  - the motion text, then three large buttons, For, Against and Abstain;
  - a confirmation step: "You are voting For. You cannot change your vote";
  - a step-up dialog when the second factor is not fresh (TOTP, the existing dialog);
  - **done:** "You voted For" (open), or "Your vote is recorded. It is secret, so we cannot show it again."
- **Open, not eligible:** "You are not voting on this item", with the reason: stays but does not vote, stepped out, observer. A recused member sees no card at all.
- **Closed:** the result line as in B2, names only for open ballots. **Cancelled:** "The vote was cancelled; the secretary may open it again."

**B4. Member — between meetings.**
- **"Votes waiting for you"** on Home and in My meetings: the committee, the form ("Circular resolution", "Written consent", "Approval"), the title and "Closes Thu 24 Dec, 17:00 (in 2 days)".
- **The circulation page:**
  - the header with form, committee, deadline and "5 of 7 have responded";
  - per item: the papers (in the viewer) and the motion text;
  - the choices (written consent: "I consent" and "I do not consent"), then confirm, then step-up, then done.
- **Items the member is recused from:** "You are not voting on this item", with no text.
- **After close:** the results and resolution numbers. **Withdrawn:** the reason.

**B5. Secretary — a circular resolution.**
- **Create** from the committee page ("New circular resolution"): the form, title and deadline (default from the type; 1–30 days).
- **Items:** add from the submissions tray or new, with papers (the usual agenda builder, in a compact mode), and a motion per item.
- **The check before circulating:** "7 may vote; they would form a quorum" or the problem, then "Circulate" with a confirmation.
- **Tracking:**
  - per item, voted and waiting;
  - "Remind now" (at most hourly), "Withdraw" (reason);
  - reminders sent and the deadline.
- **Ended:** per-item results with decision and resolution numbers, then "Noted in the next meeting's minutes".

**B6. The result in the decision.**
- **The decision panel** after a vote:
  - a locked block, "Decided by electronic vote: carried, 5 for, 1 against, 1 abstained (open ballot)", with the names, or "Secret ballot: counts only";
  - the lock note: "From the vote. It cannot be changed here";
  - corrections allow only the text, conditions, valid-until and dissent reasons.
- **The members' decisions list, the register and the minutes:** "By electronic vote" or "By circulation (C3/2026)". The minutes template gains `vote` tags and the `circulars` block.

**B7. Declarations: "stays but does not vote" (T2's controls; the lead, 2026-12-20).** T2 built the states and shows them wherever declarations are listed; the controls to choose and rule them are drawn here and built with the boards.
- **The member's declare sheet and "my declaration" (T9):** a third choice beside "I will leave the room" and "Ask the chair": "Ask to stay for the discussion without voting", with a line saying the chair decides and the papers wait until then.
- **The chair's ruling dialog (T8):** a third outcome, "Stays for the discussion, does not vote", for a declaration awaiting a ruling, taking part or recused.
- **The secretary's record sheet (T8):** the same intent when recording a declaration on someone's behalf.

**As built (T8, the secretary and administrator screens, boards approved 2026-12-21):**
- **B1** (`features/forum-types/VotingTab.tsx`): a Voting tab after Outcomes with four sections (In meetings, Between meetings, Written consent, Secret ballot), each rule with "In words". The worked example is a "Try it" box beside the rules: sample numbers sent to `POST /forums/voting-preview`, so the example is the server's count, not a second one in the browser. Empty days and hours are sent as -1 so the server's RANGE refusal names the field. Read-only in review and once published, like the other tabs.
- **B2** (`features/voting/VotePanel.tsx`, `VoteDialogs.tsx`): on an item for decision (purpose DECISION or none) in the Decisions tab while the meeting is in progress. Recording a decision by hand moved into a disclosure under the panel, "Record the decision without a vote"; items for noting or discussion keep the form as before. The panel reads `GET /votes/{v}` through `useLiveInterval(5_000, meetingId)` while a vote is active and stops when it closes. The few-voters and not-quorate warnings are worked out from the panel's own numbers (`progress.of`, the live quorum). The agenda's nav line shows the vote's state ("Vote open: 2 voted").
- **B5** (`features/voting/CirculationPage.tsx`, `CirculationDialogs.tsx`, `item-votes.tsx`): "New circular resolution" beside Schedule on the committee's Meetings tab; the circulation page replaces the meeting page's top for kind CIRCULATION (no replies, attendance or Decisions tab). A draft lists its items from the agenda draft, with "Before it goes out" and each item's motion; once out the agenda shows each item's tracking, with "Remind now" and "Withdraw" in the toolbar and the Reminders panel. The motion dialog of a circulation is "The motion — item n" with "Save the motion", as drawn. The default deadline is 7 days at 17:00 (the type's default is not readable by a secretary).
- **B6** (`features/decisions/DecisionText.tsx`, `DecisionForm.tsx`): an electronic decision shows the locked block (method, counts, casting vote, names, the lock note); the correction sheet keeps outcome, counts and people, and asks only each dissenter's reason. The register shows "By electronic vote" first in a row's exceptions.
- **B7, the officers' side** (`features/meetings/declarations/RulingDialog.tsx`, `RecordSheet.tsx`): the ruling dialog is a radio group with "They may stay for the discussion but not vote" and a Decide button; the record sheet has the third intent.

**As built (T9, the member screens, boards approved 2026-12-21):**
- **B3** (`features/voting/VoteCard.tsx`, `member-messages.ts`, `ballot.ts`): under an item for decision on the meeting's agenda while the meeting is in progress (`ItemVote` in `item-votes.tsx`). A prepared vote is the line "A vote will be taken on this item."; an open one is the card "Vote on this item" with the motion, the rule, and the three plain choices, all one style (colour only on results). A choice opens the confirmation "You are voting For" / "You cannot change your vote." with "Vote For" and "Go back"; the ballot goes with an `Idempotency-Key` through `useWithStepUp`, so the step-up dialog shows only when the server asks for it. The ballot body is always `{ choice, pad }` padded to 16 characters (FOR + 13, AGAINST or ABSTAIN + 9), on open ballots too, so a secret ballot's request has the same size and shape whatever the choice (SR6). After voting: "You voted For at 09:49. You cannot change your vote." (open), "You voted at 09:49." with "It is secret, so we cannot show it again." (secret), "…, for <holder>, …" for an alternate, "<secretary> recorded your vote at …, by show of hands: For." when recorded for them, and "The vote for your seat is recorded." when someone else voted for the seat. Not eligible: "You are not voting on this item." with the reason in words. A tie: the chair gets "For the motion" / "Against the motion" and a step-up dialog (with If-Match); the others read that the chair gives a casting vote. Closed: the result box (colour) and "Decision: <outcome>."; cancelled: a note. A member recused from the item (LEAVE) sees no card; the item already says why. The card shows to officers too when they hold a voting seat (the agenda is where they vote; the Decisions tab stays the secretary's panel).
- **B4** (`VotesWaiting.tsx`, `votes-waiting-messages.ts`): "Votes waiting for you" from `GET /me/votes`, on Home (above My meetings; its code loads only when a vote waits) and on Meetings. One row per vote open in a meeting (warn badge "Vote in the meeting", "Open now · the meeting is in progress", a filled Vote button) and one per circulation, its motions together ("2 motions · closes Thu, Nov 26, 05:00 PM (in 2 days)" in the person's own time zone). Vote opens the meeting on its Agenda tab (an officer's page opens on Attendance while a meeting is under way). The words are a catalogue part of their own (`votesWaiting`, 0.5 KiB) so Home does not load `voting`. It asks every 60 s, or at once on the `user.notifications` hint. A circulation's page for a member says "You have 1 item to vote on, by Thu, Nov 26, 05:00 PM." (or that every item is voted on) and "Your vote is final once given."; each item's motion shows with the choices in the form's words (Approve / Do not approve / Abstain; I consent / I do not consent, no abstaining).
- **B7, the member's side** (`DeclareSheet.tsx`, `MyDeclarationSheet.tsx`, `ItemDeclaration.tsx`): the declare sheet's third choice, "I ask the chair to let me stay for the discussion without voting.", with its note; the item line while the chair decides; and, once the chair let the member take part, "Stay without voting instead", which applies at once (it only narrows what the member does).

## 10. Not in E05
- Live push (E07).
- Director-mode screens (E08).
- Mobile.
- Weighted or shareholder votes.
- Proxy votes by members.
- India's "one-third may require a meeting".
- A recount of secret ballots.
- E-signatures on written consents (E06's slot may sign the record later).
