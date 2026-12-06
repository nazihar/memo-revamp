# E11 Improvements that need new API — design

## 1. Goal and scope
The redesign's last epic (`../overview.md §2`, Q6 and Q8). It covers three things:
- **NOTES 14, "Your committee work" on Home** (IMPROVEMENTS 58). A secretary sees, for each committee they run, what is waiting for them.
- **NOTES 15, a committee type draft's impact** (IMPROVEMENTS 33, 56). The version panel's impact line, "Who this affects" on the Changes tab, the list's Committees column and "Used by" on the type.
- **The first page under NFR P5's 250 KB**, with the nightly's Lighthouse budget back at 256,000 bytes (Q8).

It also takes **the seven backend gaps** that E10 routed here (E10 `design.md §3`, items 13–19, decision 2), and any finding from the owner's walkthrough that E10 triages to E11. Those findings join lane C as extra tasks.

**Threat model:** `threat-model.md`. It covers the new reads of committee and person data, the closing remark, and the wider template preview. The first-page work (lane B) needs none: it moves code between scripts, with no new data flow, and the CSP and security headers stay unchanged.

## 2. Three PRs, three builders

| PR | Lane | Tasks | Builder | Starts | Merges |
|---|---|---|---|---|---|
| 1 | **A: the API** | T1 the memo gaps; T2 my committee work; T3 type impact and E09-b | A | at once | first |
| 2 | **B: the first page** (web only) | T4 the count in the PR stage; T5 what moves off, and the budget back at 256,000 | B | at once | any time; before T9 |
| 3 | **C: the screens and the close** | T6 the memo gaps and E09-b on screen; T7 Your committee work; T8 Who this affects; T9 the close | C | after PR 1 merges | last |

- **Branches:** `redesign/e11-lane-a`, `redesign/e11-lane-b`, `redesign/e11-lane-c`. Each lane starts from `master` after this plan merges. Lane C starts after PR 1 merges.
- **Handoff:** each builder leaves a note for the next task in `log/<lane>.md` (`log/lane-a.md` and so on). Task logs are `log/TNN.md`.
- **The local stack:** only one worktree runs it at a time, with the lock at `/e/tmp/memo-stack.lock`. Lane A's integration tests use Testcontainers and need no stack. Lane B needs no stack. Lane C needs it for its journeys.
- **Shared files:**
  - `contracts/openapi.json` and `web/src/api/generated/**` change only in lane A.
  - `vite.config.ts` and `lighthouserc.json` change only in lane B.
  - `HomePage.tsx`: T7 adds one lazy card, and lane B's budget check must still pass.
  - `en.json` and `ar.json`: union the keys, then run `pnpm --filter web i18n`.
  - `STATUS.md`: written only by T9.

## 3. The API (lane A)
Every change is expand-only: new fields, new endpoints and new nullable columns. Each is in OpenAPI, the client is regenerated, and the authorisation matrix gains `authz/r-e11-improvements.yaml`.

### 3.1 The memo gaps (T1)
| # | Gap (E10 §3) | Change |
|---|---|---|
| 13, 14 | The closing remark is not kept, and who closed is not recorded | `memo/V23`: `memo.closing_remark text NULL` (1–2,000 characters, after trimming) and `memo.closed_by uuid NULL` (null when the system closed it). Both are written in `MemoClosingStore.close`'s guarded update, in the same statement as `CLOSED`, and never again: the closed memo is read-only for good. `MemoView.closing: {by?: Person, automatic: boolean, remark?: string, at}`. The audit entry stays as it is, `remark: true/false` only: the words are business content, as with interests' reasons. A final record version planned after the close prints "Closed by {name} on {time}" (or "Closed automatically on {time}") on the cover and the remark as the last entry of the note sheet, "Closing remark" (decision 4). **As built (T1, T1b):** the record is made at approval (ADR-0053), so the close asks for a new version, trigger `CLOSED` (decision 9, `memo/V24`): queued behind a version still being made, never cancelling it, and always the newest once both are made. A trigger, `memo_closing_guard`, refuses any change of the remark, the closer or the close time once the memo is closed |
| 15 | No exact `changedSinceReturn` | `memo/V23`: `memo.edited_at timestamptz NULL`, stamped only by the paths that change the details or the approvers (the details update, route entries, interests). Copies, uploads and attachments are already exact on the client. `MemoView.changedSinceReturn?: boolean` is present only while the memo is RETURNED: `edited_at` is later than the latest action that returned it (RETURN, SEND_BACK, RECALL or a committee's return), read from the history `MemoCounts` already loads. `steps.ts` drops `SAME_MOMENT_MS` |
| 16 | The search index lacks a correction's reason | `MemoSearchSource.note` indexes the body, then the reason, for a CORRECTION. No search migration. No backfill: nothing is in production, as V22 decided |
| 17 | Declared interests have no time, "stood aside" or reason | `MemoView.interestDetails: [{person, at, stoodAside, reason?}]` from `memo_interest`, oldest first. `stoodAside` means the person declared it on their own task (`recuse`: declared by themselves, and not the initiator). `reason` goes to full readers only (decision 5): every reader except one whose way in is the committee queue (`readingAs: FORUM`). The field changes shape: `interests` stays `Named[]` and the new list is `interestDetails`, so old clients keep working |
| 18 | Co-authors have no position | `MemoView.coauthors[]` gains `position?` (the person's primary position title, read at read time as X8's holders are). Absent when vacant or unknown |

### 3.2 My committee work, NOTES 14 (T2)
`GET /api/v1/me/committee-work` (`@SignedIn`, no-store) returns `{committees: [{forum: {id, name, code}, nextMeeting?: {id, startsAt, timeZone}, counts}]}`.
- **Whose committees:** those where the caller holds a SECRETARY seat today, as `ForumDirectory.rolesOf` decides (their own seat or a position they hold, inside the term). Holding `forums.manage` alone adds nothing (decision 6). The list is empty for everyone else, and Home then shows no card.
- **`counts`, each computed with one set-based query over the caller's committees.** The rules come from the pages that already list them (the lane A agent's map is in `log/plan.md`):
  - `triage`: QUEUED submissions the caller is cleared to see;
  - `unpublishedAgenda`: the next meeting's agenda is `dirty` after a publish, or is still a draft;
  - `suggestionsToAnswer`: SUGGESTION comments on draft minutes with no response;
  - `invitationsUndelivered`: invitees whose last mail is FAILED, read through the notification module's published `OutboxStatuses`;
  - `actionsToVerify`: DONE_PENDING actions that the caller may verify, by `ActionAccess.verifiable`;
  - `lateAwaitingChair`: late papers that are `AWAITING_CHAIR`;
  - `draftActions`: DRAFT actions that have not been sent;
  - `minutesToCirculate`: draft minutes whose agreement stands, by `mayCirculate`.
- **Each line links to the page where the work is done.** The links use ids already in the answer (the committee, the next meeting), so no new route is needed.
- **Budget:** p95 ≤ 150 ms for a secretary of 10 committees at the analytics seed volumes, and at most 10 statements. The test is in `CommitteeWorkPerformanceIT`.
- **As built (T2):**
  - Each module publishes its part, and `actions/internal/CommitteeWork` (with its controller) puts them together: `forum.SecretaryCommittees` (the committees and `triage`, one query), `meeting.CommitteeMeetingWork` (the next meeting, `unpublishedAgenda`, `lateAwaitingChair` and `invitationsUndelivered`, one query), `minutes.CommitteeMinutesWork` (one query) and `actions/internal/CommitteeWorkActions` (one query). Undelivered invitations use `notification.MailFailures.failed`, a condition on the invitee's last outbox id, in place of `OutboxStatuses` and a second read. A memo's clearance is `MemoReaders.withinClearance`.
  - The positions, the seats and the classification levels are read once and shared with the actions viewer (`ActionViewers.actor(positions, roles, levels)`). The caller's open workflow tasks (three statements) are read only when an action needs them. A secretary with work everywhere costs ten statements. The task list is read 100 at a time, so each further hundred open tasks adds three statements; at the design volume, the secretary of all 30 committees, who holds about 400 verifications, takes 19.
  - `actionsToVerify` and `ActionAccess.verifiable` share one condition, `verifiableBy`, so the count and the tracker's Verify agree.
  - The meeting counts (`unpublishedAgenda`, `lateAwaitingChair`, `invitationsUndelivered`) are the **next** meeting's only: the first DRAFT or SCHEDULED meeting still to come. `lateAwaitingChair` counts late items as well as late papers.
  - `suggestionsToAnswer` counts open suggestions on minutes CIRCULATED or AWAITING_CHAIR. `minutesToCirculate` counts DRAFT minutes with a file whose last review step is AGREED. Two cases are left out: minutes that need no reviewer, and recusal from single items.
  - Counts are the whole committee's: a secretary sees every paper, action and minute of a committee they run, except a memo above their clearance and an action they may not verify.

### 3.3 A type draft's impact, NOTES 15, and E09-b (T3)
**`GET /api/v1/admin/forum-types/{typeId}/versions/{number}/impact`** is for `forum.types.manage` or `forum.types.approve`, on a DRAFT or IN_REVIEW version. Other states answer 409 `WRONG_STATE`. It returns `{committees: [...], restricted: n, warnings: n}`. For each active committee of the type that the caller is cleared for (decision 7):
- `nextMeeting?`: id, start, time zone, and `pinned: true` when it is already scheduled. A meeting pins its type version when it is created, so an already scheduled meeting keeps the current rules. The new version applies to meetings scheduled after it is published.
- `papersDeadline: {workingDays, was}`, and the date it would give for the next meeting under the new rule.
- `quorate: boolean`: whether the new quorum rule can be met with every current voting member present (`Quorum.evaluate`). `false` raises a warning.
- `openActions: n`, given only when the draft's actions policy differs from the published one. That policy applies to open actions at once (`ForumPolicies.current`), so they count.
- Committees the caller is not cleared for are only counted, in `restricted`. They carry no name and no meetings.

**The Committees column:** `ForumTypeResponse.committees: int`, the active committees using the type, in one grouped count for the list. On the type's page, "Used by" reads the impact's names. For a published type, which has no draft, `GET …/forum-types/{typeId}/committees` returns the names of the cleared committees and the restricted count, for the same permissions.

**E09-b:** `MinutesTemplateService.preview` accepts any version state for `forum.types.manage` or `forum.types.approve`. For a non-draft version it fills that version's own template: the uploaded file, or the built-in one. It is still refused while the template has problems. Previews stay temporary files under `MinutesTemplatePreviewPurpose`, as today. The preview endpoint gains the upload rate limit, since more people can now call it.

**As built (T3):**
- **Where:** `forum/internal/ForumTypeImpact.kt` holds the service, its controller (`getForumTypeVersionImpact`, `listForumTypeCommittees`) and `TypeCommittees`, which counts the active committees of every type in one grouped query and names a type's committees up to the caller's clearance. The forum module cannot depend on meetings or actions, so it publishes two ports in `forum/CommitteeOutlook.kt`: `CommitteeNextMeetings`, implemented by `meeting/internal/NextMeetings` (one query, the first DRAFT or SCHEDULED meeting still to come, as T2 takes it), and `CommitteeOpenActions`, implemented by `actions/internal/OpenActionCounts` (one grouped count, no titles).
- **`pinned`** is true for every next meeting: each meeting pins the version published when it was created, DRAFT ones included. `papersDeadline.date` is the day the draft's rule would give for that meeting, on the tenant's calendar. `was` is the published version's working days, absent when none is published.
- **`quorate`** evaluates the draft's rule with every member in office today present, so `counts`, roles and composition all apply. `warnings` counts the listed committees that are not quorate. Committees above the caller's clearance are not evaluated.
- **`openActions`** is given when there is no published version or the draft's actions policy differs from it, and counts OPEN, IN_PROGRESS and DONE_PENDING.
- **E09-b:** the preview takes either permission and any state. The preview purpose's upload rule matches it: manage or approve, on any version. The preview spends one of the caller's `UPLOAD_PER_USER` before any read or fill, so a refused call costs no work. The stored preview is an upload of theirs, and counts as well, so a preview spends two of the 30 a minute.

## 4. The first page (lane B)

### 4.1 What P5 is judged by
**Lighthouse's count**, in the nightly (decision 1). That count is `resource-summary:script:size`: the bytes of every script the page downloads, gzip as served, plus each response's headers, which are about 0.9 KB with the security headers. `nfr.md` names Lighthouse CI as P5's measure, and 256,000 bytes is 250 KiB.

The build's measure, gzip level 9 over `dist/index.html`'s entry script, its modulepreloads and `theme-init.js`, reads lower for two reasons. It leaves out the lazy chunks the page loads as it starts, and it leaves out the headers. It stays a quick local check, but it does not judge P5.

### 4.2 What is on it today
Measured on `master` at 12d63435, in the production build with `vite preview` and no backend, the way the nightly runs Lighthouse. Each script is counted at gzip -9 plus 900 bytes. Both figures agree with CI's 305,935.

| Page | Scripts | Script gzip | With headers | The build's measure |
|---|---|---|---|---|
| `/`, what Lighthouse loads: with no backend the app stays on the shell | 41 | 266.8 KB | **303.7 KB** | 210.8 KB (9 scripts) |
| `/login`, the signed-out first page | 26 | 228.7 KB | 252.1 KB | — |
| Home, signed in | not measured yet | — | — | — |

What is on `/`, in gzip, attributed from the source maps:
- **`framework` (138.2 KB):**
  - React DOM 62.6
  - the router 20.2
  - TanStack Query 10.9
  - formatjs and react-intl 14.4, of which the ICU message parsers are 8.1
  - tailwind-merge 8.6
  - **every lucide icon the app uses, 10.5:** the group pulls icons from every route onto the first page
- **The entry (34.6 KB):**
  - the signed-in layout 6.0
  - `i18n/locales.ts` 5.5
  - the route tree 2.5
  - the routes' search validators about 3
  - Base UI's toast about 5
- **`base-ui` (21.4 KB):** the shared helpers group.
- **`api` (14.6 KB):** the whole generated SDK and its query options, not only the calls the page makes.
- **Lazy chunks loaded at start (56 KB in 32 scripts):**
  - texts not needed for the first paint: `notification-messages` 7.8, `memo-messages` 3.7, `dashboard-messages` 1.6;
  - the modal layer and dialog code for the signed-out notice: `modal-layer` 5.9, `dialog` 3.6, `DialogViewport` 2.4, `SignedOutDialog` 1.3;
  - the shell and Home's parts;
  - 24 scripts under 1 KB, each costing 0.9 KB of headers.

### 4.3 What moves off (T5)
Targets on each measured page, by the T4 count: at most **240,000 bytes**, which leaves room under 256,000 for Phase 1b's sign-in screens (decision 2). Estimates, with T5 measuring each step:

| Step | Saves about |
|---|---|
| Fewer start-up scripts: a `shell` group for the shell's and Home's small start-up modules, so the 24 scripts under 1 KB become a few | 20 KB (headers) |
| Lazy until needed: the notification, memo and dashboard texts, loaded with the bell panel and the cards that use them; the modal layer and the signed-out dialog, loaded when a session ends or a dialog opens; the theme and locale menus' full parts | 25–30 KB |
| lucide out of the `framework` group: each icon goes with its importer, so only the first page's icons stay | 8 KB |
| `api` split: the client core stays grouped, and the SDK's functions go with the routes that call them | 8–10 KB |
| Entry trims: the search validators move into their route chunks, and `locales.ts` keeps its runtime half only (the pseudo-locale data is lazy) | 5 KB |
| Only if still over: messages precompiled to AST at build time, so the ICU parser leaves the bundle | 8 KB |

These are not done: dropping security headers from script responses (it games the count and weakens `nosniff` and CORP), switching React for a smaller library, or changing P5.

### 4.4 Keeping it there (T4)
- A PR-stage check, `e2e/budget/first-page.spec.ts`, loads the production build in Chromium the way Lighthouse does and fails over 256,000. It runs on `/` with no backend, on `/login`, and on Home signed in, with the answers mocked from `e2e/visual/home.spec.ts` and a secretary's committee work.
- Growth then fails on the PR, not in the next night's run.
- The nightly's Lighthouse budget goes back to 256,000 (T5), and it gains `/login` as a second URL.

## 5. The screens (lane C)
Each page follows its board on the canvas (`docs/design/web-ui/`: `Home` with viewer `secretary`, `CommitteeType` with Changes, `CommitteeTypes`, the memo boards `Closed`, `Returned`, `MemoParts`) and the kit. Each new string goes in the catalogues, and each journey has its own spec file under `e2e/smoke/improvements/`.
- **T6:**
  - The Closing remark card and the closed bar's "Closed by {name}", or "Closed automatically".
  - Back with you reads `changedSinceReturn`.
  - Declared interests show the name, time, "Stood aside" and reason.
  - Co-authors show their position.
  - The template preview works on every version state for managers and approvers.
- **T7:** "Your committee work" under Needs your decision, a lazy card. It shows lines only for non-zero counts, each line linking to its page. The secretary sees no Your unit and no Dashboard, as today's role rules give. It is hidden when the list is empty.
- **T8:**
  - The version panel's impact line: "Impact: 4 committees from their next meeting · 1 warning", with "See the impact".
  - The Changes tab opens with "Who this affects": each committee, its next meeting (marked "keeps the current rules" when already scheduled), the new papers deadline and quorum, warnings, open actions, and the restricted count.
  - The list's Committees column, and "Used by" on the type.

## 6. Audit, tenancy, migration
- **Writes:** only the close changes. It writes its two columns in the guarded update it already has, and the `memo.closed` entry is unchanged.
- **Reads:** the new reads are not document opens, so they are not audited (`AGENTS.md §3.3`). A preview remains a stored file under its purpose key, as today.
- **Tenancy:** no new table. The new columns are on `memo`, whose RLS already covers them. Each new read runs in `readInTenant` and gets a cross-tenant test.
- **`memo/V23` is expand-only:** three nullable columns, no backfill and no default rewrite. Old app nodes ignore them.
