## 2026-12-06 — Plan

### Where things stood
- E01–E09 were built, with E06's, E08's and E09's closes merged.
- E10's three PRs were in flight: the plan #371, T4's docs #373, and T1 #378 and lane B #377 open. E10 T5 and the owner's walkthrough had not happened.
- `master` was at 12d63435, including #376, which gives each task its own smoke spec file.

### The owner's rules for this plan (2026-12-06)
- `tasks.md` (with the test plan as acceptance criteria), a short `design.md`, and a threat model for the security-relevant parts.
- At most 3 PRs, and three builders at most.
- The API first, as one backend PR with every new endpoint and field plus E10's seven gaps. The screens come only after it merges. The first-page work runs in parallel.
- The first page goes under 250 KB, with the 256,000 budget restored.

### Read for the plan
- `AGENTS.md` (§5 Step 5: lanes, one spec file per task), `STATUS.md`.
- The overview: §2 E11, §5, §8, §10 Q6, §11 Q8.
- E10's `design.md §3` and decision 2. E10 T1's log is on #378's branch.
- NOTES 14–15, IMPROVEMENTS 33, 56 and 58, `nfr.md` P5, E09's `nightly-green.md`.
- For the backend patterns: E05 T12, T15 and T16's reason follow-up; E07 T2 (one API task for an epic); E09 T12–T13 (E09-b).

### Measured
The production build at 12d63435 was served with `vite preview` and no backend. Chromium listed each script, and each was counted at gzip -9 plus 900 bytes for headers (`design.md §4.2`):
- `/` loads 41 scripts: 303.7 KB by the count, 266.8 KB of script gzip.
- `/login` loads 26 scripts: 252.1 KB.
- The build's measure is 210.8 KB.

E10 T1's log says Lighthouse measures the sign-in page with 26 scripts. Here, with no backend, `/` stays on the signed-in shell (41 scripts), and only that count matches CI's 305,935. T4 confirms this on CI.

### Where the committee counts live
An exploration of `forum`, `meeting`, `minutes`, `actions` and `notification` found these, and T2 and T3 start from them:
- **Running a committee** is a SECRETARY seat: `ForumDirectory.rolesOf` / `isSecretary`.
- **The eight counts** exist only as per-committee or per-meeting lists today:
  - QUEUED `forum_submission`;
  - `meeting_agenda.dirty`;
  - SUGGESTION `minutes_comment` with no response;
  - `meeting_invitee.last_outbox_id` joined to a FAILED outbox row;
  - DONE_PENDING `actions_item` with `ActionAccess.verifiable`;
  - `late = 'AWAITING_CHAIR'`;
  - DRAFT `actions_item`;
  - `mayCirculate`.
- **Meetings pin their type version** when they are created (`meeting.forum_type_version`). The actions policy is read from the version in force (`ForumPolicies.current`).
- **Quorum** is `Quorum.evaluate`.
- **The next meeting** is `ActionMeetings.next`.
- **The deadline** is `AgendaPlacing.deadline` / `AgendaDeadlines.of`.
- **The type list** is `ForumTypeResponse` (`ForumTypesController`).

## 2026-12-06 — Decisions

Each has a recommendation. Under the owner's delegation, each is taken as recommended unless the coordinator says otherwise. **None needs the owner.**

1. **What P5 is judged by.**
   - **A (recommended):** Lighthouse's count in the nightly (`resource-summary:script:size`: gzip as served plus response headers, ≤ 256,000 bytes = 250 KiB).
     - `nfr.md` already names Lighthouse CI as P5's measure.
     - The build's gzip measure (the entry and its modulepreloads) stays a quick local figure. It reads about 90 KB lower because it leaves out the start-up lazy chunks and the headers.
     - A PR-stage check that counts as Lighthouse does (T4) stops growth on the PR.
   - B: judge by the build's measure. That figure is 211 KB today, so P5 would pass with no work while users download 300 KB.
2. **Which pages, and the target.**
   - **Recommended:** P5 covers the real first pages: `/login` signed out and Home signed in. `/` with no backend stays measured because it is what Lighthouse loads, and it is the shell's start-up set.
   - Each is to be at most **240,000** by the count. That leaves about 16 KB for Phase 1b's sign-in screens and E11's own Home card under the 256,000 gate.
   - Alternative: aim at exactly 256,000. The next feature would then break the nightly.
3. **How the first page gets there** (`design.md §4.3`).
   - **Recommended:**
     - fewer start-up scripts, through a `shell` group;
     - texts, the modal layer and the signed-out dialog loaded lazily until needed;
     - lucide out of the `framework` group;
     - the API client split by route;
     - the entry trimmed;
     - precompiled messages only if still over.
   - Rejected:
     - fewer security headers on script responses: it games the count and weakens `nosniff` and CORP;
     - Preact or another React: a risky change to the core for about 40 KB;
     - a different P5: the owner kept 250 KB under Q8.
4. **The closing remark and who closed.**
   - **Recommended:**
     - two nullable columns on `memo`, written once in the guarded close;
     - shown to every reader of the memo, like a return remark;
     - kept out of the audit payload, as today;
     - printed in the final record with "Closed by {name} on {date}": the record is complete when it holds the close's words.
   - Alternative: show it on the page only and leave the record as it is. That gives a smaller T1, but the record would hold less than the page.
5. **Who sees a declared interest's reason.**
   - **Recommended:** readers who see the memo in full, as with notes. A restricted or forum-only reader sees the name, time and "stood aside".
   - The list moves to a new field, `interestDetails`, so `interests` keeps its shape for old clients.
   - Alternative: only the initiator, the approvers and the declarer. That is narrower than the memo's own body, with no clear gain.
6. **Whose committee work.**
   - **Recommended:** only committees where the person holds a SECRETARY seat today, by their own seat or a position held.
   - A `forums.manage` holder without a seat gets nothing: the card is for secretaries, and an administrator would get every committee's counts.
   - Counts follow each page's own rule: clearance for papers, `ActionAccess.verifiable` for actions.
7. **What the impact says.**
   - **Recommended:**
     - "From their next meeting" means meetings scheduled after publishing, because a meeting pins its version when it is created. An already scheduled meeting is shown as keeping the current rules.
     - Quorum is checked with every current voting member present.
     - Open actions are counted only when the actions policy changes, since it applies at once.
     - Committees the caller is not cleared for are counted, not named.
   - Alternative: show the next meeting as if it took the new rules. That is simpler, and wrong for pinned meetings.
8. **E09-b.**
   - **Recommended:** preview any version state, with that version's own template, for `forum.types.manage` or `forum.types.approve`, and put the upload rate limit on the endpoint.
   - Alternative: only drafts and versions in review. A published version then still cannot be checked, and checking it is what E09 T12 asked for.
9. **A record version made at the close** (the coordinator as lead, 2026-12-06, answering T1's open question).
   - The record is made at approval (ADR-0053), so without this the close shows only in a regenerated version. For a compliance record that is not enough.
   - **Taken:** closing a memo, by hand or automatically, asks for a new version with the trigger `CLOSED`, the way a regeneration does, and audited the same way (`memo.rendition.requested`, trigger CLOSED). The lock is extended as before.
   - A version still being made at the close is not cancelled. The close's version is queued after it and is the newest once both finish.
   - ADR-0053 is amended to say so.

## Also decided in the design (no choice worth asking)
- `changedSinceReturn` comes from a stamped `memo.edited_at`, not from reading the audit or history: the audit is not a business read model.
- A correction's reason is indexed with its note, with no backfill, as V22 decided.
- A co-author's position is the title held now, as X8's holders are.
