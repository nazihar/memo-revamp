# E03 App shell and page states — tasks

| # | Task | Size | Depends | Main files |
|---|---|---|---|---|
| T1 | **The frame.**<br>• shadcn's Sidebar (CLI in a scratch copy, adapted: research Q1) as `ui/sidebar.tsx`.<br>• `AppShell` on it: 240 / 56 px with the remembered toggle, the drawer below 860 px, the organisation's name and logo, groups and one current entry.<br>• The 48 px top bar with the `search`, `menus`, `notifications` and `account` slots; no breadcrumbs.<br>• `main` padding, the `notices` slot, `page/BackLink` and `staticData.back`, the page title.<br>• The `shell` breakpoint, `SHELL_DRAWER_QUERY`, the test setup's query.<br>• `e2e/smoke/shell.spec.ts`; the specs that pressed "Open menu".<br>• This plan | M | — | `ui/sidebar.tsx`, `shell/AppShell.tsx`, `shell/AppSidebar.tsx`, `shell/sidebar-state.ts`, `page/BackLink.tsx`, `routes/_shell.tsx`, `app/navigation.ts` (exports only), `app/branding.ts`, `styles/index.css`, `test/setup.ts` |
| T2 | **Navigation.**<br>• Administration as section entries (design §4), each the first page the viewer may see, current on all its pages.<br>• Dashboard for `unitScope` (`Viewer.unitScope` from team access or `memo.dashboard.read`).<br>• Committee types after Memos; the Inbox badge slot (filled in E04).<br>• The Administration overview unchanged (`adminItems`) | M | T1 | `app/navigation.ts`, `navigation.test.ts`, `features/auth/session.ts` (`viewerOf`), `routes/_shell.tsx` (the team-access read), `features/admin/AdminHomePage.tsx` (check only) |
| T3 | **Search (⌘K).**<br>• The "Search memos… ⌘K" button (Ctrl K off Apple); 640–859 px it fills the bar; the phones' search icon to the Search page.<br>• The palette: the kit `Dialog` with Base UI Autocomplete `inline`, `SearchBox`'s suggestions, recent words and saved searches; ⌘K, Ctrl K and "/" open it; lazy chunk | M | T1 | `features/search/SearchBox.tsx` → `SearchButton.tsx` + `SearchPalette.tsx`, `search-messages.ts`, `routes/_shell.tsx`, `e2e/smoke/search.spec.ts` |
| T4 | **Bell and account menu.**<br>• The bell's dot and name; on desktop the Popover with the five latest, Mark all as read, See all, settings; on phones the link (D2).<br>• The account trigger (avatar, name and email from 1024 px) and its menu with Language and Theme; the two top-bar menus leave for signed-in people | M | T1 | `features/notifications/NotificationBell.tsx` (+ a lazy `BellPanel.tsx`), `features/auth/AccountMenu*.tsx`, `account-menu.ts`, `shell/LocaleMenu*`, `shell/ThemeMenu*`, `routes/_shell.tsx`, `e2e/smoke/notifications.spec.ts` |
| T5 | **Page states.**<br>• `page/States.tsx` (design §6): `LoadingState` with "Still loading…", `PageSkeleton`, `EmptyState` with Clear filters, `ErrorState`, `SectionError`, `MissingState`, `NotFoundState`, `NoAccessState`; `pageStateFor(problem)`.<br>• Not found at the root; no access in the shell (`app/page-access.ts`).<br>• The gallery's Page states section | M | T1 | `components/page/States.tsx`, `app/page-access.ts`, `routes/__root.tsx`, `routes/_shell.tsx` (the guard), `features/patterns/PageStatesSection.tsx`, `PatternsPage.tsx` |
| T6 | **Session ended and offline.**<br>• Backend NOTES 9: `urn:memo:problem:session-ended` with `reason SESSION_ENDED` when the session cookie came without a session; `SessionCookieNames`; `SessionEndedIT`; ADR-0023 amendment.<br>• Web: the signed-out `AlertDialog` (opaque, once, `next`, the console's sign-in); the offline bar with the health check | M | T1 | backend `common/web/ProblemResponses.kt`, `ProblemTypes.kt`, `SecurityConfig.kt`, `identity/session/Sessions.kt`, `identity/operator/OperatorSecurityConfig.kt`; web `main.tsx`, `api/http.ts`, `shell/SignedOutDialog.tsx`, `shell/OfflineBar.tsx`, `routes/_shell.tsx`, `features/platform/PlatformFrame.tsx` (the console's sign-in only) |
| T7 | **Operator shell.**<br>• The dark bar (`--bar-*` tokens, both themes), "Memo & Meetings · Platform administration", the two links, the operator's name and email, Sign out, language and theme; phones' ⋯ sheet; full-width pages | S | T1 | `features/platform/PlatformFrame.tsx`, `platform-messages.ts`, `styles/tokens.css`, `e2e/smoke/platform.spec.ts` |
| T8 | **Back links.**<br>• `staticData.back` on every deeper route without its own link; the existing links in the Rules' words ("Back to …"); the committee routes after E02 T6c | S | T1; E02 T6c for the committee routes | `routes/_shell/_signedIn/*.tsx`, the features' own back-link messages |
| T9 | **Close.**<br>• Visual baselines re-rendered (mode `all`); the full e2e suite green; bundle within P5.<br>• `shell.spec` at 390, 800, 1280 and 1440 px in light, dark and Arabic; the keyboard and reflow pass over the frame.<br>• D2 fixed in `NOTES.md`; the States boards' "New, not in the app yet" tags dropped.<br>• `components/README.md` ("Frame"), ASVS rows (V7.4, V3.7), the log, STATUS | M | T2–T8 | `e2e/__screenshots__/`, `docs/design/web-ui/NOTES.md`, `canvas/project/States*.dc.html`, `components/README.md`, `docs/security/` |

**Parallel:**
- **Group A:** T1 alone. The others need its frame and slots, so it is kept small and lands first.
- **Group B**, once T1 is merged, each in its own worktree: **T2, T3, T4, T5, T6 and T7**. They meet only in `routes/_shell.tsx` (one line each) and the message catalogues; T5 reads `navigation.ts` through `visibleTo`, which T2 keeps.
- **Group C:** **T8** beside Group B; its committee routes wait for E02 T6c.
- **Group D:** **T9** after T2–T8.
- T6 is the only task with backend work; it holds the local stack's lock longest (the backend IT runs on Testcontainers, the journeys on the stack). The others need the stack only for their journeys.
- Shared files and how to merge them: `design.md §13`.

## Acceptance criteria
- **T1:**
  - **Given** a 1280 px window, **when** "Toggle navigation" is pressed, **then** the sidebar is 56 px with icons only, every link keeps its name, the button says `aria-expanded="false"`, and after a reload it is still collapsed.
  - **Given** an 800 px or 390 px window, **when** "Open navigation" is pressed, **then** a sheet named "Main navigation" opens from the start side, a link in it navigates and closes it, and Escape closes it with focus back on the button.
  - **Given** any page, **then** exactly one entry has `aria-current="page"`, the top bar is 48 px with no breadcrumb, and the tab reads "{page} · Memo & Meetings".
  - **Given** a route with `staticData.back`, **then** "Back to {page}" shows above its title and goes there.
  - **Given** Arabic, **then** the sidebar is on the right and the drawer opens from the right.
  - The CSP fixture and axe pass on the frame in light, dark and Arabic; the first route stays within 250 KB gzip.
- **T2:**
  - **Given** an organisation administrator, **then** Administration shows Overview, Users, Memo types, Committee types, Workflows, Open tasks, Security and Audit, and on `/admin/roles` the Users entry is current.
  - **Given** someone with only `audit.read`, **then** it shows Overview and Audit.
  - **Given** someone with no unit and no `memo.dashboard.read`, **then** Dashboard is not in the menu, and `/dashboards/approvals` still opens on Me.
- **T3:**
  - **Given** any signed-in page, **when** ⌘K, Ctrl K or "/" is pressed outside a field, **then** the palette opens with focus in "Search memos"; Escape closes it and focus returns.
  - **Given** typed words, **when** Enter is pressed, **then** the Search page opens with the words in the fragment.
  - **Given** a 390 px window, **then** the top bar has a search icon that opens the Search page.
- **T4:**
  - **Given** a desktop window and unread notifications, **when** the bell is pressed, **then** the five latest show with Mark all as read, See all notifications and Notification settings.
  - **Given** a phone, **then** the bell opens the Notifications page.
  - **Given** the account menu, **then** it holds My security, My committees, My meetings, Notification settings, Language, Theme and Sign out, and the top bar has no separate language or theme menu for a signed-in person.
- **T5:**
  - **Given** an unknown address, **then** "This page does not exist." shows inside the frame with Go to Home.
  - **Given** someone without `identity.users.manage` at `/admin/users`, **then** "You do not have access to this page." shows and the users list is not requested.
  - **Given** a list still loading after 10 s, **then** "Still loading…" shows under the skeleton rows.
  - **Given** a failed read with a correlation id, **then** the reference shows with Try again, and only that section when only a section failed.
- **T6:**
  - **Given** a session that ended (idle, absolute, revoked, signed out elsewhere), **when** the next API call is made, **then** the API answers 401 `session-ended` with `reason SESSION_ENDED`.
  - **Given** a request without the cookie, **then** it is the plain 401; **given** a partial session, `mfa-required`.
  - **Given** that answer in the app, **then** "You were signed out" shows once over an opaque backdrop, and "Sign in again" goes to sign-in and back to the same page.
  - **Given** the browser goes offline, **then** the offline bar shows; **when** the health check answers, **then** it goes and the page's data refreshes.
- **T7:**
  - **Given** the console in light or dark, **then** the bar is dark with 4.5:1 text, says "Memo & Meetings · Platform administration", marks the current page and shows the operator's name.
  - **Given** a 390 px window, **then** the links are in the ⋯ sheet with 44 px targets.
- **T8:** **given** any page below a menu entry, **then** it has exactly one back link, "Back to …".
- **T9:**
  - The full e2e suite is green and the baselines are re-rendered.
  - The first route is within 250 KB gzip.
  - The frame passes the keyboard and 400 % reflow pass in English and Arabic.

## Tests to write
See `test-plan.md`.
