# E06 Finding things, account and organisation — tasks

Each task is one PR. Sizes: S up to 2 days, M up to a week, L up to two weeks. Main files are under `web/src/` or `backend/src/main/kotlin/com/memo/` unless the path says otherwise; tests sit beside them. The files several tasks touch, and how to merge them, are in `design.md §11`.

**API first** (the owner's rule, 2026-12-05): E06's backend and contract changes are all in **T2**, landed as one PR before the screens that read them. No screen task changes `contracts/openapi.json` or `web/src/api/generated/**`; a screen that finds it needs one more field asks the T2 owner (or, after T2 has merged, a follow-up backend PR) instead of adding it. T2 pushes the contract of `design.md §5` first on its branch, so a screen task can merge T2's branch locally to build against it; none merges to `master` before T2.

**The plan is its own docs PR** (this one). Every E06 worktree branches from `master` after it has merged.

| # | Task | Size | Group | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **Shared parts** (design §3).<br>• Catalogue parts: `signIn`, `org`, `status`, `notificationSettings` (new), `notificationsPage` in `notificationKinds`; the gate in `_auth.tsx`; a failed part falls back after one retry; sizes recorded.<br>• `CopyButton`, `downloadText`, day groups.<br>• `e2e/smoke/finding-account.spec.ts` with its helpers; the gallery's "Copy and download" row | S | A | — | `i18n/catalogue-parts.json`, `i18n/LocaleProvider.tsx` (the fallback), `routes/_auth.tsx`, new `components/ui/copy-button.tsx`, new `lib/{download-text,day-groups}.ts`, `components/README.md` ("Finding things and account"), `features/patterns/*` (one lazy section), new `e2e/smoke/finding-account.spec.ts`, new `e2e/finding-account.ts`; tests `components/ui/kit.test.tsx`, `lib/*.test.ts`, `i18n/LocaleProvider.test.tsx` |
| T2 | **All of E06's API** (backend; E06-a to E06-i, design §5).<br>• Notifications: `unread` and `category` filters; `context` at read time through `NotificationContextSource` in memo, meeting, minutes, actions and authz; `noteId` and `unitId` at write; ADR-0074 accepted.<br>• Search: facets without their own filter; saved-search labels.<br>• Org: the history page with holders and lines; `unitPath`.<br>• Identity: `GET /auth/password-rules`, `minLength` on `TOO_SHORT`; step-up before replacing the authenticator.<br>• `authz/r-e06-finding.yaml`; `NotificationPerformanceIT`; contract and client regenerated | L | A | — | `notification/{Notifications,internal/NotificationsApi,internal/NotificationService}.kt`, new `notification/NotificationContext.kt` (the SPI), new context sources in `memo/internal`, `meeting/internal`, `minutes/internal`, `actions/internal`, `authz/internal` (+ `AccessAdmin.kt`, `memo/internal/MemoNotes.kt` or `MemoNotifier.kt` for the ids), `search/internal/{SearchFinder,SearchResults,SearchService,SavedSearches}.kt`, `org/internal/{OrgViews,ReportingLinesController,PositionsController}.kt`, `identity/auth/{MfaController,AuthController}.kt`, `identity/password/PasswordProblems.kt`, `docs/adr/0074-*.md` (status accepted), `docs/adr/README.md`; tests `NotificationFiltersIT`, `NotificationContextIT`, `NotificationPerformanceIT`, `RecusalLeakIT` (extended), `SearchFacetsIT`, `SearchPerformanceIT` (a profile), `SavedSearchLabelsIT`, `OrgHistoryPageIT`, `PasswordRulesIT`, `MfaReenrolStepUpIT`, `test/resources/authz/r-e06-finding.yaml`, `OpenApiContractTest`; `contracts/openapi.json`, `web/src/api/generated/**` |
| T3 | **Search and Saved searches** (design §4.1).<br>• The query bar with Search in, the filter column and the phone sheet, apply on change, facets with every value, the result rows, 50 / 25 per batch.<br>• Save with the counter, What is saved, the limit alert on refusal (the 100-character fix).<br>• Saved searches with labels, newest first, the phone ⋯ sheet, the empty state | M | B | T1; T2 before its PR merges (facets, labels) | `features/search/*` except `SearchButton.tsx`, `SearchPalette.tsx`, `recent-searches.ts`; routes `search.tsx`, `search_.saved.tsx`; `search.test.tsx`, `search-origin.test.tsx`; e2e `search`, `legacy-import` (the Search step), `home` (saved searches), `finding-account.spec` (appended) |
| T4 | **Notifications and Notification settings** (design §4.2).<br>• All / Unread and the categories in the address, day groups, the second line from `context`, Mark as read per row, Show more, the phone pills.<br>• Settings: switches with descriptions, Security locked, the radios for Memos you follow, the email line | L | B | T1; T2 before its PR merges (filters, context) | `features/notifications/{NotificationsPage,NotificationPreferencesPage,WatchSettings,notification-messages}.ts(x)` (not the bell, `BellPanel`, `MailSettingsPage`), new `features/notifications/{NotificationRow,context-line}.ts(x)`, routes `notifications.tsx`, `me.notifications.tsx`; `notifications.test.tsx`, `notification-messages.test.ts`; e2e `notifications`, `shell` (the bell's See all), `finding-account.spec` (appended) |
| T5 | **The Approvals dashboard** (design §4.3).<br>• First unit by default, Me last; tiles; the two-column grid; the new chart forms; Show as table in place of the chart; the phone cards | M | A | — | `features/dashboard/*` (`Figure.tsx` props kept), route `dashboards.approvals.tsx`; `dashboard.test.tsx`, `home.test.tsx` (Your unit still reads the first unit); e2e `dashboard`, `shell` (the dashboard visit), `home` (Your unit's link), `finding-account.spec` (appended, after T1) |
| T6 | **Sign-in, eleven screens** (design §4.4).<br>• signin, code, recovery, reset, sent, newpw, done, enrol, codes, invite, expired; the hint from the password rules; Copy all and Download; the `next` guard's new cases.<br>• `EnrolSteps` exported for T7 | M | B | T1 (the `signIn` part and gate); T2 before its PR merges (password rules) | `features/auth/{LoginPage,EnrolMfaPage,ResetPasswordPage,InvitationPage,AuthLayout,RecoveryCodeList,password-messages}.ts(x)` (exports of `AuthLayout`, `link-token` kept), routes `_auth/*.tsx`; `auth-flows.test.tsx`, new `reset.test.tsx`, `invitation.test.tsx`; e2e `auth` (and a reset journey), `shell` (signed out mid-task), `finding-account.spec` (appended) |
| T7 | **My security** (design §4.5).<br>• Change password in a dialog; new recovery codes with Copy and Download; Set up a new authenticator in a dialog behind step-up; devices with relative times and phone cards; the list refetched after a password change | M | B | T1; T2 before its PR merges (step-up on re-enrolment, password rules); T6's `EnrolSteps` (or it makes it, design §11) | `features/me/*`, route `me.security.tsx`; new `features/me/my-security.test.tsx`; e2e `security`, `platform` (the sessions table and step-up steps), `auth` (the last step lands here), `finding-account.spec` (appended) |
| T8 | **Organisation and Position** (design §4.7).<br>• The panel with Add position and the ⋯ menu, sub-units, the first unit by default; phone drill-down.<br>• Position: code, unit path, Vacant since, phases, Reports to as a link.<br>• History in words with Show more; refusals under fields; the 412 refetch | L | B | T1 (the `org` part); T2 before its PR merges (history page, `unitPath`) | `features/org/{OrgPage,PositionPage,OrgDialogs,HistoryList,org-messages}.ts(x)` (not `PeoplePicker.tsx`), routes `org.tsx`, `org_.positions.$positionId.tsx`; `org.test.tsx`; e2e `org`, `finding-account.spec` (appended) |
| T9 | **Platform status** (design §4.6).<br>• The banner in words, services with what they do and what stops, Check again; signed in and signed out | S | A | T1 before its PR merges (the `status` part) | `features/health/*`, route `_shell/status.tsx`; `HealthPage.test.tsx`; e2e `health`, `pseudo/pseudo-locale` (`/status`), `finding-account.spec` (appended) |
| T10 | **Close.**<br>• Visual baselines re-rendered (mode `all`): `search`, `org`, `shell` and the new `account` visual spec; the full e2e suite green in CI and against dev; the bundle within P5; every part's size recorded.<br>• `finding-account.spec` at 390, 800, 1280 and 1440 px in English and Arabic, light and dark; the keyboard, axe and 400 % reflow pass over every E06 page with `e2e/focus.ts`.<br>• E06-D1 to E06-D23 fixed in the boards and NOTES; NOTES 6–7 marked built; IMPROVEMENTS statuses; unused messages removed; `components/README.md`; ASVS rows; the log, STATUS.<br>• After the merge: `load`, the nightly, `deploy-dev` and the e2e suite against dev, by hand | M | D | T1–T9 | `web/e2e/__screenshots__/`, `e2e/visual/{search,org,shell,inbox}.spec.ts` (the dashboard shots move out of `inbox`), new `e2e/visual/account.spec.ts`, `e2e/smoke/finding-account.spec.ts`, `docs/design/web-ui/canvas/project/*.dc.html` (the E06 boards), `docs/design/web-ui/{NOTES,IMPROVEMENTS}.md`, `components/README.md`, `docs/security/asvs-checklist.md`, `docs/plan/STATUS.md` |

## Parallel
- **Group A, as soon as this plan has merged, each in its own worktree:** T1, T2, T5 and T9.
  - T1 is small and lands first; T2 is the largest piece and on the critical path, so it starts at once.
  - T5 needs neither: the dashboard has no API change and its strings are in its own part. It appends to `finding-account.spec` once T1 has merged.
  - T9 builds at once and **merges after T1** (its strings move to the `status` part).
- **Group B, once T1 has merged:** T3, T4, T6, T7 and T8.
  - All five build against `master` (or T2's branch, for the new fields) and **merge after T2**.
  - T6 and T7 meet in the enrolment steps: T6 exports `EnrolSteps`; if T7 is first, T7 makes the export and T6 adapts (`design.md §11`).
- **With 4–5 builders:**
  1. **Wave 1:** builder 1 T1 then T6; builder 2 T2; builder 3 T5 then T3; builder 4 T9 then T8; builder 5 T4 (layout and filters against T2's pushed contract).
  2. **Wave 2,** as builders free up: T7, then the close.
  - The critical path is T2 → T4 → T10.
- **Group D:** T10 after all of them.
- **Where they meet:** `en.json` and `ar.json` (union, then `pnpm --filter web i18n`); `finding-account.spec.ts` (append); `shell.spec.ts` and `home.spec.ts` (each edits its own steps); `features/auth/*` (T6 owns; T7 reads). No two tasks own the same page file.
- **The local stack.** Only one worktree runs the local Compose stack at a time (overview §2), with the lock at `/e/tmp/memo-stack.lock`. T2 runs on Testcontainers and needs the stack only for the matrix's journeys; T6 and T7 hold it longest (the sign-in and step-up journeys need the real session).
- **Cross-epic:**
  - **E03:** the bell, its panel, ⌘K and the account menu are not changed; their journeys (`shell.spec`) keep passing.
  - **E04:** Home's Your unit (`useScopeOptions`), saved searches (`locationOf`) and notifications card (`notificationText`) keep their exports; E04's close (#344) brings `e2e/focus.ts`, which T10 uses.
  - **E07:** `MailSettingsPage` and the `mail.*` keys stay E07's; `UserDetailPage` keeps linking to `/org` and the position page.
  - **E08:** `AuthHeading`, `FormAlert`, `InputOTP` and `link-token.ts` keep their exports; E08's operator sign-in may reuse `CopyButton` and `downloadText`.
  - **E09:** `Figure` keeps its props (committee analytics); `StatusBadge` is not changed.
  - **Phase 1b:** single sign-on (X14) and passkeys come with 1b E01 and E02 on these screens.

## Acceptance criteria
- **T1:**
  - **Given** Arabic, **when** `/login` opens, **then** core and `signIn` load together and the form shows; **given** the `signIn` chunk fails twice, **then** the form shows in English and nothing hangs.
  - **Given** the parts after the move, **then** the Arabic core is smaller than before (recorded), every part is under 15 KiB, and no page outside a part's routes uses a moved key.
  - **Given** a `CopyButton`, **when** pressed, **then** the value is on the clipboard and "Copied" is announced; `downloadText` leaves no object URL behind.
  - **Given** the patterns page, **then** the new row passes axe and the CSP fixture. First route unchanged (P5).
- **T2:**
  - **Given** a person with 30 notifications, 4 unread, **when** asked for `unread=true`, **then** 4, newest first, and the cursor pages them; **given** `category=CALENDAR`, **then** only meeting invitations; **given** `category=NOPE`, **then** 400.
  - **Given** a mention in a memo the reader may read, **then** `context.excerpt` holds the note's text and `excerptBy` its author; **when** the reader's access is taken away, **then** the same notice has no context; **given** the email of that mention, **then** its outbox row holds no note text.
  - **Given** an action notice read by the action's owner, **then** `context.actionTitle` is the title; **given** someone who may not read the action, **then** no title. A recused member's meeting notice carries nothing of the item.
  - **Given** a search with Status "In review" ticked, **then** the Status facet still lists Approved with its count, and the counts never include memos the reader may not read; p95 within 300 ms at 1,000,000 memos.
  - **Given** a saved search with two types and a unit, **then** `labels` names them; **given** a type no longer known, **then** it is left out.
  - **Given** a position whose holder changed and whose reporting line moved, **then** the history page lists both with `objectType`, newest first, and pages by cursor; **given** a reader without `audit.read` or `org.manage` there, **then** 403.
  - **Given** a tenant whose minimum is 15, **then** `GET /auth/password-rules` answers 15 anonymously, and a 14-character password is refused with `TOO_SHORT` and `minLength: 15`.
  - **Given** an enrolled person in a complete session without a fresh step-up, **when** they start a new enrolment, **then** 403 `step-up-required`; **with** step-up, **then** the new authenticator and codes replace the old.
  - The notification list with filters and context meets p95 ≤ 80 ms at 20,000 rows; the contract drift check passes; old clients are unaffected.
- **T3:**
  - **Given** a status ticked on desktop, **then** the results refresh once, the other statuses stay listed with counts, and the chip shows it.
  - **Given** a phone, **when** Filters is pressed, **then** a bottom sheet opens with Clear and Show results.
  - **Given** 50 saved searches, **when** another is saved, **then** the dialog shows the limit alert with the link to Saved searches.
  - **Given** a saved search with types and units, **then** its row shows them by name; **given** none saved, **then** "No saved searches yet" with Go to Search.
- **T4:**
  - **Given** Unread and Meeting invitations, **then** only unread invitations show, and the address says so; **when** reloaded, **then** the same.
  - **Given** a task notice for a readable memo, **then** its second line is the subject and step; **given** one with no context, **then** no second line.
  - **Given** an unread row, **when** Mark as read is pressed, **then** the dot goes and the unread count drops.
  - **Given** Notification settings, **then** Security's switches are locked and say why; **when** a switch fails to save, **then** it turns back and says so.
- **T5:**
  - **Given** a head of a unit with no scope in the address, **then** the dashboard opens on their first unit and Me is last.
  - **Given** a figure, **when** Show as table is pressed, **then** the table replaces the chart and the button says Show as chart.
  - **Given** Home's Your unit, **then** it still shows the same unit.
- **T6:**
  - **Given** a wrong password, an unknown address and a locked account, **then** the same alert.
  - **Given** the code screen, **when** "Use a recovery code instead" is pressed, **then** the recovery screen opens; a valid code signs in.
  - **Given** a tenant at 15, **then** the new-password hint says 15.
  - **Given** the codes screen, **then** Continue waits for "I have saved them"; Copy all and Download as text work; nothing is in Web Storage.
  - **Given** `next=/\evil.example`, **then** sign-in goes to `/`.
- **T7:**
  - **Given** Change password, **when** submitted empty, **then** both fields say what is missing; **when** it succeeds, **then** the other devices are gone from the list.
  - **Given** Set up a new authenticator, **then** step-up is asked first; **when** cancelled, **then** nothing changes; **when** finished, **then** the new codes show with Copy and Download.
  - **Given** a phone, **then** each device is a card with its last activity.
- **T8:**
  - **Given** `/org` with no unit in the address, **then** the first top unit opens and the address names it.
  - **Given** a duplicate code, **then** the error is under Code; **given** a 412, **then** the page refetches and says so.
  - **Given** a position that has been vacant since a date, **then** "Vacant since {date}"; **given** a holder change, **then** the history says it in words; **given** more than 50 entries, **then** Show more.
  - **Given** a phone, **then** units drill down without a tree, and the unit's actions are in a ⋯ sheet.
  - **Given** a branch administrator, **then** actions show on their branch only.
- **T9:**
  - **Given** a service down, **then** the banner says what does not work and the row what stops; **when** Check again is pressed, **then** the time updates.
  - **Given** a signed-out visitor, **then** the page shows in the signed-out frame.
- **T10:** the overview's §8 exit criteria for E06: every E06 page matches its boards at the four widths, in light, dark and Arabic; axe clean; CSP fixture clean; the visual baselines re-rendered; the bundle within P5; the sign-in, search and notification journeys green in CI and against dev.
