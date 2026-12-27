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
| **Someone removed goes on reading** (I) | Access is read from the current list at each request; the live stream closes. | `OpenMeetingAccessIT` |
| **What was agreed is read before it is shared** (I) | The server sends it to the organiser only; others get a 404 from its endpoint. | `OpenMeetingsIT` |
| **What was agreed is changed later and denied** (T, R) | After sharing the table takes new rows only; the earlier wording stays readable, with its author and time. | `OpenMeetingsIT` |
| **A meeting is taken over** (S, E) | Only the organiser hands over, only to someone invited, active and cleared. Two at once: one wins (`If-Match`). An administrator may only while the organiser's account is closed. Each change is kept and audited, and the new organiser is told. | `OpenMeetingsIT` |
| **An administrator reads through the hand-over** (I) | It answers the date, the people's names and whether each is possible, without the reason. | `OpenMeetingAccessIT` |
| **An administrator closes an account to take a meeting** (E) | The account's closing and the hand-over are both audited, need the administrator's own rights and code, and give the meeting only to someone already invited. | audit assertions |
| **Invitations as spam** (D) | At most 100 people; one idempotency key makes one meeting; reminders wait between sendings. | `OpenMeetingsIT` |

**Left as it is:** someone invited can copy what they read. The calendar entry carries the title and the place to the
people's own calendars, as every invitation does.
