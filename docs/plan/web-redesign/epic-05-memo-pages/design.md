# E05 Memo pages — design

> **Scope:** `../overview.md §2` E05 and §3 (E05), the design defects in §4 that sit on memo pages (D8, D9), and the API rows tagged E05 in §5: NOTES 10–11, X4, X5, X6 and X7. X13, the co-editor avatars, is "not now".
>
> **Builds on:** E01 (ADR-0071, ADR-0072), E02's kit (`web/src/components/README.md`) and E03's frame (sidebar, top bar, `staticData.back`, page states, step-up).
>
> **Source:** the boards in the "A memo's life" and "Memo pieces" groups:
> - `Memo`, `Sent`, `Returned`, `Approved`, `Closed`, `Rejected`, `Withdrawn`, `Cancelled`, `Discarded`, `Draft`, `NewMemo`, `Imported`, `Document`;
> - `MemoParts`, `MemoDialogs`, `StepUp`;
> - each one's phone board;
> - `Rules.dc.html` §5 ("Memo pages"), §6 and §7;
> - `NOTES.md` (NOTES 10–11 and the behaviour notes on next task, since you last looked and unread);
> - `IMPROVEMENTS.md` 1–3.
>
> **Backend:** six expand-only changes (§13); one ADR, ADR-0073.
>
> **Delivery:** the plan rides in T7's PR (owner's rule, 2026-11-29); every E05 worktree branches from the plan commit (`tasks.md`).

## 1. Goal
Every memo page after submission has one layout:
- the header;
- an outcome bar once the memo has ended;
- the five tabs;
- a right column whose first card depends on the state, then the approvers, committees and people with access.

The draft is one page of stacked sections with its readiness checklist. The imported memo and the document page follow their boards.

Decisions run in the kit's form dialog. They offer "Open my next task after this", and the header shows the queue position with J and K. A memo opened before starts with "Since you last looked", and its new notes carry "New". The API records the visit and gives inbox and watching rows `unread`, for E04 to show.

Nothing the app does today is removed (§15).

## 2. What exists and what replaces it
| Today | After E05 |
|---|---|
| `MemoPage.tsx`: two columns of `Section` cards (details, document, attachments, links, note sheet; holders, committees, route, co-authors, final record, access, interests) and a toolbar of every allowed action, fixed at the bottom on phones | `page/MemoReadPage` (header, outcome bar, tabs, right column; §4) for every status but DRAFT; `draft/DraftPage` (§10); `ImportedMemo` on the same parts (§11). `MemoPage` only chooses among the three |
| `ActionDialog`: 18 kinds, fields in `useState`, refusals sent to a page toast | `decide/DecisionDialog` on TanStack Form (`FormDialog form`): remark, target, rich or plain, and refusals in its "Not done" alert (§7) |
| After a decision that leaves the task: back to `/inbox` | Next task (§8) |
| Route: the initiator's entries as text; holders and due date in a separate card | `RouteProgress` from `MemoView.progress` (X4): each step's state, who and when, and the committee step with the meeting's date |
| People with access: Approvers, Copies "n people · n read", Shared | Authors, Copies, Shared with (D9), with "Approvers on the route can read it too." |
| Co-authors and interests: inline pickers in the card | A list in the right column, each with its add dialog (Rules §6: no forms inside cards) |
| Linked memos: an inline form | The Linked memos tab with a "Link a memo" dialog |
| New memo and Edit: `useState` forms | `FormPage` and `FormDialog` on TanStack Form; `?followsUp=` (X5) |
| Back link "Back to Inbox" (E03 T8, static) | "Back to {where the reader came from}" (§4.1) |
| `LoadingState`, an empty state for 404, `ErrorState` | `PageSkeleton`, `pageStateFor` with `MissingState` ("This memo does not exist, or you cannot see it.") |
| Memo strings in the core catalogue | The `memoPage` catalogue part for `/memos` (research Q6) |

## 3. The page model
`page/memo-page-state.ts` turns the memo into what the page shows. It is a pure function, `pageModel(view, me)`, tested over every status and viewer.

| Status | Who reads | Outcome bar | Overview starts with | Right column first card |
|---|---|---|---|---|
| IN_REVIEW | holds a DECIDE task | — | Since you last looked (if any) | **Your decision** |
| IN_REVIEW | holds an OPINION or CLARIFY task | — | Since you last looked; the question asked | **Your opinion** / **Your answer** |
| IN_REVIEW | initiator or co-author | — | Since you last looked | **Waiting for approval** |
| IN_REVIEW | anyone else (approver later, copy, shared, unit reader) | — | Since you last looked; a copy says "You received a copy…" | — (the route comes first) |
| RETURNED | initiator or co-author | amber (`warn`): "Returned to you on {date}", "by {name}, {position}, at step {n} of {m}", "Change it and resubmit. Approvals in this round will need to be given again." (the `Returned` board draws it, though the memo has not ended) | **What to change** (the return remark) | **Back with you** |
| RETURNED | others | amber: "Returned to its author on {date}", the same "by …" line | What to change | — |
| APPROVED | any | green: "Approved on {date}", "Final decision by {name}, {position}", "{n} of {n} approvers · {n} rounds · {n} days from first submission" | Final record, Final decision | **Approvals** |
| CLOSED | any | grey: "Closed on {date}", "by {name} · approved earlier … by …", "Its work is done; nobody can act on it again." | Closing remark, Final record, Final decision | **Approvals** |
| REJECTED | any | red: "Rejected on {date}", "by {name}, {position}, at step {n} of {m}", "Nobody can act on it again." | Reason for rejecting; Trying again (Start a follow-up memo) | **Approvers · Stopped at step {n}** |
| WITHDRAWN | any | grey: "… by {name}, while it waited at step {n} of {m}", "The approval ended for good." | Reason for withdrawing; Trying again | Stopped at step {n} |
| CANCELLED | any | grey: "… by {name}, administrator, while it waited at step {n} of {m}" | Reason for cancelling; If the request still stands | Stopped at step {n} |
| DISCARDED | initiator | grey: "Discarded on {date}", "by you", "It was never submitted, so it has no number and no approvals." | If you still need it (New memo) | Planned approvers · Never submitted |
| DRAFT | initiator or co-author | the draft page (§10) | | |
| IMPORTED | any reader | neutral: "Created and decided in an earlier system; not verified by this system." | §11 | Legacy approval history |

- The phrase "at step {n} of {m}" comes from `progress`, the remark from history.
- Ended memos then show "The record": "Kept as it stood when it was {rejected}…", "Only approved memos get a final record PDF."
- A copy, a share and a unit reader never see task cards, as today: `allowedActions` decides every button (Rules §1, "the server is the truth").

## 4. The layout (T7)
### 4.1 Header
- **Back link.** "‹ Back to {page}" from the route's `from` search value:
  - `tasks`, `drafts`, `sent`, `closed`, `watching`, `team` and `actions` give "Back to Inbox", to that tab;
  - `search` gives "Back to Search", which returns through history, so the words stay in the fragment;
  - `home` gives "Back to Home";
  - `notifications` gives "Back to Notifications";
  - `committee:{forumId}` gives "Back to {committee}";
  - otherwise "Back to Inbox".

  The page draws it (`page/BackLink`); the route drops `staticData.back`.
- **Queue slot** (T13): "1 of 7 in My tasks" with previous and next icon buttons ("Previous task: {subject}", "Next task: {subject}").
- **Title.** The subject (h1) and the status badge.
- **Reference line.** In Geist Mono for the reference ("Unnumbered: gets its number when submitted" on drafts), then the type, "Round {n}" (from round 2, or always on the in-review boards) and the classification.
  - While a committee holds the memo: "· With the {committee}".
  - A memo raised from a committee action says so above the overview (`MemoOrigins`, unchanged).
- **Page actions,** right of the title:
  - the Watch toggle ("Watch" / "Watching", `aria-pressed`) from `FollowToggle`, restyled;
  - "Edit details" (EDIT);
  - "Close memo" (CLOSE, initiator of an approved memo);
  - **More options** (`ResponsiveMenu`, "More options for {reference}"), holding:
    - Claim and Release (CLAIM, RELEASE; the boards dropped them from the task card, overview §3), each with its hint ("Others can act on this too" / "Let others take it");
    - "Raise classification" (RECLASSIFY, imported memos);
    - on phones, Watch.

  More options is hidden when it would be empty.

### 4.2 Outcome bar
`overview/OutcomeBar` (T12).
- A full-width `Alert` with the tone of §3: `ok` for approved, `danger` for rejected, `warn` for returned, `neutral` for the rest. Its title is the sentence with the date, then the "by …" line, then the second sentence.
- It sits under the header and over the tabs.
- Status is always words (the badge and the sentence), never colour alone.

### 4.3 Tabs
- Always these and in this order (Rules §5): **Overview, Note sheet, Attachments, Linked memos, History**. The imported memo has Overview, Original documents, Linked memos and History.
- The kit's `Tabs` with the `underline` look.
- The tab is in the address (`?tab=notes`), so a link can open the note sheet, with `activateOnFocus={false}`.
- **Counts** from `MemoView.counts` (X7), only when above zero (T17). An empty tab says what will appear:
  - "Notes appear here as people work on the memo.";
  - "Supporting files appear here.";
  - "Memos this one refers to, follows up or supersedes appear here, and memos that refer to it.";
  - History is never empty.
- Phones: see §4.5.

### 4.4 Right column
- 320–380 px from 1024 px. Between 860 and 1023 px it drops below the content (Rules §5).
- In order:
  1. the state's card (§6);
  2. Approvers (`RouteProgress`);
  3. Committees (when there are papers);
  4. People with access;
  5. Co-authors (while the memo is a draft or returned, or when it has any);
  6. Declared interests (while editable, or when it has any; D9).

  Nothing else (Rules §5).
- The Final record sits in the Overview of approved and closed memos, as the boards draw it.

### 4.5 Phones (< 640 px)
- **One column.** The header (reference and badges first, then the subject, then "{type} · Round {n} · From {initiator}"), then the state's card, then the rest.
- **In review** (`MemoPhone`, `SentPhone`):
  - the tabs scroll as pills (`TabsList look="pills"`);
  - the decisions sit in a bottom bar: Return and Approve, and "⋯" with Reject ("Ends the memo"), the hand-ons and Declare an interest;
  - the bar has the safe-area inset.
- **Returned and ended** (`ReturnedPhone`, `ApprovedPhone`, `RejectedPhone`, …): rows for Note sheet, Attachments, Linked memos and History. Each is a link to `?tab=…`, which shows that part with "Back to the memo", and carries a one-line summary (T17):
  - "8 notes over 2 rounds";
  - "3 files";
  - "Follows up CR/2025/0388" (the first link);
  - "Submitted 11 Nov · rejected 17 Nov" (from `submittedAt`, `endedAt` and the status);
  - "Returned 10 Nov".
- The two phone patterns are the boards'. The Rules text says rows on every memo page; that is defect D13 (§16).

### 4.6 Loading and failure
- `PageSkeleton` while the memo loads.
- `pageStateFor(error, { missing })` on failure: 404 and 403 give `MissingState` with the memo's words (Go to Inbox, Search memos), anything else `ErrorState` with the reference.
- A part that fails alone (the note sheet, attachments, committees, the final record, the visit) shows `SectionError` in its place, with its own sentence: "The note sheet could not be loaded. The rest of the memo is fine."

## 5. Overview by state (T12)
In order, and only what applies:
1. **Copy notice** for `readingAs = COPY`: "You received a copy of this memo for information. You cannot act on it." (unchanged).
2. **Since you last looked** (§9, T14).
3. **The lead card:**
   - **What to change** (returned): the return remark, its author, position, time and "on document version {n}".
   - **Reason for rejecting / withdrawing / cancelling** with its author line.
   - **Closing remark.**
   - **Trying again:** "A {rejected} memo cannot be resubmitted. Start a new memo; it is linked as a follow-up of {reference}, so readers see {this decision and its reason | why this one stopped}." with **Start a follow-up memo** (`/memos/new?followsUp={id}`, X5, T10). Cancelled says "If the request still stands".
   - **If you still need it** (discarded): "A discarded draft cannot be submitted, restored or linked. Start a new memo and copy what you need from this document." with New memo.
   - **Final decision** (approved, closed): the last approval's person, position, decision, time and remark.
   - **The question** for an OPINION or CLARIFY task: who asked, when, the question.
4. **Final record** (approved, closed): `FinalRecord`, restyled to the board.
   - The file card with Download and Open.
   - The PDF/A check with "Valid PDF/A · veraPDF, profile PDF/A-2u".
   - The SHA-256 with Copy.
   - "Combines the approved document (version {n}), the {n} approvals, the note sheet and the {n} attachments in one file. No earlier versions."
   - Its pending and failed states.
   - Earlier versions and "Make a new version" (MemoParts §7) as today.
5. **Document.**
   - The file, "Version {n} · {size} · uploaded {date}", and Open (the document page, read mode) and Compare versions.
   - On a returned memo: "Changed since return" when its version is newer than the one returned, plus Edit in the browser (EDIT_DOCUMENT, not on phones), Upload a new version (UPLOAD_DOCUMENT) and "Compare with version {n}".
   - Ended memos say which version it is: "the version that was rejected", "the version every approval in round {n} was given on".
6. **Details:** `MemoDetails` as a definition list, with "Edit" on a returned memo (EDIT).
7. **Latest note:** the newest note with "Open note sheet" (the tab), not on ended memos.

## 6. The right column's cards (T11)
**Your decision** (a DECIDE task):
- the step ("{step} · step {n} of {m}") and the due badge (Rules §7 wording, solid red only when overdue);
- the decision buttons from `allowedActions` at 36 px: Approve or Recommend (primary), Return, Reject (outline with red text; destructive only inside its dialog);
- "⋯" (`ResponsiveMenu`, "More decisions") with Send back, Ask a question, Ask for opinions, Forward and Delegate, each with its one-line hint (`Memo` board);
- "Declare an interest" as a link-styled button with "You can no longer approve this memo";
- a blocked task says why (no clearance, inactive, unresolved), as today;
- a shared task says "Others can act on this too", "You claimed this task" or "Claimed by {name}", as today; Claim and Release are in More options (§4.1);
- `role="toolbar"`, named "Your decision", keeps the arrow keys between its buttons.

**Your opinion / Your answer** (OPINION, CLARIFY): "Give your opinion" or "Answer" (primary) and the waiting line ("Waiting for an answer").

**Waiting for approval** (initiator or co-author, in review):
- "Step {n} of {m} · round {r}";
- the holder's avatar, name and position, "Has it since {time}" and the due badge; "With the {committee}" while a committee holds it;
- **Recall to change it** (RECALL) with "Nobody has acted in this round yet. Recall it to change and resubmit.";
- **Withdraw** (WITHDRAW) with, when recall is gone, "Approvers have already acted in this round, so it can no longer be recalled. Withdrawing ends the approval for good."

**Back with you** (returned, initiator or co-author):
- "Only you and your co-authors can change it now.";
- **Changed since it was returned**, three lines each ticked or not, with "(changed)" or "(not changed)" for screen readers:
  - Document: "Version {n} uploaded", or "Still version {n}, as returned";
  - Attachments: "{n} added", from `addedAt` after the return, or "No new files";
  - Details and approvers: unchanged or changed, from history after the return;
- "Nothing has changed yet. You can still resubmit, but the request above will probably come back." when nothing changed;
- **Resubmit** (RESUBMIT) with "Starts round {r+1} with {first holder}.";
- **Withdraw memo** (WITHDRAW).

**Approvals** (approved, closed): the round and "on document v{n}", then each stamp:
- person, time, position, decision, the factors ("Password + authenticator") and "Acting for {name}";
- the footnote "Each approval is stamped with who, as which position, when, how they signed in and the document version. The stamps cannot be changed."

**Approvers** (`RouteProgress`, from `progress`). Its header is one of:
- "In order · round {n}" (in review);
- "Round {n} results are shown for reference; everyone acts again in round {n+1}." (returned; plus Edit when EDIT_ROUTE);
- "Stopped at step {n}" (ended);
- "Never submitted" (discarded).

Each step is a numbered marker with a line to the next, the step's title, who, and the state line:

| `progress` state | Line |
|---|---|
| DONE | "{Recommended \| Approved} · {time}"; a group: "Recommended by {name} · {time}" |
| CURRENT | "Waiting for you · overdue 1 day" (the viewer); "Has it · {due}" (someone else); "Has it since {time}" |
| CURRENT, committee | "Waits for the committee's decision" and "Meeting of {date}" when the submission has a meeting |
| UPCOMING | "Not yet"; a committee step with a meeting: "Not yet · meeting of {date}" |
| RETURNED | "Returned it · {date}" |
| REJECTED | "Rejected · {time}" |
| STOPPED | "Was waiting · {withdrawn \| cancelled} {time}" |
| NOT_REACHED | "Not reached" |
| PLANNED | "Planned" |

The current step is marked with words, not colour alone. The meeting date comes from the forum submissions read (research Q1).

**Committees:** `MemoCommittees`, restyled (MemoParts §10). It is unchanged in content.

## 7. Decision dialogs (T8)
- **One component,** `decide/DecisionDialog`. It is the kit `FormDialog` with `form` (`useAppForm`): `noValidate`, errors under the fields, a refusal in the "Not done" alert, and the button never disabled for a mistake.
- **The keys and the toast.** The `Idempotency-Key` is made when the dialog opens and reused on every retry, including through step-up. A success closes it with "Done." and the page's refresh.
- **No page toasts for refusals.** `DOCUMENT_BEING_EDITED`, conflicts (409, 412: "This memo changed meanwhile. It has been reloaded; check it and try again." with the memo refetched), `doa-missing` and route problems become the alert's text or a field's.

| Kind | Title | Lead | Fields | Remark | Rich remark | Leaves the task | Step-up |
|---|---|---|---|---|---|---|---|
| approve | Approve {ref}? | You approve document version {n}. You may be asked to confirm it is you. | Remark | optional | yes | yes | when the server asks |
| recommend | Recommend {ref}? | You recommend document version {n}. The next step gets it with your recommendation. | Remark | optional | yes | yes | — |
| return | Return {ref} to its author? | Say what needs to change. They can resubmit it. | Remark | required | yes | yes | — |
| reject | Reject {ref}? | The memo ends here. Say why. | Remark | required | yes | yes | — |
| sendBack | Send {ref} back? | The step you choose runs again, and the steps after it too. Say why. | Send back to (Select of `sendBackTargets`), Remark | required | no | yes | — |
| forward | Forward {ref}? | The person you choose holds the step instead of you. | Person, Remark | required | no | yes | — |
| delegate | Delegate {ref}? | The person you choose acts for you; the step stays yours. | Person, Remark | optional | no | no | — |
| ask | Ask about {ref}? | You can decide once your question is answered. | Person, Remark | required | no | no | — |
| refer | Ask for opinions on {ref}? | You keep the task and decide when you are ready. | People (up to 10, "{n} of 10 chosen"), Remark | required | no | no | — |
| answer | Answer the question on {ref} | Whoever asked can decide once you answer. | the question quoted, Your answer | required | no | yes | — |
| opinion | Your opinion on {ref} | It goes into the history for whoever decides. | the request quoted, Your opinion | required | no | yes | — |
| recuse | Stand aside from {ref}? | Say what your interest is. The task leaves you and the step goes to someone else. | Remark | required | no | yes | — |
| submit | Submit {ref}? | from the draft page | Covering note | optional | yes | — | — |
| resubmit | Resubmit {ref}? | Starts round {n}… | Covering note | optional | yes | — | — |
| withdraw | Withdraw {ref}? | Withdrawing ends the approval for good. Say why. | Reason | optional | yes | — | — |
| recall | Recall {ref}? | It comes back to you to change and resubmit. | Remark | optional | no | — | — |
| discard | Discard the draft? | an `AlertDialog`; "Discard the draft" / "Keep it" | — | none | — | — | — |
| close | Close {ref}? | Its work is done; nobody can act on it again. | Closing remark | optional | no | — | — |

- **Wording.** The titles, leads and labels are `MemoDialogs`' where it draws them, otherwise today's catalogue. Withdraw has one wording on every page (D8).
- **Remarks.** "Remark *" or "Remark (optional)", the placeholder, "Goes on the note sheet with your name and position." and "0 / 4,000". A rich remark uses the note editor (`NoteEditor`, lazy) inside `field.CustomField`.
- **Phones.** On phones every dialog is the kit's bottom sheet with the action first (E02).
- **Next task (T13).** The dialogs that leave the task take an optional `nextTask` prop. It adds the checkbox "Open my next task after this" and the line under it: "Next: {subject} ({n} of {m} in My tasks)", or "This is your last task in My tasks."

## 8. Next task (T13, after E04 T6)
- **Queue context.** It comes from E04's `features/inbox/queue.ts` (E04 design §6, research Q3); E05 builds no queue of its own.
  - A memo opened from a My tasks row (or from Home's Needs your decision) carries `queueState(queue)` in the router's history state, never in the URL.
  - `useOpenedFrom()` reads it back.
  - `useMyTasksQueue(queue, myTask.id)` gives `position`, `total`, `previous` and `next`, the neighbours that can be acted on, skipping restricted and blocked tasks. It reads the list's own query, fetching the next page by cursor.
- **The header.** "{position} of {total} in My tasks". Previous and next are icon links to the neighbours, carrying the same state. **J** opens the next task and **K** the previous, outside text fields, with no modal open and no modifier key.
- **After a decision that leaves the task:**
  - With the box ticked, the page opens the next task with the toast "{Approved} {ref}. Opening your next task: {subject}."
  - With it unticked, it stays and the toast offers "Open next task" and "Back to Inbox".
  - After the last task: "That was your last task: My tasks is clear." and back to Inbox.
- **The choice.** Remembered as `PREFERENCE_KEYS.nextTask` (`memo.nextTask`; on by default, `off` stored), which E04 T5 adds to `lib/preferences.ts`, read through `useNextTaskChoice`.
- **Without a queue.** A memo not opened from My tasks has no queue: no position, no checkbox. After a decision that leaves the task, the page goes back to where the reader came from (§4.1).

### 8.1 Parts the reading pane uses (E04 T13)
E04's reading pane (E04 design §7) composes E05's parts outside the memo page. They are exported from `features/memo/index.ts` and take no route context:

| Export | Task | Contract |
|---|---|---|
| `useMemoView(memoId)` | T7 | The memo's query (`getMemoOptions`) and the `pageModel` of §3 |
| `MemoHeader` | T7 | `view`, plus optional `queue` (position, previous, next) and `compact` (no back link, no page actions) |
| `SinceCard` | T14 | `memoId`; it makes the visit itself (`useVisit`). `firstTime` shows "First time you open it." with the reader's last action ("{step}: you {verb}.") instead of nothing. The pane mounts it only after the selection has rested (E04: 300 ms), so running down the list records no visits |
| `DecisionBar` | T11 | The decision card's buttons, its "⋯" and the dialogs (T8): `view`, `onDecided(taskId, next: MemoView)`, `hideNextTask` (no "Open my next task after this"; the caller decides what opens next) |

The memo page uses the same parts, so the pane and the page cannot drift.

## 9. Since you last looked and unread (T1, T2, T14)
### 9.1 The visit
- `since/useVisit(memoId)` posts `POST /memos/{id}/visits` once per page visit. The `visitId` is made once per mount of the memo route, so React's double mount repeats the same visit.
- The answer is kept for the visit (`staleTime: Infinity`, no refetch on focus), so the card and the New tags stay while the person reads.
- After it answers, the client invalidates My tasks and Watching, so their dots clear.
- A failed visit shows nothing, neither card nor tags, and the page works; it is not a `SectionError`.

### 9.2 The card
At the top of the Overview when `previousSeenAt` is set and something changed:
- the header line "{date}, when you {returned it | approved it | last opened it}";
- "You asked: "{remark}"" when the reader's last action had a remark;
- then, each when present:
  - "Resubmitted by {name} · {time} "{remark}"";
  - "Document: version {a} → version {b}" with "{n} changes" and Compare (the compare dialog with those versions);
  - "Attachment added {title}" with Preview, one line per attachment; restricted ones read "{n} restricted attachments added";
  - "{n} new notes" with "{names} {recommended it | approved it …}" from the decisions, and Read (the Note sheet tab).

The card is a `section` named "Since you last looked".

### 9.3 New tags
The note sheet takes `newSince` (the previous visit). A note by someone else created after it carries "New", a badge with the word, also read out.

### 9.4 Unread (T2, after E04 T1 and T2)
- `InboxItem` and `WatchingItem` gain `unread: boolean`, on every list that returns them:
  - `GET /inbox/tasks`;
  - E04's `POST /inbox/tasks/query`;
  - `GET /inbox/watching`.
- T2 edits the files E04 T1 and T2 rewrite (`MemoInbox.kt`, E04's `InboxQuery.kt`, `MemoListStore.kt`, `MemoWatches.kt`, `MemoWatchStore.kt`, `TaskQueryStore.kt`), so it starts from `master` after both have merged.
- E04 T12 draws the dot and the heavier subject, with "Unread" for screen readers.

## 10. Draft, new memo, edit details
### 10.1 The draft page (T18)
Stacked sections, no tabs (Rules §5). The right column holds the readiness checklist and the right-column parts.

**Header.** "Draft", "Unnumbered: gets its number when submitted" (or "numbered when finally approved"), the type and classification, and "Edit details".

**Document:**
- with no file: two choices, "Start from the template" (FILL_FROM_TEMPLATE, "Fills the {type} template with this memo's details. You can still upload your own file.") and "Upload a Word file" (`FileUpload`, "Drop it here or choose a file. Checked for viruses before it is stored.");
- with a file: its card with Edit in the browser, Upload a new version, and Compare when there are two or more;
- phones read only: "Editing the document needs a computer; on a phone you can read it."

**Approvers** (`RouteEditor` restyled, on the kit; EDIT_ROUTE):
- "In order. Each gets the memo after the one before has approved it.";
- numbered rows with kind (Position, Group, Person), title and "Now {holder}"; Move up, Move down and Remove buttons named by the entry;
- "Add approver" (a menu: A person, A position, A group, with their hints), each opening its picker dialog;
- an **unsaved bar**: "Unsaved changes", Undo and "Save approvers";
- **"Who approves this?"** opens the DoA dialog (`DoaPreviewDialog` restyled: version, rule, groups with "needed" and "your route has");
- when the DoA preview names an uncovered member (X6): "The delegation of authority for {rule} ends with the {position}. Without them, submitting is refused." with **Add {position}**, which adds a position entry, still unsaved.

**Details** (the type's fields as a definition list):
- an empty required field says "Needed before you submit" with "Add" (Edit details, focused on that field);
- an empty optional field says "Not given (optional)".

**Optional parts,** a list of rows, each with its summary and one action:
- Attachments (Add file);
- Linked memos (Add link);
- Co-authors (Add);
- Copies (Copy to…);
- Shared with (Share);
- Declared interests (Add).

Each opens the same dialog as on the memo page (§12).

**Readiness checklist** (right column, `role="list"`), each line "(done)" or "(to do)" for screen readers:
- "Subject, type and classification";
- "Details" ("All required fields filled" / "{field} is still empty");
- "Document" ("Version {n} · Word" / "Start from the template or upload a Word file");
- "Approvers" ("Save your changes to the approvers" / "{n} approvers, delegation of authority met" / "{position} is required for this amount").

The title is "Ready to submit", "1 thing before you submit" or "{n} things before you submit".
- The checklist reads the memo, the type form (required fields), the DoA preview (re-read after the route is saved) and the route's unsaved state. There is no new endpoint.
- "Only you and your co-authors can see this draft."

**Submit for approval** stays enabled (Rules §6).
- When the list is not done, pressing it moves focus to the checklist, and the note says "Finish the list above to submit."
- When it is done, it opens the submit dialog ("Goes to {first holder} first."). Server refusals (`doa-missing`, document, route) come back in the dialog's alert.
- **Discard draft** opens the `AlertDialog`.

### 10.2 New memo (T10)
- `FormPage` on TanStack Form, capped at 760 px (Rules §6), "Start with the type and subject. You add the document and the approvers next."
- **Memo type:** `MemoTypeChooser` as a `field.CustomField`: card radios up to six, a Combobox above, with "{numbering} · Asks for details".
- **Subject:** "Readers see this first in their inbox. Keep it short and specific."
- **Classification:** a `SelectField`, "The type's default ({level})" first, then the levels up to the person's clearance; "At least the type's default, and at most your own clearance."
- **"{type} details":** `MetadataFields` through `field.CustomField`, "You can save the draft with gaps; every field not marked optional is needed before you submit."
- "Saved as a draft. Nobody else sees it until you submit."; Cancel and **Create draft**.
- **Aside:** "From draft to decision" (four numbered steps, the last from the type's numbering moment).
- **`?followsUp={id}`** (X5):
  - reads the memo, shows "Follows up {reference} · {subject}" above the form with "Remove";
  - preselects its type;
  - sends `followsUpId`.
  - A refused target shows the alert "That memo cannot be followed up." and the form stays.
- `MemoTypeChooser`'s props stay, since `features/actions/FollowUpMemos.tsx` uses it, and so do `MetadataFields`' (the memo-type editor's preview uses it).

### 10.3 Edit details (T10)
`EditMemoDialog` on `FormDialog form`, a side sheet (`side="end"`) since it holds the type's fields:
- Subject;
- Classification ("Fixed once the memo is submitted.");
- the type's fields.

It sends `If-Match` with the memo's version; a conflict is its alert.

## 11. Imported memo and the document page
**Imported** (T19), `Imported` board:
- The header's More options holds "Raise classification" (RECLASSIFY); "Correct a legacy detail" (CORRECT_LEGACY) is a page action.
- The neutral bar: "Created and decided in an earlier system; not verified by this system." and "Imported {date} from "{source}", row {n}. Read only: no approvers, decisions or notes here."
- Tabs: Overview, Original documents, Linked memos, History.
- **Overview:** the main original's card, Legacy details with "Corrected" marks, and Corrections ("The legacy record stays as given; each correction is added with its reason and who made it.").
- **Original documents:** Main and Annex rows, with "Download only" (TIFF) and "Restricted original" (not cleared).
- **Right column:** Legacy approval history ("Imported, not verified by this system."), The record ("No final record: for an imported memo the original documents are the record."), Access.
- The Correct and Reclassify dialogs are already on TanStack Form and step-up; they are restyled only.
- The test ids `imported-memo`, `imported-badge` and `legacy-original` stay.

**Document page** (T9), `Document` board:
- "Back to the memo" as `page/BackLink`, the title "Editing {ref}" or "Reading {ref}", and "{file} · {version line}" with the save status.
- A Version Combobox (read mode) and Compare versions, and "Done" (edit mode), which closes the editor and returns.
- The note "Changes save on their own. Closing saves them as version {n+1}. The memo cannot be submitted while the document is open here."
- The failed state: "The editor could not be opened." and "Your document is safe. Try again, or download it and upload a new version from the memo page.", with Try again and Download.
- No co-editor avatars (X13, not now).

**Step-up** (T9), `StepUp` board:
- The dialog already uses the kit `InputOTP` and the password variant.
- **Checking:** the field locks and the button reads "Checking…".
- **Too many attempts:** an alert inside the dialog, "Too many attempts. Wait a minute and try again.", with Confirm still pressable (Rules §10).
- A wrong code keeps the digits and says "That did not match. Try again." under the boxes.
- After Confirm the original call carries on with the same key; Cancel returns to the dialog that asked, with what was typed (today's behaviour, now tested).

## 12. Memo parts (T15, T16, T17), `MemoParts`
**People with access** (D9):
- **Authors:** initiator and co-authors, with "(you)".
- **Copies:** a person, position or list, with "{kind} · {n} people · {at submit | after approval}" and Sent, After approval or Not sent ("Copies due after approval are not sent: it was rejected.").
- **Shared with:** the person, "by {name} · until {date}", the reason as the second line, and Revoke (`share.canRevoke`).
- Then "Approvers on the route can read it too.", "Copies can be changed again if the memo comes back to you." (in review, initiator), and the buttons Share, Copy to… and "Copies and receipts".
- Dialogs:
  - Share (unchanged form);
  - **Copy to** (moved onto `FormDialog form` with an array field; "When to send to {name}" as a Select per row; Add a person, Add a position, Add a distribution list);
  - **Copies and receipts** (a `DataTable` in a `list` dialog: person, via, Sent {time}, Opened {time} or "Not opened yet", "Not sent: not cleared").

**Co-authors:**
- the list, with "You are a co-author: you can edit the document and the attachments." for a co-author;
- "Add a co-author" opens a dialog: Person, "Type at least two letters of a name or title.";
- Remove (initiator, draft).

**Declared interests:**
- the list (name, time, "stood aside", reason), or "Nobody has declared an interest.";
- "Declare interest" opens a dialog: Person and Reason, required (EDIT).

**Attachments tab:**
- the rows with type, size and version;
- a classification Select per row while editable ("Classification of {title}");
- Preview, Download and Remove buttons named by the file;
- restricted rows: "Restricted attachment · Classified above your clearance.";
- upload progress ("Uploading · 62%");
- "Add an attachment · Or drop files here. PDF, images, Word, Excel, PowerPoint, OpenDocument, text or ZIP; up to 50 MB." while editable.

**File preview:** Ready (pages), Loading, "The preview is being prepared. Try again in a moment.", and "This file cannot be previewed. Download it to open it." The props stay for the minutes and template users.

**Linked memos tab:**
- "Follows up", "Refers to" and "Supersedes" rows (kind, subject, reference, status badge, remove when `removable`);
- "Linked from" rows;
- **Link a memo** (`canLink`) opens a dialog: Memo number ("The number of a memo you can open."), How it relates (a `RadioField` of the three kinds);
- `targetReference` refusals go under the field.

**History tab** (new: `MemoHistory`, from `getMemoHistory`): a row per action, "{time} · {who} {what}" with "Round {n}", newest first. The actions are worded as today (`actionLabels`).

**Note sheet** (T16):
- "Newest first. Entries cannot be edited; a correction is added as a new note." on a live memo; "Read-only: nothing can be added to a finished memo." on an ended one;
- rounds with "Round {n} · Current round" or "Earlier round: its approvals no longer count";
- each note's avatar, name, position, action and time, with "New" (§9.3);
- the authenticated approval with Check;
- a correction under its note ("Corrected ↓", "Correction of an earlier note");
- "Write a note" opens `WriteNoteDialog`, moved onto `FormDialog form`. The draft autosave, mentions, files and "Share and mention" are kept;
- the Correct dialog (Note, Reason) and the Check dialog are restyled.

## 13. API changes (T1–T6), all expand-only
| # | Change | Endpoint / view | Who may call | Audit |
|---|---|---|---|---|
| T1 (NOTES 10) | The visit and the changes since | `POST /api/v1/memos/{id}/visits`, body `{ visitId: uuid }` → `MemoVisitView{ previousSeenAt?, changes? }` | A reader of the memo (`MemoReadable`); otherwise 404 | None (ADR-0073) |
| T1 | News | `memo.news_at`, set by `MemoNews.touch(memoId, actorId)` in the transaction of each news kind | — | (the change's own audit) |
| T2 (NOTES 11) | Unread | `InboxItem.unread`, `WatchingItem.unread` (required booleans), on `GET /inbox/tasks`, E04's `POST /inbox/tasks/query` and `GET /inbox/watching` | The list's own rule | — |
| T3 (X4) | Route progress | `MemoView.progress: List<StepProgressView>` | Readers of the memo, as the route today | — |
| T4 (X7) | Counts and dates | `MemoView.counts{ notes, noteRounds, attachments, links }`, `MemoView.submittedAt?`, `MemoView.endedAt?`, `AttachmentView.addedAt?` | As the memo | — |
| T5 (X5) | Follow-up on create | `MemoRequest.followsUpId?: uuid` on `POST /api/v1/memos` | `memo.create`, and the target readable by the creator | `memo.created` and `memo.link.added` in one transaction |
| T6 (X6) | Who is missing | `DoaPreviewGroupView.members: List<DoaMemberView{ kind: POSITION\|ROLE, id, title, holder?: Named, onRoute: Boolean }>`; the same `members` on `DoaSimulationGroup` | Unchanged: the initiator (preview); `workflow.doa.manage` / `.approve` (simulator) | — |

**`MemoVisitView.changes`:**
```json
{
  "mine": { "kind": "RETURN", "at": "…", "remark": "Please attach a collateral valuation…" },
  "resubmissions": [{ "by": { "id": "…", "name": "Tanvir Ahmed" }, "at": "…", "remark": "Added the revised…" }],
  "decisions": [{ "by": { … }, "kind": "RECOMMEND", "at": "…" }],
  "document": { "fileId": "…", "from": 2, "to": 3 },
  "attachments": [{ "id": "…", "title": "Panel valuation report, October 2026.pdf" }],
  "restrictedAttachments": 0,
  "notes": { "count": 3, "authors": [{ … }] }
}
```
- `changes` is `null` on a first visit, and when nothing changed.
- Everything listed is by others than the reader and after `previousSeenAt`.
- Attachments above the reader's clearance are counted, never named.
- `mine` is the reader's latest workflow action with its remark, if any.

**`StepProgressView`:**
```json
{ "ordinal": 3, "of": 5, "round": 2, "title": "Head of Credit", "who": [{ "id": "…", "name": "Farhana Rahman" }],
  "mode": "ANY", "state": "CURRENT", "outcome": null, "actedBy": null, "actingFor": null, "actedAt": null,
  "since": "…", "dueAt": "…", "forum": null }
```
- `state`: DONE, CURRENT, UPCOMING, RETURNED, REJECTED, STOPPED, NOT_REACHED or PLANNED.
- `outcome`: APPROVED, RECOMMENDED, RETURNED or REJECTED.
- `forum`: `{ id, name, waits }` for a committee step.
- The steps are the current round's for a live memo and the last round's for an ended one. A draft or discarded memo gives the initiator's route as PLANNED.
- They come from a new published query, `WorkflowQueries.progress(instanceId)` (the workflow module owns `workflow_step` and `workflow_task`), merged in `memo/internal/MemoProgress.kt` with the route entries' titles. A vacant position's `who` is empty, and the client says "Position holder".

**Tenancy and RLS.** One new table, `memo_last_seen` (ADR-0073):
- RLS ENABLE and FORCE, with the policy `USING / WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))`, as `meeting_reader_state`;
- `tenant_id` first in the PK and in the FK index;
- `REVOKE DELETE, TRUNCATE … FROM memo_app`.

The visit runs in `inTenant` (read-write). The reads stay in `readInTenant`.

**Migrations.** `memo/V21__last_seen.sql` (T1) adds the table and `ALTER TABLE memo ADD COLUMN news_at timestamptz`. It is nullable, with no backfill: `NULL` means no news since the release, so a release with old and new nodes together is safe. Old nodes do not set `news_at`; during a rolling deploy a change on an old node shows no dot. That is accepted, since it lasts minutes. No other E05 task migrates. E04 adds only `workflow/V19`, so the two do not collide.

**Background work.** None. Every write is in the request's transaction.

## 14. Performance budget
| What | Budget | Volumes | How |
|---|---|---|---|
| `POST /memos/{id}/visits` | p95 ≤ 100 ms | 1,000,000 `memo_last_seen` rows; a memo with 200 actions, 200 notes, 30 attachments, 20 document versions | One upsert on the PK (HOT); five indexed range probes after `previous_seen_at`. `MemoVisitPerformanceIT`, `load` stage |
| `GET /inbox/tasks`, first page | p95 ≤ 150 ms (today's `INBOX_BUDGET_MS`) | 10,000 open tasks, 300 for the reader, with seen rows | `unread` from a LEFT JOIN on the PK in the summaries query. `MemoPerformanceIT` |
| `GET /inbox/watching`, first page | p95 ≤ 150 ms | 10,000 watched memos | The same join. `MemoPerformanceIT` (new case) |
| `GET /memos/{id}` | p95 within 20 ms of today's figure (recorded in the log by T3 and T4 before and after) | A memo with 5 rounds and 40 steps | `progress` from the instance already loaded plus one step and task query; `counts` as one query with four scalar sub-selects on `(tenant_id, memo_id, …)` indexes |
| The memo page | First route unchanged (NFR P5 ≤ 250 KB gzip); the memo route chunk recorded per task | — | The note editor, the decision dialogs, the compare worker, the PDF viewer and the step-up stay lazy |
| `EXPLAIN` | Reviewed for the visit's probes and the two list queries | Seeded volumes | Recorded in the log |

## 15. What the boards leave out, kept
- **Claim and Release, and shared and blocked tasks:** the More options menu and the decision card (§4.1, §6).
- **Raise classification** on imported memos (More options).
- **"Fill from the template"** only while the draft has no document (FILL_FROM_TEMPLATE), as today.
- **The stale-fields note** ("No longer on the form") under Details.
- **Earlier final record versions** and "Make a new version" (MemoParts §7).
- **The DoA preview** for a resubmission (RESUBMIT), not only on the draft.
- **"Raised from action"** origins, and committee papers on the memo.
- **The phone's read-only document,** and Download beside Open.
- **The note sheet's draft autosave,** mentions with "Share and mention", and the files on notes.
- **Linked from.**
- **The answer and opinion tasks** and the waiting line.

## 16. Design defects (fixed in the boards or NOTES at the close, T20; recorded in the log)
| # | Where | Problem | Fix |
|---|---|---|---|
| D8 | `Sent` vs `Returned` | "Withdraw" and "Withdraw memo" | "Withdraw" everywhere, from the catalogue |
| D9 | `MemoParts` vs the state boards | People with access grouped two ways; Co-authors and Declared interests only on MemoParts | Authors, Copies, Shared with; both panels in the right column when they have entries (§4.4) |
| D13 | `Rules` §5 vs `MemoPhone`, `SentPhone` | The Rules say phones show rows on every memo page; the in-review phone boards draw pill tabs and a decision bar | Follow the boards (§4.5) and correct the Rules text |
| D14 | `Draft` | The board's Submit does nothing until the list is done (`openSubmit` checks `ready`), against Rules §6 ("the submit button stays enabled and says what is missing") | Enabled; pressing it moves focus to the checklist (§10.1) |
| D15 | `Memo`, `Sent` vs the app | The boards' toggle says "Watch" / "Watching"; the app says "Follow" and "Following · Unfollow" (`follow.*`), while its Inbox tab is already "Watching" | The boards' words, one toggle with `aria-pressed`; the reason ("you acted on it") stays as its hint. No board change |

## 17. Tests and guards
- **Component tests:**
  - `pageModel` over every status and viewer (§3's table as a test table);
  - each card's buttons from `allowedActions`;
  - the dialogs: remark rules, targets, refusal in the alert, key reused through step-up, focus;
  - next task, on a mocked `useMyTasksQueue`: the position, the next task after a decision, the last task, the J and K guards, the preference;
  - `DecisionBar` with `onDecided` and `hideNextTask`, outside the memo page, as E04 T13 mounts it;
  - since: the card's lines, New tags, a failed visit showing nothing;
  - the draft checklist;
  - the new-memo form with `followsUp`;
  - axe on each.
- **Backend:**
  - `MemoVisitIT`, `MemoUnreadIT` (inbox and watching), `MemoProgressIT` (every state in §6's table, the committee step, a vacant position), `MemoCountsIT`, `MemoFollowUpIT`, `MemoDoaPreviewIT`;
  - `MemoLastSeenCrossTenantIT`;
  - `RlsMetaTest` picks up the table;
  - performance as in §14.
- **E2E:**
  - `e2e/smoke/memo-page.spec.ts` (T7, extended by T11–T19): every state page at 1280 and 390 px in light, dark and Arabic, with axe and the CSP fixture;
  - `next-task.spec.ts` (T13), `since.spec.ts` (T14);
  - the existing journeys updated where their labels move (`tasks.md`).
- **Visual:** baselines are re-rendered at T20 (mode `all`). The nightly visual job fails on the memo pages until then.

## 18. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `features/memo/MemoPage.tsx` | T7 owns it (it only chooses the page); T18, T19 one line each | Later tasks do not restructure it |
| `features/memo/page/MemoReadPage.tsx` (the slots: header actions, outcome, overview parts, tabs, aside cards, phone bar) | T7 owns; T11–T17 fill one slot each | One line per slot; merge `master` often |
| `routes/_shell/_signedIn/memos.$memoId.tsx` (`validateSearch`: `tab`, `from`) | T7 | T13 uses history state, not the search |
| `routes/_shell/_signedIn/memos.new.tsx` (`followsUp`) | T10 | — |
| `features/memo/decide/DecisionDialog.tsx` | T8 owns; T13 adds the `nextTask` prop; T18 opens it for submit and discard | Additive props only |
| `features/memo/notes/NoteSheet.tsx` | T16 owns; T14 adds the `newSince` prop | One prop |
| `features/memo/memo-messages.ts` | Frozen: new strings go in each folder's `*-messages.ts` with `memoPage.*` ids; unused `memo.*` ids removed at T20 | — |
| `src/i18n/catalogue-parts.json` | T7 adds `memoPage` (routes `/memos`) | — |
| `i18n/messages/en.json`, `ar.json` | all web tasks | `pnpm --filter web i18n` after merging; `ar.json` by unioning keys |
| `lib/preferences.ts`, the Web Storage tests and `security.spec`'s storage list | **E04 T5** adds `nextTask`; E05 adds no key | E05 only reads it |
| `features/inbox/queue.ts` (`queueState`, `useOpenedFrom`, `useMyTasksQueue`) | **E04 T6** owns it; T13 only imports it | A change E05 needs goes to E04's owner |
| `features/memo/index.ts` (the exports of §8.1) | T7 creates it (`useMemoView`, `MemoHeader`); T11 (`DecisionBar`) and T14 (`SinceCard`) add a line each | E04 T13 imports from here only |
| `features/memo/memo.test.tsx` | **E04 T5** moves its inbox tests out; T8 moves its dialog tests to `decide/decide.test.tsx`; T11 and T18 their parts | Each moves its own `describe`; the file is deleted when empty |
| `e2e/cycle.ts` (`memoAction`) | T11 (decisions move into the card and its "⋯") | Others call it; nobody else edits it |
| `e2e/smoke/memo-page.spec.ts` | T7 creates; T11–T19 append | Append, don't reorder |
| Backend `memo/internal/MemoViews.kt` (`MemoView`) | T3 (`progress`), T4 (`counts`, dates) | New fields only; merge `master` before regenerating |
| Backend `memo/internal/MemoStore.kt` (`applyWorkflow`), `MemoNotes.kt`, `MemoAttachments.kt`, `MemoDocuments.kt`, `MemoClosing.kt` | T1 (`MemoNews.touch`) | One call each |
| Backend `MemoInbox.kt`, `InboxQuery.kt`, `MemoListStore.kt`, `MemoWatches.kt`, `MemoWatchStore.kt`, `workflow/internal/TaskQueryStore.kt`, `InboxItem`, `WatchingItem` | **E04 T1 and T2** first (NOTES 1–5, 8, X1), then T2 | T2 starts from `master` after E04 T1 and T2 have merged; new fields only |
| Backend `MemoControllers.kt` (`MemoRequest`) | T5 | T1's endpoint is its own `MemoVisitsController.kt` |
| Backend `workflow/internal/DoaMatcher.kt`, `memo/internal/MemoDoaController.kt`, `workflow/internal/DoaAdminController.kt` | T6; E07 later (acting-for) | — |
| Backend `workflow/WorkflowQueries.kt` | T3 (`progress`) | — |
| `memo/V21__last_seen.sql` | T1 | No other E05 task migrates |
| `contracts/openapi.json`, `web/src/api/generated/**` | T1–T6 | Never hand-merged: after merging `master`, regenerate (`./gradlew` OpenAPI task, then `pnpm --filter web generate:api`) |
| This folder's `log.md`, `docs/adr/README.md` | all | Append |
| `e2e/visual/memo.spec.ts`, `imports.spec.ts`, `memo-types.spec.ts` and their baselines | T20 only | — |
