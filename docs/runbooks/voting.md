# Voting

**When:** someone asks "why did the motion not carry?", "why was the chair asked for a casting vote?" or "why was the vote cancelled?", a committee votes by secret ballot, someone asks "who voted how?" or "can you recount the secret ballot?", a circulation's vote stays open past its deadline, or a `vote.ballot_seal_broken` event is raised. Background: ADR-0076 (voting; the sealed secret ballot, option S3), ADR-0028 (the key-encryption key), ADR-0062 (recusal), Phase 5 E05 `design.md` (§1.3 pass rules; "The secret ballot (T5, as built)"; "Circulation votes (T7, as built)"; "Lock order, and the review of PR #407") and `threat-model.md` (I1–I6). Meetings and declarations are in [meetings-and-agendas.md](meetings-and-agendas.md); decisions and resolutions in [minutes-and-resolutions.md](minutes-and-resolutions.md); live updates of the vote card in [live-updates.md](live-updates.md).

## Pass rules: how a result is worked out

**Where the rule lives:** the committee type's **Voting** tab (Administration › Committee types), one rule for votes in meetings and one for circulations. It is part of the type version, so a change goes through the usual review (maker-checker). **Each vote copies the rule when it opens**: changing the type never changes a vote already open or closed. "Try it" on the tab sends sample numbers to the server's own evaluator (`POST /api/v1/forums/voting-preview`) and shows its answer, so the tab and the result never disagree.

**The threshold** is taken of a **base** B. The votes FOR must reach the number needed, at least 1:

| Threshold | Needed | Example, B = 6 |
| --- | --- | --- |
| More than half (`MAJORITY`) | ⌊B/2⌋ + 1 | 4 |
| Two thirds (`TWO_THIRDS`) | ⌈2B/3⌉ | 4 |
| All (`UNANIMITY`) | B | 6 |
| A fraction n/d (`FRACTION`, from 1/10 to 1/1) | ⌈B · n/d⌉ | 3/4: 5 |
| At least a number (`COUNT`, 1 to 100; n-of-m) | k | k |

| Base | B is | Used for |
| --- | --- | --- |
| Votes cast (`VOTES_CAST`) | FOR + AGAINST, plus ABSTAIN only when "abstentions count" is on | Meetings (default): Robert's Rules, abstentions not counted |
| Eligible present (`ELIGIBLE_PRESENT`) | The seats that may vote at close, plus every seat that voted | Meetings only |
| Eligible in office (`ELIGIBLE_IN_OFFICE`) | The seats in office that may vote, plus every seat that voted | Circulations (default), or a charter that counts the whole committee |

- **Carried** when FOR ≥ needed and B ≥ 1. B = 0 (nobody voted for or against, or nobody may vote) is never carried.
- **Abstentions:** on a votes-cast base they are left out unless the rule counts them, and counting them never makes a motion pass. On an eligible base an abstention, like a seat that did not vote, simply is not a vote for.
- **Who is never counted:** a member recused from the item, one ruled to stay without voting (NOT_VOTING), and an alternate standing in for either; a ballot cast while eligible stands if the person leaves later.
- **Ties and the chair's casting vote:** a tie is a result not carried with as many FOR as AGAINST (at least one each) **and one vote short**: FOR + 1 ≥ needed, so one casting vote can decide it. Majority of votes cast, 3 for, 3 against, 1 abstaining: a tie. Eligible present with 2 for, 2 against and 5 abstaining (B = 9, needed 5): not a tie, the vote closes NOT_CARRIED and nobody is asked.
  - With the tie rule "not carried" (default) a tie closes NOT_CARRIED.
  - With "the chair has a casting vote" (meetings only) the vote waits (AWAITING_CASTING_VOTE). The chair gives it if eligible for the item now (present, not recused, not staying without a vote), else the vice-chair on the same terms, always with a fresh second factor; with nobody eligible the tie closes NOT_CARRIED at once. FOR carries, AGAINST does not. It is kept beside the counts, never added to them, and minuted ("The votes being equal, the chair gave a casting vote…"). The secretary may cancel a waiting vote.
- **Circulations** also need a **quorum of votes**: ballots returned, abstentions included, at least max(minimum, the threshold of the eligible in office) (default: more than half, at least 1). Short of it the result is NO_QUORUM, whatever the votes.
- **Written consent** has a fixed rule: carried only when **every** seat that may vote consents (at least one) **and** those seats would form a quorum under the committee type's quorum rule with all of them present. There is no abstention (422). Circulating is refused (409 `NOT_QUORATE_ELIGIBLE`) when they could not form a quorum. A refusal does not close it early: it closes when all have answered or at the deadline.
- **Defaults** (a type version saved before voting existed reads as these): meetings, more than half of the votes cast, abstentions out, no casting vote; circulations, more than half of the eligible in office, quorum of votes more than half, at least 1; circular resolutions and approvals allowed; written consent off (the Board preset allows it); deadline 7 days, at most 30; reminders 24 hours before; a fresh second factor to vote; ballots recorded on a member's behalf allowed; secret ballot never.

**What the result writes:** carried, the motion's outcome; not carried, REJECTED when the motion says "reject", otherwise nothing (another motion may follow). An item not quorate at close needs the override reason before anything is counted (409 `NOT_QUORATE`, or `OVERRIDE_NOT_ALLOWED` where the type does not allow it), and the decision is then to be ratified. A circulation's result that decides nothing (NO_QUORUM, or not carried without "reject") records DEFERRED to the next meeting where the type has that outcome. An open ballot's decision names those AGAINST as dissenting and those abstaining; a secret ballot's names nobody. The decision is locked to the vote: a correction may change the wording, conditions, validity and the reasons for dissent, never the outcome or the counts (409 `VOTE_RESULT`).

### "Why did the motion not carry?"
Open the vote (the meeting's Decisions tab, the item): it reads, for example, "Not carried: 3 for, 3 against, 1 abstained." and "4 of the 6 votes cast were needed", with the rule in words. The `vote.closed` audit entry keeps the result, the counts, the base, the number needed and a hash of the eligible seats. The usual answers: abstentions on an eligible base, a member who stayed without voting (not counted, so the base is smaller only on a votes-cast base), or a circulation short of its quorum of votes (NO_QUORUM).

## Secret ballots

- **Off by default.** A committee type allows them only when its voting policy says `secretBallot: ALLOWED` (maker-checker, like every type change). A motion marked secret on a type that does not allow it is refused (422 `SECRET_NOT_ALLOWED`).
- **What is kept:** who voted (their ballot row and the `ballot.cast` audit entry: seat, person, time, second factor). How they voted is kept only **sealed** until the vote closes: encrypted under a key made for that vote, which is itself encrypted under the installation's key-encryption key (KEK). Nobody can read a seal before the close: not the secretary, the chair, an administrator, an auditor, nor a database reader without the KEK. Every choice seals to the same length, and every ballot request and answer has one length whatever the choice.
- **At close** the seals are opened and counted, then every seal and the vote's key are deleted in the same transaction (`vote.secret_key_destroyed`). From then on only the counts exist. The same happens when a tie waits for the chair's casting vote. A cancelled secret vote deletes them without opening them.
- **Only counts are shown,** during the vote ("n of m have voted") and after it; the decision names nobody as dissenting or abstaining. Nobody records a secret ballot for someone else (409 `SECRET_BALLOT`).
- **Few voters:** with fewer than three who may vote, the secretary is warned (`FEW_VOTERS`) when opening a meeting's secret ballot and when circulating a secret motion: the counts can then show how each voted (so can a unanimous result). That is inherent in any secret ballot.

### "Who voted how?" and "Can you recount it?"
The application cannot answer either, by design: after close there is nothing left to recount, and nothing ties a person to a choice. Point to the counts in the decision and the `vote.closed` audit entry (counts, base, needed, a hash of the eligible seats).

### The limit (stated to the client)
The secret holds against every user, administrator, auditor, the audit log, the logs and a database reader. It does **not** hold against someone who has **both**:
- a database backup taken **before the vote closed** (or the write-ahead log, or row versions PostgreSQL has not yet vacuumed, from before the close), **and**
- the KEK (in this release, derived from `MEMO_DATA_KEY`; from Phase 7 held in an HSM).

With both, the seals of that vote can be opened and tied to the voters. A modified server, or one whose memory is read while it counts, can do the same. So:
- keep `MEMO_DATA_KEY` away from whoever holds the database backups, and restrict both (as for documents, ADR-0028);
- backups that cover a secret vote's open period are as sensitive as the KEK itself; follow the backup retention policy;
- do not restore a pre-close backup to "recount" a secret ballot: that is exactly what the design forbids.

### `vote.ballot_seal_broken` (security event)
**What it means:** at close, a seal did not open: it was changed in the database, copied from another seat or vote, or deleted. The close failed and rolled back; the vote is still open with its seals. Nothing names a seat or a person.

**How it is raised, once per vote:**
- the counter `memo.voting.ballot_seal.broken` goes up on **every** failed close, so for a circulation's vote past its deadline it rises every minute (the sweep tries the vote again each run) until the circulation is withdrawn;
- the error log line ("Sealed ballots of vote … do not open at close: n of m; the vote stays open") and the audit entry `vote.ballot_seal_broken` (`failed`, `ballots`, in a transaction of its own) are written **the first time for that vote only**; later tries log at debug.

Alert on the counter rising or on the audit entry; one incident per vote id.

**What to do:**
1. Treat it as a security incident: someone wrote to the voting tables outside the application, or the database is damaged. Do not try to repair the seals.
2. A meeting's vote: the secretary cancels it with a reason (the cancel deletes the seals without opening them) and the committee votes again. A circulation's vote cannot be cancelled on its own: **withdraw the circulation** (its votes are cancelled, the members it went to are told) and circulate again.
3. Investigate database access around the vote's open period (who had write access to `voting_ballot`), and run a full verification of the tenant's audit chain.

## A vote cancelled after a declaration

**What happens:** when someone who has already voted on an open vote (or one waiting for the casting vote) declares an interest in its item or a parent item, and the declaration recuses them, waits for the chair's ruling, or leaves them staying without a vote, the vote is **cancelled** in the declaring transaction. The same holds when their alternate voted. A secret ballot cannot take one ballot out, so the whole vote goes.
- Officers read "Cancelled at 10:42: <name> declared an interest after voting." (`cancel_kind` VOTER_DECLARED); nobody else is told who declared. Audited `vote.cancelled`; a secret vote's seals are deleted unopened (`vote.secret_key_destroyed` with `counted: false`).
- The secretaries not recused from the item are told (`VOTE_CANCELLED_BY_RECUSAL`, in the app: "A vote at the meeting of … was cancelled: someone who had voted declared an interest. Open the vote again"). The notice names the committee and the date only.
- The ballots stay on the record and count for nothing.

**What to do (in a meeting):**
1. If the declaration asks the chair (or asks to stay without voting), **wait for the chair's ruling**: until then the declarant is treated as recused.
2. The secretary prepares a new vote on the item (**Prepare a vote**) and opens it. Everyone votes again, including those who voted before; the declarant votes or not as the ruling says (left the room: no vote; take part: votes; stay without voting: reads the vote, may not cast).

**In a circulation:** a vote cannot be opened again once the circulation is out. The rest of the circulation goes on; if the cancelled vote was its last open one, the circulation ends and its other results are released as usual. The item has no decision from it: the secretary brings it to the next meeting or a new circulation.

A declaration made **before** the person votes cancels nothing: they are simply not eligible (the recused get 404, a member staying without a vote `NOT_ELIGIBLE` `NOT_VOTING`). A declaration and a ballot at the same moment are ordered by the database (the one lock order): either the ballot lands first and the vote is cancelled, or the declaration lands first and the ballot is refused.

## Circulations: votes between meetings (E05 T7)

- **How a circulation's votes run:** circulating opens one vote per motion (refused with 409 `NO_MOTION` or `NOT_QUORATE_ELIGIBLE`, and then nothing goes out). Each closes by itself, when the last member who may vote has voted or at the deadline, never by hand (409 `CLOSES_BY_ITSELF`). The last close ends the circulation; the `minutes-release` job then numbers its resolutions and closes it. To stop a circulation, withdraw it: its votes are cancelled and the members it went to are told.
- **The sweep (`voting-circulation-sweep`):** every minute, per tenant (a platform task `voting-circulation-sweep-tenants` schedules one per active tenant). It closes the open circulation votes whose deadline has passed, each in its own transaction, then sends the deadline reminders due (`reminderHours` before the deadline; 0 is off). A failure on one vote is logged ("The circulation sweep could not close vote …; it tries again next run"), counted in `memo.voting.circulation_sweep.failed`, and retried next minute; the other votes close all the same.
- **The close after the last ballot** runs inside the ballot's transaction, to a savepoint: if it fails, the ballot stays, the vote stays open, the failure is logged and counted in `memo.voting.circulation_close.failed` (seals that do not open raise the security event above instead), and the sweep tries again at the deadline.

### A stuck sweep: "the deadline passed and the vote is still open"
1. Ballots after the deadline are refused (409 `VOTE_NOT_OPEN`), so nothing is lost while it waits.
2. **Is the sweep running?** In the scheduler table (no tenant needed):

   ```sql
   select task_name, task_instance, execution_time, picked, picked_by, last_success, last_failure, consecutive_failures, last_heartbeat
   from system_scheduled_task where task_name like 'voting-circulation-sweep%';
   ```

   `voting-circulation-sweep-tenants` should have a `last_success` within the last minute or two and an `execution_time` about a minute ahead. A `voting-circulation-sweep` row for a tenant that stays `picked` with an old `last_heartbeat`, or with `consecutive_failures` rising, is stuck or failing; its log lines say why. No rows at all, or a `-tenants` row whose `last_success` is old: the scheduler is not running on any node (see the backend's start-up log and the other jobs, e.g. `minutes-release`).
3. **Is it failing on one vote?** `memo.voting.circulation_sweep.failed` rising, with the log line naming the vote and the cause. The other due votes still close.
4. **Which votes are overdue?** As the schema owner, in a transaction with the tenant set:

   ```sql
   begin;
   set local app.tenant_id = '<tenant id>';
   select id, meeting_id, item_id, deadline_at, secret from voting_vote
   where kind = 'CIRCULATION' and state = 'OPEN' and deadline_at < now() order by deadline_at;
   rollback;
   ```

5. A secret circulation vote whose seals do not open stays open and counts `memo.voting.ballot_seal.broken` every minute (the log line and audit entry once): follow the security event above, then **withdraw the circulation** and circulate again.
6. Never close a circulation's vote by hand in the database: the decision, the end of the circulation and the release follow from the close. Fix the cause (the failing vote's log line), and the next run closes it.

### "A member says they were not reminded"
Reminders go only to those who may vote and have not voted, once per vote and person, `reminderHours` before the deadline (the type's setting; 0 turns them off), and never to a member recused from the item. The secretary may send "Remind now" at most once an hour (409 `REMINDED_RECENTLY` otherwise); it leaves out the items the secretary is recused from. `circulation.reminded` audit entries give the time and how many were reminded.
