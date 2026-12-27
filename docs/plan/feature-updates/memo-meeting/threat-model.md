# Memos and meetings together: threat model

## 1. Meetings without a committee

What is protected: that such a meeting exists, who is in it, its papers and what was agreed. Assumed as already in place:
sessions and MFA, tenant isolation (RLS), upload scanning, encrypted files, the audit chain.

| Threat | What stops it | Test |
|---|---|---|
| **Someone not invited opens it**, also an administrator, a reader of all committees or an auditor (I) | `MeetingAccess` decides from the meeting's own organiser and invited people. Every endpoint answers as for an unknown id: 404, same body. | `OpenMeetingAccessIT` for every endpoint that names a meeting |
| **It shows somewhere else**: lists, search, saved searches, registers, analytics, live updates, emails (I) | Queries for others go through the committee-only ports. Notices name the organiser and the date, not the title. | `OpenMeetingAccessIT` |
| **The audit tells what was talked about** (I) | Ids and dates only; every text is stored as its SHA-256. | `OpenMeetingAccessIT` |
| **A paper above someone's level** (I) | Checked at every read. They learn that one exists, no name, pages or level. Its file answers 404. | `OpenMeetingAccessIT`, `PaperLeakIT` |
| **Someone removed goes on reading** (I) | Access is read from the current list at each request. A stream already open ends within about five minutes and carries ids and revision numbers only. Invitations sent again and cancellations leave them out, and the file that takes the event off their calendar has no title or place. | `OpenMeetingAccessIT`, `OpenMeetingEdgesIT` |
| **What was agreed is read before it is shared** (I) | The server sends it to the organiser only; the people invited get an empty list until then, everyone else a 404. | `OpenMeetingsIT` |
| **What was agreed is changed later and denied** (T, R) | After sharing the table takes new rows only; the earlier wording stays readable, with its author and time. | `OpenMeetingsIT` |
| **A meeting is taken over** (S, E) | Only the organiser hands over, only to someone invited, active and cleared. Two at once: one wins (`If-Match`). An administrator may only while the organiser's account is closed or they are not cleared for the meeting, asked again under the lock. Each change is kept and audited, and the new organiser is told. | `OpenMeetingsIT` |
| **An administrator reads through the hand-over** (I) | It answers the date, the people's names and whether each is possible, without the reason. | `OpenMeetingAccessIT` |
| **An administrator closes an account, or lowers a clearance, to take a meeting** (E) | That change needs the administrator's own right and code, the hand-over needs `forums.manage`; both are audited, and the meeting goes only to someone already invited, who may be the administrator. Accepted: the former organiser stays invited and is not told. | audit assertions |
| **Invitations as spam** (D) | At most 100 people, also when invited one at a time, which is rate limited; one idempotency key makes one meeting; reminders wait between sendings. | `OpenMeetingsIT`, `OpenMeetingEdgesIT` |
| **A discarded draft tells the people on its list** (I) | Discarding it takes them off: it stays its organiser's alone. | `OpenMeetingEdgesIT` |
| **Two changes at once: handing over and inviting, removing, editing the agenda or uploading** (T, E) | Each takes the meeting's or the agenda's lock and asks again who organises it; an upload asks again when it is stored. | `OpenMeetingEdgesIT` |
| **Many such meetings crowd out a committee's reminders** (D) | The hourly sweep reads them apart. | `OpenMeetingEdgesIT` |

## 2. Making a meeting formal

| Threat | What stops it | Test |
|---|---|---|
| **A committee's people read the meeting before it is theirs** (I) | Asking opens nothing. The secretary's card has the title, date, people and counts, never an item or a memo. | `CommitteeRequestsIT`, `CommitteeMemosIT` |
| **An item or paper for named people opens to the committee** (I) | Names only narrow. With nobody left, a carried item stays behind; in the meeting itself it keeps its names. | `CommitteeRequestsIT` |
| **A memo reaches a committee without its author's side agreeing** (I, E) | It is sent in the asker's name under the rule of ADR-0086, checked again when the secretary accepts. | `CommitteeMemosIT` |
| **Someone else answers, or two answers make two meetings** (E, T) | A secretary in office, cleared for the level, `If-Match`, the meeting's row locked. | `CommitteeRequestsIT` |
| **The links tell of a meeting someone may not open** (I) | Each link is checked against the reader's own access. | `CommitteeRequestsIT` |

**Left as it is:** someone invited can copy what they read. The calendar entry carries the title and the place to the
people's own calendars, as every invitation does. Whoever
invites people learns who is not cleared for the level they chose, as they must know who can't come; it is never above
their own level. The hashes in the audit let an auditor confirm a title they already guess.
