# E05 Memo pages — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`.

E05 adds:
- one table (`memo_last_seen`, T1);
- one column (`memo.news_at`, T1);
- one endpoint (the visit, T1);
- new fields on existing views (T2–T6).

So the persistence, RLS, authorisation, contract and performance layers apply to T1–T6. T7–T19 are browser work. The authorisation tests come from the "Who may call" column of `design.md §13`. The state tests come from the page model of `design.md §3` and the progress states of §6: each status and viewer gets its row, and each state its case.

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Unit (backend) | `MemoNews` kinds: news and not news; the visit's state change (new visit, repeat, first) as a pure function over the row | T1 | `ci` backend |
| Property | `MemoNewsPropertyTest`: for any sequence of changes by several people, `unread` for a person is true iff the next visit's `changes` is not empty (jqwik) | T1 | `ci` backend |
| Integration | `MemoVisitIT`, in four groups: (1) the first, repeated and new visit; (2) each change listed (resubmission and remark, decisions, document versions, attachments, notes, `mine`); (3) restricted attachments counted only, own changes left out; (4) 404 for a non-reader | T1 | `ci` backend |
| Integration | `MemoUnreadIT`: tasks, the E04 query and watching; null `news_at`; cleared by a visit; not set by one's own decision | T2 | `ci` backend |
| Integration | `MemoProgressIT`: in review at each step, a group ANY and ALL, returned, rejected, withdrawn, cancelled, approved, closed, draft, discarded, a committee step (waiting and not), a vacant position, acting-for | T3 | `ci` backend |
| Integration | `MemoCountsIT` (each count equals its list for the same reader; `submittedAt`, `endedAt`, `addedAt`); `MemoFollowUpIT`; `MemoDoaPreviewIT` and `DoaSimulationIT` (members, `onRoute`, holders, vacant) | T4–T6 | `ci` backend |
| Persistence / RLS | `RlsMetaTest` finds `memo_last_seen` with RLS enabled and forced and the tenant policy; `MemoLastSeenCrossTenantIT`: tenant B can neither read, update nor upsert tenant A's rows, directly, through the visit, or through the inbox join; `DELETE` refused for the app role | T1, T2 | `ci` backend |
| Authorisation matrix | The visit for each participant kind (initiator, co-author, approver, copy, shared, forum reader, unit reader, outsider → 404); a follow-up with each target state and with an unreadable target; the DoA preview by a non-initiator still 403 | T1, T5, T6 | `ci` backend |
| Architecture | `ApplicationModules.verify()`: `memo` reads steps through `WorkflowQueries` only, and does not depend on `forum` (research Q1) | T3 | `ci` backend |
| Audit | The follow-up create writes `memo.created` and `memo.link.added` in one transaction (both or neither, checked by rolling back); the visit writes no audit entry | T1, T5 | `ci` backend |
| Contract | The OpenAPI drift check after each backend task; the regenerated client compiles; new fields are additive (old clients parse the views) | T1–T6 | `ci` |
| Migration | `V21` on an empty and on a seeded database; the old app version runs against the new schema (`news_at` nullable, the table unused) | T1 | `ci` backend |
| Performance | `MemoVisitPerformanceIT`: p95 ≤ 100 ms at 1,000,000 rows and a busy memo (`load`); `MemoPerformanceIT`: inbox and watching first pages ≤ 150 ms with unread at 10,000 tasks; `GET /memos/{id}` p95 before and after T3 and T4 in the log; `EXPLAIN` of the visit's probes and the list joins in the log | T1–T4 | `ci` backend, `load` |
| Component | `pageModel` table (every status × viewer of design §3) | T7 | `ci` web |
| Component | The header (back link per `from`, More options' items per `allowedActions`), tabs in the address, the right column's order, `MissingState` for 403 and 404, `PageSkeleton` | T7 | `ci` web |
| Component | Each dialog kind: remark rule, target errors, focus to the first error, the key reused across a retry and step-up, the refusal in "Not done", conflict and reload | T8 | `ci` web |
| Component | Step-up states (checking, too many, wrong code kept, password); the document page's failed state | T9 | `ci` web |
| Component | The new-memo form (required, the type chooser, classification bounds, `followsUp`'s banner and refusal); Edit details' conflict | T10 | `ci` web |
| Component | Each card from `allowedActions` and state; `RouteProgress` lines for every state; `DecisionBar` outside the page with `onDecided` and `hideNextTask` | T11 | `ci` web |
| Component | Outcome bar and lead card per ended status; the document card on a returned memo; final record states | T12 | `ci` web |
| Component | Next task on a mocked `useMyTasksQueue`: position, next after each leaving kind, last task, unticked, J and K ignored in a field and under a modal | T13 | `ci` web |
| Component | The since card's lines from a fixture; New tags; the card kept across a refetch; a failed visit; one visit for a double mount | T14 | `ci` web |
| Component | People with access groups; the Copy to array form; co-author and interest dialogs | T15 | `ci` web |
| Component | Note sheet rounds and hints, corrections, Check; Write a note's validation, autosave and Share and mention | T16 | `ci` web |
| Component | Attachments' classification, progress and restricted rows; previews; Link a memo's field error; History; counts and empty texts; phone rows | T17 | `ci` web |
| Component | The checklist (each line's states, the title's count); Add {position}; the unsaved bar; Submit's focus when not ready | T18 | `ci` web |
| Component | The imported page's parts and both dialogs through step-up | T19 | `ci` web |
| End-to-end + CSP | `memo-page.spec.ts` (T7, appended by T11–T19): each status page as the demo's people at 1280 and 390 px, axe and the CSP fixture on each, light, dark and Arabic | T7–T19 | `ci` e2e |
| End-to-end + CSP | `next-task.spec.ts`: three tasks for one approver, decided in a row with the box ticked, then the last task (T13). `since.spec.ts`: approver returns, initiator uploads version 2 and resubmits, approver reopens and sees the card and New tags; the inbox row was unread before (T14, with T2) | T13, T14 | `ci` e2e |
| Journeys | Updated where labels move: `memo`, `notes`, `attachments`, `access-and-copies`, `final-record`, `document-editing`, `legacy-import`, `workflow`, `builder`, `authority`, `inbox-team`, `memo-types`, `templates`, `committee-escalation`, `committee-cycle`, `search` (the task that moves the label updates the spec; `e2e/cycle.ts` by T11); the full suite at T20, in CI and against dev | T7–T20 | `ci` e2e, nightly |
| Accessibility | axe with every dialog, sheet and menu open; status in words; tabs with arrows; the decision toolbar; focus returned after each dialog; `density.spec`'s 44 px phone targets on the decision bar and rows; the keyboard and 400 % reflow pass over every memo page at T20 | T7–T20 | `ci` e2e, nightly visual |
| Visual | The memo, imported and new-memo baselines re-rendered at T20 (mode `all`); the nightly visual job is expected to fail on memo pages until then | T20 | nightly visual |
| i18n | Every new string with Arabic in the `memoPage` part; `pnpm i18n` verify and the catalogue sizes (core no larger than before E05); the pseudo-locale run on the memo pages | T7–T20 | `ci` web, nightly pseudo |
| Security | Restricted attachments never named in the since card; the visit's 404 for outsiders; no queue words in any URL (`next-task.spec` checks `page.url()`); the CSP fixture on every visit | T1, T13, T14 | `ci` |

## Seed data
- The demo tenant's credit memo story (CR/2026/0142: two rounds, a return, a resubmission with version 3, a committee step) covers the read pages.
- Rejected, withdrawn, cancelled and discarded memos exist in the demo (Phase 3 E01–E04 seeds). T7 checks each is there, and adds what is missing to `demo/DemoMemos.kt` (seeders only fill gaps: re-run the journeys on dev after a seed change).
- `next-task.spec` and `since.spec` make their own memos.
- The performance tests generate their volumes with SQL (`generate_series`), not through the API.
