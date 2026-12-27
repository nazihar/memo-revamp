# Memos and meetings together: design

Item 32 of the feature list. Built in three lanes: 1 meetings without a committee (this part), 2 memos connected to
committees and meetings, 3 actions and moving a meeting to a committee. Each lane adds its own part here.
Boards: `docs/design/web-ui/memo-meeting/`.

## 1. Meetings without a committee (ADR-0085)

**Rule of the owner:** every feature is open to everyone; a restriction comes from a condition, here the committee.

### Data (`meeting` V15)
| Table | What is new |
|---|---|
| `meeting` | `forum_id` and `type_version` may be null; `organiser_id`; `agreed_shared_at`. A check allows a committee or an organiser, never both or neither. |
| `meeting_agreed` | What was agreed per item. After sharing it is append-only (trigger); a correction names the row it corrects. |
| `meeting_organiser_change` | Each hand-over: from, to, by whom, when. |
| `meeting_item` | `memo_added_by` and the confirmation columns, for lane 2. |

### Who may do what
| | Organiser | Invited | Anyone else, whatever they hold |
|---|---|---|---|
| Draft | everything | nothing: 404 | 404 |
| Invitation sent | everything | page, agenda, papers within their level, replies, calendar | 404 |
| In progress | writes what was agreed | sees that it runs | 404 |
| Held | shares it, corrects it | reads the agenda, the papers and, once shared, what was agreed | 404 |
| Organiser's account closed, or not cleared any more | | as before | `forums.manage`: date and people's names, and may pass it on |

A paper above the reader's level counts in `hiddenPapers` and nothing else of it is told. Removing someone ends their
access at once. Handing over keeps the former organiser invited.

### Interfaces
| Endpoint | |
|---|---|
| `POST /api/v1/meetings` | create, with people and first items; `send: true` also sends the invitation. All of it or nothing. Refused people come as `people[i]`. |
| `POST /meetings/{id}/send` | schedules it and publishes the agenda in one step |
| `GET /meetings/{id}/agreed`, `PUT …/items/{itemId}/agreed`, `POST …/agreed/share` | what was agreed |
| `POST /meetings/{id}/hand-over` | to someone invited |
| `GET /admin/users/{userId}/left-meetings`, `POST …/{meetingId}/pass-on` | closed accounts, and organisers not cleared any more |

Every other meeting endpoint works as for a committee's where it makes sense, and answers 409 `NO_COMMITTEE` to someone who
sees the meeting where it does not (quorum, votes, minutes, board book, declarations).

Modules: `OpenMeetings` is the port. `Meetings` and `MeetingViewers` never return a meeting without a committee.
Events: `MeetingOrganiserChanged(from, to)`, `MeetingChange.ORGANISER`, `MeetingChange.AGREED`.

### Screens (`web/src/features/meetings`)
| Where | What |
|---|---|
| `schedule/`, `/meetings/new` | one Schedule a meeting page; the committee is a field, "No committee" unless one is chosen |
| `MyMeetingsPage` | committee or organiser as a column; the answer as text, or Reply |
| `open/`, `/meetings/$meetingId` | the page before, during and after the meeting; chosen by `committee.ts` (`hasCommittee`) |
| `agenda/` | the same agenda builder, with the steps "Send invitation" and "Send the changes" |
| `features/access/LeftMeetings` | on the page of a person who organises meetings they can no longer run |

Where the screens differ from the boards is in `log/lane-1.md`.

## 2. Memos at meetings and committees

Rules and data: ADR-0086 (forum V14, meeting V16).

### Who sees what of a memo on an agenda without a committee
| | Reads the memo, or was allowed | Waiting or refused | Below its level |
|---|---|---|---|
| Item | title, "Memo", purpose, papers | "A memo", purpose, and that its papers are closed | a line without a title, not that it is a memo |
| The memo's page, notes, history | only with the memo's own access | no | no |

The organiser who may not read it sees "A memo" too and can take it off.

### Interfaces
| Endpoint | |
|---|---|
| `GET /forums/names` | the active committees within the reader's level, names only |
| `POST /memos/{id}/forum-submissions` | sends the memo to a committee for discussion |
| `GET /memos/{id}/meetings` | who waits for an answer, and the meetings it is on, each as far as the reader may know |
| `POST /memos/{id}/meetings` | puts it on the agenda of a meeting the reader runs |
| `POST /memos/{id}/meetings/{itemId}/answer` | "Allow" or "Don't allow" for the people named |
| `POST /meetings/{id}/items/{itemId}/memo/remind`, `/tell`, `/keep` | the organiser's: remind once a day, tell of a change once, keep a withdrawn memo's item without it |
| `GET /meetings/{id}/guests/{userId}/memos` | before inviting: how many memos this person cannot read, and who would be asked |

Modules: `MemoAtMeetings` (memo) and `CommitteeMemos` (forum) are the ports. `ItemMemoAccess` decides who is let in; `ItemMemoRule` is
part of `PaperAccess`; `MemoFollowing` listens to the memo's events and publishes the revision with its new papers.

### Screens
| Where | What |
|---|---|
| `web/src/features/memo/meeting` | the dialog, "Shall they see this memo?", the Meetings card |
| `web/src/features/meetings/memo` | the memo on an item: its card, who waits, changed, withdrawn |
| `meetings/agenda`, `meetings/schedule` | picking a memo, ticking its papers, `/meetings/new?memo=<id>` |

Where the screens differ from the boards is in `log/lane-2-memos.md`.

### A committee in the approvals
`ForumAsks` (workflow engine) holds the approver's step and opens a committee step of its own; `POST /memos/{id}/forum-submissions`
with `purpose: DECISION` and the question starts it, for the approver whose turn it is (`ASK_COMMITTEE`). On a route the
author picks a committee where they pick a person. `HeldPeople` finds who holds the step when the committee has decided.
Rules: ADR-0086.
