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
| **An item or paper for named people opens to the committee** (I) | Names only narrow. With nobody left, a carried item stays behind; in the meeting itself it keeps its names. The committee's secretary, chair and `forums.manage` read it as every item of theirs, and the dialog says so. A memo's papers keep the organiser's limits. | `CommitteeRequestsIT`, `CommitteeMemosIT`, `formal-meeting.test.tsx` |
| **More goes along than was asked**: a new organiser's meeting, an item added later (I, T) | A hand-over withdraws the question; the items are fixed when it is asked. The database keeps an answer that was given. | `CommitteeRequestsIT` |
| **The committee's audit names a memo that stayed** (I) | It comes off while the meeting is still the organiser's. | `CommitteeMemosIT` |
| **A memo reaches a committee without its author's side agreeing** (I, E) | It is sent in the asker's name under the rule of ADR-0086, checked again when the secretary accepts. | `CommitteeMemosIT` |
| **Someone else answers, or two answers make two meetings** (E, T) | A secretary in office, cleared for the level, `If-Match`, the meeting's row locked. | `CommitteeRequestsIT` |
| **The links tell of a meeting someone may not open** (I) | Each link is checked against the reader's own access. | `CommitteeRequestsIT` |

## Actions without a committee

| Threat | What stops it | Test |
|---|---|---|
| **Someone outside the action reads it**, also an administrator or someone invited to its meeting (I) | Only its organiser, owner, contributors and who closed it, cleared for its level; everyone else gets 404. | `MemoActionsIT`, `MeetingActionsIT`, `m-actions.yaml` |
| **An administrator takes its task, or a substitute gets it** (E, I) | Private items are in no list of other people's tasks; reassigning, releasing and cancelling answer 404; no substitution reaches them. | `MemoActionsIT` |
| **The action tells where it is from** (I) | The row says "A memo" or "A meeting"; the name is looked up for readers of the source. | `MemoActionsIT`, `MeetingActionsIT` |
| **A hand-over opens an action above the new organiser's level** (I) | It stays with the one who has it. | `MeetingActionsIT` |
| **An action is given while the meeting changes hands** (T) | Giving takes the meeting's lock and asks again who organises it. | by reading; no test |

**Left as it is:** someone invited can copy what they read. The calendar entry carries the title and the place to the
people's own calendars, as every invitation does. Whoever
invites people learns who is not cleared for the level they chose, as they must know who can't come; it is never above
their own level. The hashes in the audit let an auditor confirm a title they already guess.

## 2. Memos at meetings and committees

| Threat | What stops it | Test |
|---|---|---|
| **A reader opens a memo to others by putting it on an agenda** (E, I) | Only its author, a co-author or an approver lets someone in, and only the people named in the answer. | `MemoOnAgendaIT` |
| **The agenda tells of a closed memo**: title, number, papers, pages (I) | The condition is part of the one paper rule, so the page, the builder, a preview, the printed agenda and the files follow it. | `MemoOnAgendaIT`, `PaperLeakIT`, `MemoAtMeetingAccessIT` (a property over answers, levels and states) |
| **Access outlives its reason**: an attachment raised, a share or a unit grant taken back (I) | Levels, shares and grants are read at every open; only a named answer is kept. | `MemoAtMeetingAccessIT` |
| **The memo's notes come along** in its final record (I) | A meeting without a committee gets the document, never the record. | `MemoAtMeetingAccessIT` |
| **The subject stays as an item's title** after the memo is gone (I) | Keeping the item needs another title while someone there may not read the memo. | `MemoAtMeetingAccessIT` |
| **A committee's wait gives an approval to the wrong person, or skips one** (E) | The people are resolved again when it has decided; approvals given stay. | `ForumInRouteTest`, `ForumInRouteProperties` |
| **Someone below its level is let in** (E) | They are never asked about, and an answer cannot name them. | `MemoOnAgendaIT` |
| **Someone removed or invited later keeps or gets an earlier answer** (I) | An answer counts for the people named who are at the meeting now. | `MemoOnAgendaIT` |
| **The question tells the memo's people about a private meeting** (I) | They see who organises it, the date and the people asked about; never its title. | `MemoOnAgendaIT` |
| **The memo tells its readers of a meeting** (I) | Only people who may open the meeting see it, unless the organiser ticks "Show this on the memo", which is off. | `MemoOnAgendaIT`, `take-to-meeting.test.tsx` |
| **Papers of a withdrawn memo are read at the meeting** (I) | Its papers close on every revision. | `MemoOnAgendaIT` |
| **A discussion passes for an approval** (S) | Nothing at a meeting changes the memo's route; the memo's page says that it is not an approval. | `SendMemoToForumIT`, `memo-on-an-agenda.spec.ts` |
| **Reminders as spam** (D) | Once a day for an item. | `MemoOnAgendaIT` |

**Left as it is:** "A new meeting" fills in the memo's subject as the meeting's title, as drawn. Everyone invited reads the
title, also before they may read the memo; the form says so for as long as the title is the subject, and it can be changed.
Lowering an attachment's level does not reopen it for someone at the meeting: the item keeps the level it came with.
