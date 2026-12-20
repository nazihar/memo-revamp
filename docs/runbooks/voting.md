# Voting

**When:** a committee votes by secret ballot, someone asks "who voted how?", "can you recount the secret ballot?" or "why won't the vote close?", or a `vote.ballot_seal_broken` event is raised. Background: ADR-0076 (voting; the sealed secret ballot, option S3), ADR-0028 (the key-encryption key), Phase 5 E05 `design.md` ("The secret ballot (T5, as built)") and `threat-model.md` (I1–I6). Meetings and declarations are in [meetings-and-agendas.md](meetings-and-agendas.md); decisions and resolutions in [minutes-and-resolutions.md](minutes-and-resolutions.md).

> This runbook starts with the secret ballot (E05 T5). The rest (pass rules, a stuck circulation sweep, a vote cancelled after a recusal) comes with E05 T10.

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
