# Boards: memos and meetings work together (feature 32)

Drawings for the owner's approval before the screens are built, in three sets: meetings, memos, actions. The build plan wins over a drawing.

```bash
node docs/design/web-ui/memo-meeting/meetings.mjs out/meetings
node docs/design/web-ui/memo-meeting/memos.mjs out/memos
node docs/design/web-ui/memo-meeting/actions.mjs out/actions
```

A last argument draws one picture only, for example `4-`. `common.mjs` holds the pieces of this feature, on top of `../feature-updates/kit.mjs`. The pink numbers are notes, not part of a screen.

## What the pictures don't show

**Meetings**

- The committee field lists the committees the person is secretary of. Someone who is secretary of none sees only "No committee", with a hint that a committee can be asked later.
- "Send invitation" schedules the meeting and publishes its agenda in one step. After that, a change to the agenda waits under "Send the changes". The email carries no agenda text, as today.
- "Add a memo" (pictures 2 and 3) comes with lane 2. Lane 1 leaves the button out until then.
- Inviting someone after the invitation went out sends theirs at once. Removing someone asks first.
- What was agreed is seen by the organiser only until "Share what was agreed". This needs a stored "shared at" on the meeting. Before sharing, edits replace the text. After sharing, an edit is a new entry that refers to the one it corrects, and everyone who can read the meeting can open the earlier wording.
- An action given during the meeting goes to its owner at once. It does not wait for the sharing.
- "A paper above your level" gives no name, page count or level, and the API sends none of them.
- An organiser can only be someone cleared for the meeting's classification. The hand-over picker leaves others out; the administrator's says "Not possible for this person" without the level.
- "Meetings without an organiser" also lists past meetings, because corrections and open actions still need an organiser.
- "Make it a committee meeting": the secretary sees the request's title, agenda and guests, because the organiser chose to send it. Nobody else in the committee sees it before it is accepted.
- Someone invited whose level is below the committee's is not carried over as a guest. The organiser is told who.
- No attendance register, quorum, vote, minutes, board book or director mode on a meeting without a committee: the tabs are absent, not empty.

**Memos**

- "Take to a meeting" shows for every reader of the memo. Its "A committee" choice shows only for the author, co-authors and approvers, and only once the memo has been submitted. A reader's choice of a meeting goes through the confirmation when somebody invited can't read the memo.
- Someone who may share the memo (author, co-author, approver) is never asked to confirm their own choice: adding it is the confirmation, and it is recorded the same way, with the people it covers.
- "Shall they see this memo?" names the organiser, the date and the people, not the meeting's title or agenda: the person answering may not be invited.
- Until it is confirmed, the API sends "A memo" with no title, number or papers to the people it does not cover yet. This is checked at every read, for the papers too.
- Someone below the memo's classification stays out after a confirmation as well. The request lists only people whose level allows it, and the organiser sees who is left out.
- "See what changed" for an invited person compares only the papers they could open, never the note sheet.
- "Tell them" sends one notice with a link, and marks the change as told, so the button goes away until the next change.
- "Keep as a plain item" cuts the link to the memo and keeps the title, the time and the presenter.
- The Meetings card on the memo page is left out by the server, not hidden by the page, for readers who were not invited and where "Show this on the memo" is off.
- "For a decision" with a fixed route: the choice is absent and the text says that the memo type decides who approves.

**Actions**

- "Verify" stays the word everywhere, as for committee actions. "Close the action" and "Send it back" replace the choice inside a dialog only for actions without a committee.
- Without a committee an action is sent straight away. There are no drafts, no "By the next meeting" and no action taken report.
- "Where from" for someone who can't open the source reads "A meeting" or "A memo", with no title, number, date or link. The API sends none of them.
- When a meeting is handed over, its open actions go with it: the new organiser verifies them, and the timeline says so.
- An action from a memo is verified by the person who gave it. If their account is closed, the memo's author verifies it.
- "Ask for a new date" goes to the person who gave the action. The owner of their own action changes the date directly.
- An action closed by its own owner carries that fact in the timeline and the audit, so a report can tell it from a verified one.
- An action given on an agenda item that is a memo shows on the memo page only for readers who may open the action.
