# Voting

**When:** a committee votes by secret ballot, someone asks "who voted how?", "can you recount the secret ballot?" or "why won't the vote close?", a circulation's vote stays open past its deadline, or a `vote.ballot_seal_broken` event is raised. Background: ADR-0076 (voting; the sealed secret ballot, option S3), ADR-0028 (the key-encryption key), Phase 5 E05 `design.md` ("The secret ballot (T5, as built)") and `threat-model.md` (I1–I6). Meetings and declarations are in [meetings-and-agendas.md](meetings-and-agendas.md); decisions and resolutions in [minutes-and-resolutions.md](minutes-and-resolutions.md).

> This runbook covers the secret ballot (E05 T5) and circulations (E05 T7). The rest (pass rules, a vote cancelled after a recusal) comes with E05 T10.

## Secret ballots

- **Off by default.** A committee type allows them only when its voting policy says `secretBallot: ALLOWED` (maker-checker, like every type change). A motion marked secret on a type that does not allow it is refused (422 `SECRET_NOT_ALLOWED`).
- **What is kept:** who voted (their ballot row and the `ballot.cast` audit entry: seat, person, time, second factor). How they voted is kept only **sealed** until the vote closes: encrypted under a key made for that vote, which is itself encrypted under the installation's key-encryption key (KEK). Nobody can read a seal before the close: not the secretary, the chair, an administrator, an auditor, nor a database reader without the KEK.
- **At close** the seals are opened and counted, then every seal and the vote's key are deleted in the same transaction (`vote.secret_key_destroyed`). From then on only the counts exist. The same happens when a tie waits for the chair's casting vote. A cancelled secret vote deletes them without opening them.
- **Only counts are shown,** during the vote ("n of m have voted") and after it; the decision names nobody as dissenting or abstaining. Nobody records a secret ballot for someone else (409 `SECRET_BALLOT`).
- **Few voters:** with fewer than three who may vote, the secretary is warned at open (`FEW_VOTERS`): the counts can then show how each voted (so can a unanimous result). That is inherent in any secret ballot.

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
**What it means:** at close, a seal did not open: it was changed in the database, copied from another seat or vote, or deleted. The close failed and rolled back; the vote is still open with its seals; the error log names the vote and how many failed (never a seat or person); the counter `memo.voting.ballot_seal.broken` went up.
**What to do:**
1. Treat it as a security incident: someone wrote to the voting tables outside the application, or the database is damaged. Do not try to repair the seals.
2. The secretary cancels the vote with a reason (the cancel deletes the seals without opening them) and the committee votes again.
3. Investigate database access around the vote's open period (who had write access to `voting_ballot`), and run a full verification of the tenant's audit chain.

## Circulations: votes between meetings (E05 T7)

- **How a circulation's votes run:** circulating opens one vote per motion (refused with 409 `NO_MOTION` or `NOT_QUORATE_ELIGIBLE`, and then nothing goes out). Each closes by itself, when the last member who may vote has voted or at the deadline, never by hand (409 `CLOSES_BY_ITSELF`). The last close ends the circulation; the `minutes-release` job then numbers its resolutions and closes it. To stop a circulation, withdraw it: its votes are cancelled and the members it went to are told.
- **The sweep (`voting-circulation-sweep`):** every minute, per tenant (a platform task `voting-circulation-sweep-tenants` fans it out). It closes the open circulation votes whose deadline has passed, each in its own transaction, then sends the deadline reminders due (`reminderHours` before the deadline; 0 is off). A failure on one vote is logged ("The circulation sweep could not close vote …"), counted in `memo.voting.circulation_sweep.failed`, and retried next minute; the other votes close all the same.

### "The deadline passed and the vote is still open"
1. Ballots after the deadline are refused (409 `VOTE_NOT_OPEN`), so nothing is lost while it waits.
2. Is the sweep running? Look for `voting-circulation-sweep` executions in `system_scheduled_task` and for `memo.voting.circulation_sweep.failed` rising. If the counter rises, the log line names the vote and the cause.
3. A secret circulation vote whose seals do not open stays open and raises `vote.ballot_seal_broken` **every minute** until handled: follow the security event above, then **withdraw the circulation** (a circulation's vote cannot be cancelled on its own) and circulate again.
4. Never close a circulation's vote by hand in the database: the decision, the end of the circulation and the release follow from the close.

### "A member says they were not reminded"
Reminders go only to those who may vote and have not voted, once per vote and person, `reminderHours` before the deadline (the type's setting; 0 turns them off), and never to a member recused from the item. The secretary may send "Remind now" at most once an hour (409 `REMINDED_RECENTLY` otherwise). `circulation.reminded` audit entries give the time and how many were reminded.
