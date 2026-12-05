# E09 Committee pages — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`.

E09 adds:
- one endpoint (the refer targets) in T2;
- one viewer component (T3);
- no table and no write path.

So the authorisation, contract and performance layers apply to T2; persistence and RLS apply only as cross-tenant checks of the new read. T1 and T3–T12 are browser work. The authorisation tests come from the "Who may call" column of `design.md §6`. The state tests come from each page's states (empty, loading, failed, refused, by role, read-only) and the viewer's four states per use.

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Component | The kit additions: `ResponsiveMenu` with a text trigger (menu on desktop, titled bottom sheet on phones, focus return), `DataTable` phone lines; the gallery's Committee room row with axe | T1 | `ci` web |
| Unit (backend) | The target filter: active only, the same committee left out, clearance compared | T2 | `ci` backend |
| Integration | `ReferTargetsIT`: the secretary of MCC sees BRC without sitting on it; a dissolved committee and one above the caller's clearance are absent; a referral to a listed committee succeeds through `refer` and through a meeting decision | T2 | `ci` backend |
| Persistence / RLS | A second tenant's session gets 404 for tenant A's committee and never lists tenant A's committees | T2 | `ci` backend |
| Authorisation matrix | `authz/r-e09-committees.yaml`: `forums.manage` 200, the committee's secretary 200, another committee's secretary 403, a member 403, a non-member without `forum.read` 404 | T2 | `ci` backend |
| Contract | The OpenAPI drift check; the regenerated client compiles; the change is additive | T2 | `ci` |
| Performance | Refer targets p95 ≤ 50 ms at 200 committees | T2 | `ci` backend |
| Component | `doc-viewer.test.tsx` (PDF.js mocked at `getDocument`): each use's opening, being made (202 and 409 with `Retry-After`, polling stops on close), not available (403, 404) and failing; the template's 422 inside; page tracking ("n / m"), zoom and Fit width, PageUp / PageDown / Home / End / + / − / 0, Escape and focus return; only near pages rendered; no download or print control; axe | T3 | `ci` web |
| Integration (backend) | A paper read through many range requests in one session gives one audit entry (`PinnedServing`); the reader's copy and the record answer ranges | T3 | `ci` backend |
| Component | Each page's states and dialogs: by role (member, guest, secretary, chair, administrator, oversight, recused reader), refusals in "Not done", focus to the first error, confirmations naming the thing, side sheet or dialog per `design.md §3.2`, phone cards, axe. The existing test files move their selectors with their pages (`forums`, `submissions`, `meetings`, `meeting-page`, `replies`, `attendance`, `declarations`, `officers`, `late`, `decisions`, `agenda`, `recused`, `minutes`, `resolutions`, `register` ×2, `actions`, `report`, `officer`, `analytics`, `forum-types`, `template`) | T4–T12 | `ci` web |
| Component | The type editor on `VersionedEditor`: draft, sent back, in review (approver and submitter), published (read-only with Try it and Preview usable), retired; `fieldLabel` over the server's dotted, slashed and bare paths; Changes against the right version; upload only on a saved draft; Switch off asks first | T12 | `ci` web |
| End-to-end + CSP | `committee-pages.spec.ts` (new, T1; appended by T3–T12): each page at 1280 and 390 px by role, with axe and the CSP fixture; the viewer on each use | T1, T3–T12 | `ci` e2e |
| End-to-end | The journeys updated where labels or structure move: `committee-cycle` (fifteen legs through the screens; each task edits its own legs), `committee-escalation`, `committee-actions`, `action-items`, `meeting-page`, `meeting-agenda`, `meeting-attendance`, `meeting-decisions`, `meeting-replies`, `meeting-analytics`, `minutes-approval`, `declarations`, `home`, `shell`; `admin-pages.spec` (the committee types block) | T3–T12 | `ci` e2e, and against dev at T13 |
| Accessibility | axe with every dialog, sheet and menu open; tabs by arrow keys; 44 px targets on the meeting, minutes and attendance pages (`smallTargets`) and on phones (`density.spec`); the quorum and action status never by colour alone; the viewer's keys and focus; the keyboard, axe and 400 % reflow pass at 390, 800, 1280 and 1440 px in English and Arabic, light and dark at T13 | T1–T13 | `ci` e2e, nightly visual |
| Visual | `minutes` and `actions` re-rendered and a new `committees` visual spec (the committee page, the meeting page for a member and a secretary, the decisions register, the analytics overview, the type editor; desktop and phone, light and dark, English and Arabic) at T13 (mode `all`); the nightly visual job is expected to fail on these pages until then | T13 | nightly visual |
| i18n | Every new string with Arabic; `pnpm i18n` verify; core and Home sizes recorded when `meetings.*` grows; the pseudo-locale run on the committee pages | T1–T13 | `ci` web, nightly pseudo |
| Bundle | First route within P5; the viewer and PDF.js only in a lazy chunk; each committee route's chunk recorded at T13 | T3, T13 | `ci` web, nightly Lighthouse |
| Security | The refer targets' 403 and 404; no download in the viewer; one audit entry per paper open; the CSP fixture on every visit; no new Web Storage key | T2, T3, T4–T12 | `ci` |

## Seed data
- The demo tenant has MCC, BRC and ALCO with meetings in every state, papers in every triage state, decisions with corrections, minutes at each stage, resolutions with extracts, actions in every colour and as drafts, a year of history for analytics, and committee types with a draft and a version in review (Phase 4 E08 seeds).
- T2 needs a secretary of one committee who does not sit on another, and a committee above that secretary's clearance; it adds them to the test builders, not to the demo seed.
- T13 checks on dev that the demo secretary can refer to a committee they do not sit on, and adds what is missing to the demo seeders (seeders only fill gaps: re-run the journeys on dev after a seed change).
