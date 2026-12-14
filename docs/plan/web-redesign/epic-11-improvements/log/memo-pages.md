# 2026-12-13/14: the memo pages and the Inbox, built live

The owner reviewed the memo pages and the Inbox in one session on the local stack. Each round went suggestions → the canvas → the app, on one branch (`redesign/memo-pages`) and one PR. The boards are on the canvas (version 1797246114-f84b) and in `docs/design/web-ui/canvas/`.

## Owner's decisions
2026-12-13:
- **New memo** asks only for the type and the subject, with the classification line. The type's details move to the draft.
- **The draft** has three steps: details, document, approvers. More options starts closed, and the submit panel is slim. "Start from the template" fills the document from the details (ADR-0048, amended below).
- **The pages after submission:**
  - the approver's reading layout (a task banner and the approvers as they stand);
  - the author's status view (a timeline of the progress, with the planned steps from a dry run of the workflow);
  - the returned memo (what changed since the return);
  - the ended memo (how it ended, the approvers and the parts).

2026-12-14:
- **Later approvers get no access before their step** (no early visibility).
- **Watch only sends notifications.** A memo's authors (the initiator and co-authors) always follow it and get no Watch control. Stopping is refused with 409 `AUTHOR_FOLLOWS`, and a bulk action answers "not allowed". The control is **visible**: a bell toggle beside ⋯ on the memo page for everyone else, and on every Ongoing and Ended row. The owner could not find it inside ⋯.
- **The Inbox's tabs, by purpose:**
  - **Waiting for you** includes the memos sent back to you, under "Sent back to you" above the tasks.
  - **Drafts** shows drafts you started or co-author.
  - **Ongoing** and **Ended** list every memo you have a part in: author, approver, opinion, copy, shared, kept informed, committee. A "Your part" column and filter say which.
  - **Committee actions** (renamed from "My actions") and **Team** stay.
  - The Watching tab is gone.
  - The owner turned down task-like labels (To do / In progress / Done), "Concluded" and "Archive". "Ended" was my pick; "Past memos" is the fallback.
- **Every tab has search and filters that fit it.** Desktop shows the search, filter chips, a sort where the list has more than one order, and Clear filters. Phones show the search, a Filters bottom sheet and the sort. When nothing matches, the tab says "Nothing matches." and offers Clear filters.
- **Outlines:** the sort looks like a filter that has a value (solid, strong border), because a sort always has one. A filter chip is dashed only while nothing is chosen.

## Built
Backend:
- `V25__authors_follow.sql`: the `COAUTHORED` reason, plus a backfill that makes every native memo's authors follow it. The initiator follows from creation, and each co-author from being named.
- `POST /api/v1/inbox/memos/query` (`MyMemos`, `MyMemoStore`, `MyMemoList`) serves Drafts, Ongoing and Ended, plus the memos sent back for Waiting for you. Each row gives the reader's part, whether it waits for them, where it is, and the watch and unread flags.
  - Filters: words (subject or reference), part, status, type, watching and "ended within".
  - The reader's part comes from `memo_participant` and from the workflow's new `WorkflowInvolvement` (`InvolvementStore`).
  - Ended no longer lists discarded drafts.
- Waiting for you's query (`InboxQuery`, `TaskQueryStore`) gains "Asks you to" (`actions`) and "From" (`from`, whoever handed the memo on).
- `POST /api/v1/inbox/team/query` adds words to the Team list.
- `POST /api/v1/me/actions/query` adds words and RAG to Committee actions. The SQL stays in `ActionAccess` under its architecture rule.
- Words travel only in POST bodies (AGENTS.md §3.4). Each search with words spends an `INBOX_FILTER_PER_USER` token. An unreadable body gets a 422 naming its field, through `common.web.unreadableBody`.
- `PlannedSteps` plans a draft's route with a dry run of the newest published definition. New memos start without a document.
- `GET /inbox/watching` and `GET /memos` (the old boxes) are still served. The web no longer reads them; removing them is carried.

Web:
- `ListFilters`: the shared toolbar, with the search, the chips, the phone's Filters sheet, the sort and Clear filters.
- `MemoListTab` (Drafts, Ongoing, Ended), `ReturnedMemos`, `memo-list.ts`, and the new `inbox-params` tabs and parameters.
  - The filters go in the query string; the words go only in the `#q=` fragment.
  - Old addresses move over: `sent` → Ongoing, `closed` → Ended, `watching` → Ongoing. Old `from` values on the memo page move the same way.
- Waiting for you, Team and Committee actions moved to the toolbar:
  - Waiting for you: Asks you to, Memo type, Due, From, and the sort;
  - Team: words, and Person as an extra filter;
  - Committee actions: words and RAG.
- `FollowToggle` is the bell beside ⋯. The ⋯ menu lost its Watch item.
- Home: the "in review" tile opens Ongoing narrowed to your memos in review. "Returned" opens "Change and resubmit". "Your memos" links to Ongoing.
- "My tasks" is now "Waiting for you" wherever it was named. The sidebar's Inbox badge counts what that tab counts: the open tasks plus the memos sent back ("Inbox, 5 waiting for you").
- "Asks you to: Change and resubmit" with nothing sent back says "Nothing matches." with Clear filters, rather than showing nothing.
- In Arabic, the sent-back remark, "You asked" and the resubmitted line isolate the names, dates and quoted words, so English inside an Arabic sentence keeps its order.
- Arabic for every new message. Watch is متابعة throughout, and 112 keys left from the old tabs were pruned.

## Not in this round
- The memo lists have one order (the latest change first), so Drafts, Ongoing and Ended have no sort.
- Search matches the subject and reference, not people's names.
- The Drafts board's "step x of 3" column is not stored, so Drafts shows when the draft last changed instead.

## Tests
- Backend: `MyMemosIT` (new), and new cases in `InboxQueryIT`, `TeamViewIT`, `ActionClosureIT` and `MemoWatchIT` (authors cannot stop). The architecture tests pass.
- Web: `memo-lists.test.tsx` (new) covers the Ongoing columns and the bell, the address and the fragment, the Ended and Drafts bodies, the returned group, and Asks you to and From. The Inbox, Home, memo page and committee tests follow the new tabs and the bell.
