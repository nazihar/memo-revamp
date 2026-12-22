# E09 Review rooms — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over the new flows. ASVS 5.0 chapter IDs as in E01–E04. The documents' own threats (copies, viewer, print, annotations) are the book lane's threat models, unchanged; this covers what rooms add.

## Data flows
1. A secretary creates a room, adds matters and papers, invites people, opens, extends, closes or withdraws it.
2. Invitees read the documents through their copies (E02–E04) while the room is open.
3. An invitee signs off on a matter, with step-up.
4. The committee's secretaries and chair read the tracker (not `forums.manage` alone, the owner's decision of 2026-12-22); secretaries are notified of each sign-off and at the close; invitees get opening, change and reminder notices.
5. The close timer and the reminder job.

## Threats
| # | Threat | Flow | Mitigation | ASVS |
|---|---|---|---|---|
| S1 | Someone signs off as another invitee, or a hijacked session signs off | 3 | The signer is the session's user; no on-behalf endpoint; step-up within the approval window (`stepUpToSignOff`, on by default), its time kept on the row | V6, V7, V8 |
| T1 | A sign-off is altered or deleted after the fact, or two race to supersede one | 3 | Insert-only grants; a later sign-off supersedes, never edits; unique `supersedes_id` (409 `SIGNOFF_CONFLICT`); `room.signoff` in the hash-chained audit | V8, V16 |
| T2 | A sign-off after close, or the deadline moved back to admit one | 3, 1 | Accepted only while SCHEDULED, checked in the inserting transaction with the meeting row locked; extend only to a later time; close is a guarded update | V2 |
| R1 | An invitee denies a sign-off or a comment | 3 | Audit with the comment's SHA-256, revision and step-up time; the row keeps the text | V16 |
| I1 | **An uninvited committee member, `forum.read` holder or outsider learns of a room** (lists, counts, notices, search, calendar) | 1, 4 | INVITEE is the only audience; 404 everywhere; rooms out of meeting lists, calendars, analytics and the decision register (`sits`), and out of the declarations register and its export for anyone who is not an officer of the room's committee (review B1); no meeting content in search (ADR-0061); `RecusalLeakIT`/`PaperLeakIT` with a room fixture | V8 |
| I2 | **An invitee keeps reading after close or removal** | 2 | `open` is SCHEDULED only for a room; removal ends the audience row; `BookSources.readers` drops them, so copies are not served; the viewer's open book gets 404 on its next range (E03) | V8 |
| I3 | A recused invitee reaches the matter through the room screens or the tracker | 2, 3, 4 | Eligibility and the room summary come from `PaperAccess` (ADR-0062 exclusions); the tracker leaves out matters the officer is recused from; canaries in a hidden title and a comment | V8 |
| I4 | Comments reach other invitees, emails or logs | 4 | Comments only to their author and to officers not recused; emails carry label and times only; audit and logs carry hashes and ids; a log scrub test with a canary comment | V8, V14, V16 |
| I5 | The room's title leaks through the email subject or push | 4 | Subjects and bodies name the committee and label only (`AGENTS.md §3.4`) | V14 |
| D1 | Invite or reminder floods | 1, 4 | ≤ 100 invitees, ≤ 20 matters; "Remind now" once an hour; DEADLINE reminder once per person (unique row); rate limits on sign-off | V2, V15 |
| D2 | A missed close timer leaves a room open | 5 | The timer is a db-scheduler task (survives restarts); the meeting sweep closes any room past `ends_at` | V15 |
| E1 | A member or the chair opens, extends or closes a room, or invites someone uncleared | 1 | Secretaries and `forums.manage` only (403 otherwise); invitees must be cleared for the room's level (422 `NOT_CLEARED`) | V8 |
| E2 | A room is used to issue a decision or vote outside the rules | 1 | Votes and hand decisions refuse rooms (409 `REVIEW_ROOM`); a sign-off is advisory and never released to the memo | V2, V8 |
| E3 | Comment text renders as markup | 4 | Plain text rendered by React; strict CSP | V1, V3 |
