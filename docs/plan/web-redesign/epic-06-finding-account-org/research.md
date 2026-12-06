# E06 Finding things, account and organisation — research

> The overview gives E06 no research question of its own (`../overview.md §6`) and no planned ADR; it names NOTES 6–7 (notification filters and context) and X14 (single sign-on, hidden). One ADR comes with this plan, ADR-0074 (notification context at read time, proposed; T2 accepts it). The rest came up while reading the 20 boards of E06 (10 screens, desktop and phone) against the code on 2026-12-06. Versions are the repository's; nothing is taken from memory.

## Versions
- **No package is added.** The pages use the kit E02 built (`web/src/components/README.md`), the frame E03 built, E04's list kit (`FilterButton`, `SortButton`, `useShowMore`, `DataTable` with Show more), E07's admin kit where a page is a settings form (`SaveBar` is not needed: My security and Notification settings save per action) and E09 T1's `ResponsiveMenu` with `text` and `DataTable` phone lines. `@base-ui/react` 1.9.0 and `recharts` 3.10.1 stay on the lockfile's versions (`web/package.json`).
- **Charts.** The dashboard's new forms (a dot-and-range plot for cycle time, lines with end labels for throughput) are drawn with the Recharts already pinned and already proved under the CSP (`features/dashboard/charts.tsx`, its CSP-safe setup). No chart library is added.
- **No GeoIP.** The board's "Dhaka, Bangladesh" on a sign-in notice would need a GeoIP library and a database refreshed every month on every installation, including on-premise ones without outbound access. Not adopted (decision 2 in `log/plan.md`), so not researched further.
- **Backend:** no new library. The new reads follow each module's patterns (`notification` `Inbox`, `search` `SearchFinder`, `org` `OrgViews`, `identity` `MfaController`).
- No `docs/dependencies.md` row is needed.

## What exists (read for this plan)
- **Web.** About 13,000 lines in eight feature folders, built in Phases 1a–3 and moved onto the kit in redesign E02:
  - `features/search/` (Search, Saved searches, the save dialog, the ⌘K palette and the top bar's button; 2,700 lines with tests). The palette and `searchBox.*` belong to the shell (E03) and stay.
  - `features/notifications/` (the page, the bell and its panel, Notification settings and watch settings, **and the administrator's Email page `MailSettingsPage`, which is E07's**; 2,400).
  - `features/dashboard/` (the Approvals dashboard, its charts and `Figure`, which committee analytics also uses; 1,340).
  - `features/auth/` (sign-in, the code step, enrolment, reset, invitation, `AuthLayout`, the step-up dialog, the account menu; 1,830).
  - `features/me/` (My security; 370), `features/health/` (Platform status; 160), `features/org/` (Organisation, Position, their dialogs, the history list and the app-wide `PeoplePicker`; 1,760).
  - Routes: `_auth/{login,login_.enrol-mfa,reset-password,invitation}.tsx`, `_shell/status.tsx` (outside `_signedIn`: signed-out visitors see it), `_shell/_signedIn/{search,search_.saved,notifications,me.notifications,me.security,dashboards.approvals,org,org_.positions.$positionId}.tsx`.
- **Shared with other epics** (exports and keys kept):
  - Home (E04): `HomeSaved` reads `listSavedSearchesOptions` and `locationOf` (`search/search-params.ts`); `YourUnit` reads `approvalsDashboardOptions` and `useScopeOptions` (`dashboard/scope.ts`); `HomeNotifications` reads `notificationText`, `nmv.unreadItem`, the list's query key and `markNotificationRead`.
  - The shell (E03): `NotificationBell`, `BellPanel`, `SearchButton`, `SearchPalette`, `AccountMenu*`, `StepUpProvider` / `StepUpDialog`.
  - Administration (E07): `MailSettingsPage` and the `mail.*` keys; `notification-messages.ts` `templateLabel` and `statusLabel`; `access/UserDetailPage` links to `/org` and `/org/positions/$positionId`.
  - The operator console (E08): `AuthHeading` and `FormAlert` (exported by `AuthLayout.tsx`), the kit's `InputOTP`, `link-token.ts`. NOTES' "Operator console" says the console uses `AuthLayout`; the code uses `PlatformFrame` and `PlatformCard` (E06-D17).
  - Everyone: `org/PeoplePicker` (about 31 importers in E04, E05, E07, E09 files) stays where it is, untouched.
  - Meetings (E09): `components/StatusBadge.tsx` (`status.*`), used by the meeting pages; the status page stops using it but it is not changed.

## The reads the boards need (API first, all in T2)
Every value, count and state on the 20 boards was checked against the views the pages read (`web/src/api/generated/types.gen.ts`, and the controllers and stores where a view was in doubt).

| # | Board | Need | Today |
|---|---|---|---|
| E06-a (NOTES 6) | `Notifications` | Unread only and a category, with the cursor | `GET /me/notifications` takes `cursor` and `limit` only (`notification/internal/NotificationsApi.kt` `Inbox.page`). `category` is stored on every row (`notification_item.category`, `V2__notification_items_preferences.sql`), so the filter is one condition each |
| E06-b (NOTES 7) | `Notifications` | A second line: the memo's subject and step, when it was due, the note that mentions you and who wrote it, the meeting's number and time and "as a guest", the action's title, the unit of a granted role, the browser of a sign-in | Nothing of it. `params` hold the reference, committee, date and organisation only, by design: the same map feeds the email outbox, and emails never carry a subject, a remark or an action's title (`MemoNotifier.kt`, `Notifications.kt` on ADR-0067). `MEMO_MENTIONED` does not carry the note's id; `ROLE_GRANTED` carries the role but not its unit (`AccessAdmin.kt`) |
| E06-c | `Search` | Facet counts for the values not chosen ("In review 4 · Approved 2" stays listed after "In review" is ticked) | Facets are counted over the candidates after every filter, the facet's own included (`search/internal/SearchResults.facets`, `SearchFinder.find`), so ticking a status leaves one status listed. The web keeps the chosen values without a count (`SearchPage.tsx`) |
| E06-d | `Saved` | The criteria as chips with the memo types' and units' names | `SavedSearchView.query` holds ids only (`SearchQuery.types`, `units`) |
| E06-e | `Position` | "Held by" and reporting-line changes in the position's history ("Changed (holder: {old} → {new})", "assignment … cancelled") | The history reads the audit trail for `org.position` only (`OrgViews.history`); assignments are audited as `org.assignment` (`Assignments.kt`) and reporting lines as `org.reporting_line` (`ReportingLines.kt`) |
| E06-f | `Org`, `Position` | Show more under a long history (Rules: every list pages with Show more) | The history stops silently at `limit=50` with no cursor |
| E06-g | `Position` | The unit's path ("Head Office › Credit Risk") | `OrgPositionDetail.unit` is an `OrgUnit` without its path; only `OrgUnitDetail` has `path` |
| E06-h | `SignIn` (newpw, invite), `Security` | The password's minimum length in the hint | Hard-coded "12" in the web (`auth/password-messages.ts`, `security.password.new.hint`), while the minimum is a tenant setting of 12–128 (`PasswordPolicy`, `SecurityLimit`). A tenant at 15 is told "Use at least 12 characters." and refused. No anonymous read gives the minimum, and `TOO_SHORT` does not say it |
| E06-i | `Security` ("Set up a new authenticator") | Replace the authenticator from My security, behind "Confirm it is you" | `POST /auth/mfa/enrolment` and `…/confirm` work from a complete session **without step-up** (`identity/auth/MfaController.mayEnrol`: `sessionComplete || !enrolled`). A stolen session can swap the authenticator and take fresh recovery codes. `AGENTS.md §3.4` asks step-up for security-setting changes; changing the password and new recovery codes already require it (`MeController`) |

**Checked and present** (the main ones; per board in `design.md`):
- Search: every row field (`SearchResultView`: `number`, `status`, `origin`, `typeName`, `unitName`, `updatedAt`, `snippet`, `foundIn`), the count and `capped`, the cursor, the facets' labels.
- Saved searches: name, `createdAt`, `updatedAt`, `version` (If-Match), rename and delete.
- Notifications: `NotificationView{kind, category, params, link, createdAt, read}`, `UnreadCount`, mark one and mark all read. Settings: `PreferenceView{category, channel, enabled, mandatory}` for five categories × two channels, `WatchSettings{autoWatch, email}`; "Emails go to …" from the session's `email`.
- Approvals dashboard: every tile, figure and the "Showing" line from `ApprovalsDashboard` (`pendingByAge`, `overdue`, `pendingByPerson`, `cycleTimes`, `throughput`, `unit`, `from`, `to`). No gap.
- Sign-in: every screen's call (`/auth/login`, `/auth/mfa`, `/auth/password-reset` and `…/complete`, `/auth/mfa/enrolment` and `…/confirm`, `/auth/invitations/lookup` and `…/accept`), the same 401 for every wrong sign-in, 429 with `Retry-After`.
- My security: `Me.mfaEnrolled`, `PUT /me/password`, `POST /me/recovery-codes`, `MySession{current, ipAddress, userAgent, signedInAt, lastActiveAt}`, `DELETE /me/sessions/{id}`; the browser and system from `me/device-label.ts`.
- Platform status: `Health{status, checkedAt, components[{name, status}]}`, public, 503 with the same body when down. Every description and impact line is the web's copy, keyed by component name. No gap.
- Organisation and Position: the tree (`OrgUnit.parentId`), `OrgUnitDetail.path`, `canManage`, `OrgPositionWithHolder{holder, holderSince}`, `OrgAssignment` (the held-by list and its phases from today), `OrgReportingLine{reportsTo, validFrom}`, "Vacant since" from the newest ended assignment, the history entries. No step-up on organisation writes (nothing calls `StepUpCheck`), and the boards draw none.

**Not gaps** (the board is corrected instead; `design.md §8`):
- `Search`: "Amount (BDT)": no currency exists in the contract; "Amount".
- `Search` (phone): "Show 6 results" in the filter sheet would cost one audited, rate-limited search per tick (30 a minute, `SEARCH_PER_USER`); "Show results" (decision 6).
- `Search`: the save dialog's `atLimit` state before saving. The limit (50) is a server constant; the dialog shows the board's alert when the server refuses with `SAVED_SEARCH_LIMIT` (decision 8).
- `Saved`: "Newest first" is a sort in the browser (at most 50 rows).
- `Notifications`: the sign-in's place; the browser and system come from the stored device line (decision 2). The mention and the followed memo's update under "Memos you follow": the server files them under Memo approvals (decision 3).
- `Prefs`: the "Memos you follow" email switch: `MEMO_WATCHED` has no email of its own and is sent by the watch setting (`MemoWatchDelivery`), so the board's radios are the email control (decision 9).
- `Status`: "Not in use for your organisation": `DISABLED` means the service is not set up on this installation (`DocumentServerProbe`, `SocketProbes`).
- `SignIn`: an 8-character recovery code (the server's are 10, `XXXXX-XXXXX`, `RecoveryCodes.kt`); the invited person's full address (the lookup masks it, `RecoveryController`).
- `Org`: "5 positions, 1 vacant" and "2 sub-units" count with the organisation's terms, which ADR-0032 forbids (`org-messages.ts`).

## The X items and earlier work
- **NOTES 6–7** are E06's (overview §5) and are not built: E06-a and E06-b.
- **X14** (single sign-on): no backend exists (no OIDC or SAML yet; Phase 1b E01). The board's `sso` tweak stays off; nothing is built, and the button's place is noted in `design.md §4.4` for 1b.
- **Built by earlier epics:** the bell's dropdown on desktop and the page on phones (overview D2, E03 T4); the Dashboard's `unitScope` audience in `navigation.ts` and Home's Your unit card (IMPROVEMENTS 46, E04); `SESSION_ENDED` (NOTES 9, E03 T6). No other X item touches these pages.

## Questions answered while planning
- **Q1. Is the dashboard's "open on the first unit" built?** No. The page falls back to `scope ?? 'me'` and lists Me first (`ApprovalsDashboardPage.tsx`, `scope.ts`). NOTES "Home and Dashboard" asks for the first unit and Me last. `YourUnit` takes the first unit option, so moving Me last does not change Home.
- **Q2. Do the sign-in pages load a catalogue part?** No. Only `_shell.tsx` and `routes/platform.tsx` wrap pages in `CatalogueGate`; `_auth.tsx` has none, so every sign-in string is in core. Arabic core is **13.1 KiB** of 15 (2026-12-06, `node scripts/catalogue-size.mjs`); its largest prefixes are `memo` (17.4 KB raw), **`org` (108 keys, 4.2 KB raw)**, `notifications` (2.1), `nav` (1.9), then `login`, `reset`, `enrol`, `invitation`, `password` (3.8 together) and `health` (0.5). `org.*` is read only under `/org` (`features/org/*`; `terms.test.tsx` uses one id as a sample). See `design.md §3.1`.
- **Q3. Does the notification list need a new index for the filters?** Not shown yet. Rows are per person and kept 13 months (monthly partitions on `created_at`, a DEFAULT partition, indexes on the parent). The cursor uses `notification_item_user_idx (tenant_id, user_id, created_at DESC, id DESC)`; `notification_item_unread_idx (tenant_id, user_id) WHERE read_at IS NULL` serves the count only. A person with 20,000 rows and few unread would read through their own rows to fill a page of unread. T2 measures it (decision 4) and adds the partial index only if the budget is missed, built per partition `CONCURRENTLY` and attached, never with a plain `CREATE INDEX` on the parent, which would block notification writes while it builds.
- **Q4. Is the mention's note readable when the notice is read?** Not necessarily: a mention is refused at write time when the person cannot read the memo (ADR-0049), but access can be taken away later, and a note can be corrected. A snapshot in `params` would keep showing it for up to 13 months and would go into the email outbox. Hence context at read time (ADR-0074).
- **Q5. What does "Set up a new authenticator" do today?** My security links to `/login/enrol-mfa`, which leaves the shell for the sign-in frame and replaces the recovery codes (`MfaService`). The board draws the button without a flow. Decision 10.
- **Q6. Does Platform status need a sign-in?** No. `HealthController` is a public endpoint and the route is outside `_signedIn`; signed-out visitors see it in the shell's signed-out frame with the language and theme menus. The boards draw only the signed-in frame; both stay.
- **Q7. Are the notification categories on the board the server's?** Yes, five: Memo approvals (`WORKFLOW`), Meeting invitations (`CALENDAR`), Memos you follow (`WATCHING`), Security, Access and administration (`ADMINISTRATION`), as `nm.category*` already says. 83 kinds; their text is `notificationKinds.*` (`notification-messages.ts`). The phone board lacks "Access and administration" and renders the calendar's label as "undefined".
- **Q8. Bugs found while reading** (fixed in the task that owns the page):
  - the save dialog allows 200 characters, the server and the board 100 (`SaveSearchDialog.tsx`; T3);
  - after a 412 the organisation dialogs say "It was reloaded" but nothing is refetched (`OrgPage.tsx`, `PositionPage.tsx`; T8);
  - after a password change the sessions list is not refetched, although the server ended the others (`MySecurityPage.tsx`; T7);
  - the password hint says 12 whatever the tenant's minimum (E06-h; T2, T6, T7);
  - replacing the authenticator needs no step-up (E06-i; T2).
