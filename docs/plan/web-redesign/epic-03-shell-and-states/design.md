# E03 App shell and page states — design

> Scope: `../overview.md §2` E03 and §5 (NOTES 9). Builds on E01 (ADR-0071, ADR-0072) and E02's kit (`components/README.md`). The source is the boards: the shell on every Screens and Admin board (Home, Main, Phone, Users, …), `Rules.dc.html` §5 (layout and breakpoints), §6 (states) and §10 (operator console), the Page states boards (`States`, `StatesPhone`) and `NOTES.md` (behaviour notes, NOTES 9, the operator console). One backend change, expand-only (§7). The plan rides in T1's PR (owner's rule, 2026-11-29).

## 1. Goal
Every page sits in the redesigned frame:
- a sidebar that collapses from 240 to 56 px and is a drawer below 860 px;
- a 48 px top bar with search (⌘K), the bell and the account menu, which takes over language and theme;
- "Back to …" links on deeper pages instead of breadcrumbs;
- the navigation changes the boards make;
- the operator console's dark bar.

And every page can show the Page states boards' states in the boards' words: skeletons, empty, a page or one section failing, not found, no access, offline, signed out. E03 builds the frame and the states; the screen epics (E04–E09) restructure the pages inside it and adopt the states as they rebuild each page.

## 2. What exists and what replaces it
| Today | After E03 |
|---|---|
| `components/shell/AppShell.tsx`: a 232 px sidebar from 1024 px, a Sheet below; a 56 px top bar with breadcrumbs, the search field, language, theme, bell and account | `ui/sidebar.tsx` (shadcn's Sidebar, adapted, research Q1) and `shell/AppSidebar.tsx`; the 48 px top bar of §3.3; no breadcrumbs |
| Tenant identity: `useTenantBranding()` is a stub (always the product name) | The organisation's name from the session (`Session.organisation`) and its logo from `GET /branding` (`logoVersion`), as the sign-in frame does; "Memo & Meetings" under it |
| `navigation.ts`: 30 entries; every admin page its own entry; Dashboard for everyone; prefix matching marks Overview current on every admin page | Administration as section entries (§4); Dashboard for people with a unit; one current entry, the longest match |
| `SearchBox`: an input with our own combobox | A button that opens the search palette (T3, research Q2) |
| `NotificationBell`: a link with a count | A dropdown of the five latest on desktop, the page on phones (Rules §5, D2) |
| `AccountMenu`: initials; My security, My committees, My meetings, Notification settings, Sign out; language and theme as two more top-bar menus | Avatar, name and email (avatar only below 1024 px); the menu adds Language and Theme; the two top-bar menus go (they stay on the sign-in frame and the operator bar) |
| `page/States.tsx`: `EmptyState`, `LoadingState` (five 36 px bars), `ErrorState` | The states of §6, with the boards' words |
| Unknown address: TanStack Router's default "Not Found" text, outside the frame | "This page does not exist." in the frame |
| A page the menu does not show the person: whatever its API's 403 produces | "You do not have access to this page." |
| Any 401: straight to sign-in | `SESSION_ENDED` (§7): "You were signed out" and back to the same page; other 401s as today |
| No offline handling | The offline bar (§7) |
| `PlatformFrame`: a light bar with product, console name, two links, language, theme, Sign out; pages at 64 rem | The dark bar of Rules §10, full-width pages (§8) |
| Every tab titled "Memo & Meetings" | "{page} · Memo & Meetings" (research Q6) |

## 3. The frame
### 3.1 Breakpoints (Rules §5)
| Width | Frame |
|---|---|
| ≥ 1024 px | Full shell: sidebar 240 px (or 56 collapsed), the account button with name and email |
| 860–1023 | The account button shows the avatar only |
| 640–859 | The sidebar is a drawer (the kit's Sheet from the start side, 288 px; the boards draw 280–300); the search button fills the top bar |
| < 640 | Phone: 44 px targets in the top bar (menu, organisation, search icon, bell, avatar); everything else as E02 made it (lists, bottom sheets) |

A Tailwind breakpoint `shell` (53.75 rem = 860 px) carries the 860 px rule in CSS (`shell:` and `max-shell:`); the JS query `(max-width: 859.98px)` (`lib/use-media-query`, `SHELL_DRAWER_QUERY`) decides whether the Sheet or the fixed sidebar is mounted, as shadcn's `isMobile` does.

### 3.2 The sidebar
- **Header:** the organisation's logo (or its first letter on a 32 px primary tile), its name (one line, truncated, the full name as the link's accessible name) and "Memo & Meetings" under it. It is a label, not a switcher (NOTES behaviour).
- **Groups:** Work, Administration, Developer (dev builds only). Group labels are 12 px muted text in sentence case. Items are 32 px (`touch:` 44), a 16 px icon, the label, an optional count on the end (`SidebarMenuBadge`; the Inbox count arrives with NOTES 1 in E04). The current page has `aria-current="page"`, the `--active` background and medium weight.
- **Collapsed (56 px):** icons only. Each link keeps its name in the DOM (visually hidden) and gets a tooltip that repeats it (lazy, research Q1). Group labels keep their height but are hidden, so items do not jump. The header shows the logo tile only.
- **Toggle:** the top bar's first button, "Toggle navigation", `aria-expanded`, `aria-controls` the sidebar. At ≥ 860 px it collapses or expands the sidebar and the choice is remembered (`localStorage` `memo.sidebar`, research Q5). Below 860 px the same place holds "Open navigation", which opens the drawer.
- **Drawer:** the kit's `Sheet`, `side="start"`, labelled "Main navigation", with the header, a "Close navigation" button and the groups. A link closes it; Escape and a press outside close it; focus returns to "Open navigation" (E02 T2's rules).
- The sidebar is a `nav` landmark named "Main navigation"; the skip link "Skip to main content" stays the first tab stop.

### 3.3 The top bar
48 px, `border-b`, the page's background, sticky at the top of the content column. In order (logical, so it mirrors in Arabic):
1. the navigation toggle (§3.2), then a 16 px divider;
2. **search** (slot, T3): the 280 px "Search memos… ⌘K" button; 640–859 px it fills the bar; on phones a search icon that opens the Search page;
3. a spacer;
4. **menus** (slot): language and theme until T4 moves them into the account menu; for anonymous visitors (the status page, the gallery) they stay here;
5. **bell** (slot, T4), a divider, **account** (slot, T4).

`AppShell` takes these as props (`search`, `menus`, `notifications`, `account`) from `routes/_shell.tsx`, so T3 and T4 change their own components and one line each in `_shell.tsx`, not the frame.

### 3.4 The content
- `main#main`, full content width (Rules §6), padding 20 px top, 32 px bottom, 24 px on the sides (16 on phones).
- **Notices** (slot, T6): the offline bar sits at the top of `main`, above the page.
- **Back link:** a page deeper than its menu entry shows "‹ Back to {page}" above its title (Rules §5, §7), from `page/BackLink`. A route can declare it (`staticData.back: { to, label }`) and the shell renders it above the page; a page that builds its own back link (the meeting, minutes and resolution pages) keeps it. T8 adds `back` to the routes that have none.
- **Page title:** `document.title` = "{page} · Memo & Meetings" from the deepest route's `staticData.crumb`, with the organisation's terms (`useTerms`); "Memo & Meetings" alone where no route names the page.

## 4. Navigation (T2)
`navigation` stays the flat list of pages with their audiences, in its order (the Administration overview, `adminItems`, and the no-access check of §6 read it). Added beside it:
- **Sections** (`adminSections`, a table of sections and their pages' ids in order, so `navigation`'s order and the overview stay as they are). The sidebar shows one entry per section: the first page in the section the viewer may see, under that page's name and icon, current on every page of the section. Sections and their order (the Admin boards' sidebar, D5):

  | Entry | Pages, in order |
  |---|---|
  | Overview | Overview |
  | People and access | Users, Roles, Classification |
  | Memos | Memo types, Memo numbering, Distribution lists |
  | Committee types | Committee types |
  | Workflows | Workflows, Delegation of authority, Queues, Substitutions, Business calendar |
  | Open tasks | Open tasks |
  | Organisation-wide settings | Security, Email, Branding, Language and terms |
  | Records | Audit, Import |

  Someone holding only `audit.read` sees Overview and Audit (Farhana's boards): Memo numbering, which `audit.read` may open, has a narrower **`menuAudience`** (`memo.types.manage` or `memo.types.approve`), so it never stands for the Memos section on its own; auditors still reach it from the overview; an organisation administrator sees eight entries (the Admin boards, with Audit). The section links row on each admin page (Rules §9) is E07's; until then the Administration overview lists every page, as today.
- **`match`** is computed, not declared: the current entry is the visible entry whose address is the longest prefix of the current one (a section's entry counts all its section's pages, and on a tie an entry's own address wins), so Overview is no longer current on every admin page.
- **Badges:** `AppShell`'s `badges` slot (by entry id) puts a count at the end of an entry, inside its link so it is part of the name; E04 fills the Inbox's (NOTES 1).

Audiences:
- **Dashboard:** a new audience `unitScope`, true for someone who oversees a unit (`useTeamAccess()`) or holds `memo.dashboard.read` anywhere (NOTES "Home and Dashboard"). `Viewer` gains `unitScope`; `viewerOf` takes the team view's answer. The shell asks the team view (`features/inbox/team-access.ts`, the inbox's query, cached 5 min) only when `memo.dashboard.read` does not already give it. The address still works for anyone and shows Me.
- **Committee entries:** Committees (signed in), Decisions and Committee analytics (`seatOrAnyOf`), Declarations of interest (`anyOf forum.read, forums.manage`), between Status and Organisation; Committee types under Administration after Memos. These match today's audiences; only the order and sections move.

## 5. The top bar's parts (T3, T4)
- **Search palette (T3):** the kit's `Dialog` (`size="list"`, near the top of the window); phones open the Search page instead. Inside, Base UI Autocomplete with `inline`: the field "Search memos" and, under it, the groups `SearchBox` has today (suggested memos after three letters, recent words, saved searches, "All saved searches"). Enter on the text searches (`/search#q=…`, words in the fragment, never the query string, as today); Enter on an option opens it. ⌘K / Ctrl K and "/" (outside a field and when no modal is open) open it; Escape closes it and focus returns to the button. The palette is a lazy chunk; the button is on the first route.
- **Bell (T4):** a dot while anything is unread (and the count in its name: "Notifications, 4 unread"). On desktop a Popover: "Notifications", "Mark all as read" (disabled with nothing unread), the five latest (`GET /me/notifications`, the unread ones marked with words), "See all notifications" and a settings icon link to Notification settings. Opening a notification marks it read and goes to its page. On phones the bell is a link to the Notifications page (Rules §5; D2). The popover's code loads when first opened; the unread count keeps its 60 s poll.
- **Account menu (T4):** the trigger shows the avatar (initials) with name and email at ≥ 1024 px, the avatar only below; its name is "Account menu, {name}". The menu: name and email; My security, My committees, My meetings, Notification settings; Language (a submenu of the two languages, the current one ticked); Theme (System, Light, Dark as a radio group); Sign out. Language and theme then leave the top bar for signed-in people.

## 6. Page states (T5)
Components in `page/States.tsx` (the `States` boards' words, with Arabic), each sitting in the content area while the frame stays:

| Component | Use | Words |
|---|---|---|
| `LoadingState` (`rows`, `rowHeight`) | A list loading: skeleton rows at the real row height, no spinner; after 10 s a line under them | "Still loading…" |
| `PageSkeleton` | A detail page loading: header, tabs, cards and the right column in grey | — |
| `EmptyState` (`title`, `description`, `action`) | Nothing yet: an icon tile, the title, one sentence, the one action that fills it | per page ("You have no drafts.") |
| `EmptyState` with `onClearFilters` | Filters match nothing: the filters stay on screen | per page, and "Clear filters" |
| `ErrorState` (`correlationId`, `onRetry`) | The page could not load | "Something went wrong", "Reference: {id}", "Try again" |
| `SectionError` (`title`, `correlationId`, `onRetry`) | One part failed; the rest stays usable | the section's sentence ("The note sheet could not be loaded. The rest of the memo is fine."), the reference, "Try again" |
| `MissingState` (`object`) | An object that does not exist or that the person may not see: the same words for both | "This memo does not exist, or you cannot see it.", "If someone sent you this link, ask them to share the memo with you.", "Go to Inbox", "Search memos" (other objects pass their own words) |
| `NotFoundState` | An address the app does not know | "This page does not exist.", "Check the address, or start again from Home.", "Go to Home" |
| `NoAccessState` | A page whose menu entry the person may not see | "You do not have access to this page.", "It needs a permission your roles do not give you. If you need it, ask an administrator of your organisation.", "Go to Home" |

Wiring (T5):
- The root route's `notFoundComponent` renders `NotFoundState` inside the shell for signed-in people, and inside the sign-in frame otherwise.
- The shell renders `NoAccessState` instead of the page when the current address belongs to a menu entry the viewer may not see (`app/page-access.ts`, reading `navigation` and `visibleTo`). The server still answers 403; this only gives the right words before the page's own call fails.
- `pageStateFor(problem)` maps a failed read: 403 → `NoAccessState`, 404 → `MissingState` or `NotFoundState`, anything else → `ErrorState` with the problem's correlation id. Pages adopt it as their epic rebuilds them; T5 adopts it where a page today shows a raw error.
- The gallery gains a Page states section (every state, light and dark, English and Arabic).

## 7. Session ended and connection lost (T6)
**Backend (NOTES 9), expand-only:** a request to `/api/v1/**` that needs a session, carries the session cookie (`MEMO_SESSION`; `MEMO_OPERATOR` on the console's host) and has no session behind it gets:

```json
401 application/problem+json
{ "type": "urn:memo:problem:session-ended", "title": "Your session ended.", "status": 401, "reason": "SESSION_ENDED", "instance": "/api/v1/…" }
```

- It covers the idle and absolute timeouts, sign-out elsewhere, sessions ended from My security or by an administrator, and a suspended organisation's revoked sessions (research Q3). The cookie's value is never looked up, so the answer is the same for any value.
- Without the cookie the answer stays the plain 401 ("Authentication is required."). A partial session keeps `mfa-required`. Nothing else changes: no endpoint, no OpenAPI path (the problem is written by the filter chain; `ProblemTypes.SESSION_ENDED` is documented with the others).
- `common.web` must not depend on `identity` (Modulith): the entry point is given the cookie names by configuration (`SessionCookieNames`, a small value in `common.web` that the identity module's `SessionConfig` fills).
- ADR-0023 (local authentication and sessions) gets an amendment line.

**Web:**
- `main.tsx`'s `onApiError`: `SESSION_ENDED` opens the signed-out surface; any other 401 outside the sign-in steps goes to sign-in as today.
- **Signed out:** an `AlertDialog` over an opaque backdrop (the page behind is not left readable on a shared screen), "You were signed out", "Your session ended. Sign in again to carry on; you come back to this page.", one button "Sign in again". It clears the query cache and goes to `/login?next={path and search}` (the fragment stays behind; `next` is checked as today: it starts with one "/"). On the operator console it goes to `/platform/login`. It shows once however many requests fail.
- **Offline bar:** at the top of `main`, `role="status"`: "You are offline. You can keep reading. Nothing you send is saved until the connection is back; this page checks again by itself." It shows when `navigator.onLine` is false or an API request failed at the network level, and hides when `GET /api/v1/health` answers (every 15 s while it shows and the page is visible) or the browser reports `online` (research Q4). Other answers do not hide it, and on hiding only the reads that failed run again (T6: an endpoint that kept failing while others answered would otherwise flip the bar and refetch every read in a loop).

## 8. The operator shell (T7)
- The bar is dark in both themes, from its own tokens in `tokens.css` (`--bar-bg`, `--bar-fg`, `--bar-muted`, `--bar-line`, the same values under `.dark`), checked at 4.5:1.
- Left: the product tile and "Memo & Meetings · Platform administration"; the two links, Organisations and Platform audit (`aria-current`); right: the operator's name and email (from the platform session) and Sign out. Language and theme stay on the bar (an operator has no account menu), styled for it.
- Phones: the links go in a "⋯" sheet (`ResponsiveMenu`), the bar keeps the product and Sign out.
- Pages are full width (the 64 rem cap goes), as the admin pages.
- Out of scope: the operator sign-in in the organisation's frame, Organisations' status tabs and the detail page (E08).

## 9. Back links (T8)
- Every route below a menu entry that has no back link of its own gets `staticData.back` ("Back to Users" on a user, "Back to Organisation" on a position, "Back to the memo" on its document, "Back to Import" on a batch, …).
- The existing ones keep their place and take the Rules' wording where they differ ("All memo types" → "Back to Memo types", "All organisations" → "Back to Organisations").
- The committee routes are done once E02 T6c has merged (their feature files are T6c's until then), and their own links ("All papers of the committee") follow the same rule.
- As built (T8): `staticData.back` on a workflow ("Back to Workflows"), an import batch ("Back to Import") and a memo ("Back to Inbox", as the Memo board draws it; E05 may name where the reader came from). Reworded: memo type, committee type, committee ("Back to Committees"), a paper ("Back to {committee}" for officers; "Back to Committees" for anyone else, who may not open the committee), a committee's analytics ("Back to Committee analytics"), an organisation on the console ("Back to Organisations"); the new-organisation page gains it. Already in the Rules' words: the position, the memo's document, the meeting and its agenda, minutes, action report and resolution, the paper viewer, analytics attendance and a member. Left without one, as their boards draw them: an action (`/actions/…`) and a new memo, which sit under no menu entry.

## 10. What the boards leave out, kept
- The status page and the gallery still render in the frame for anonymous visitors, with "Sign in" in place of the account menu and the language and theme menus in the top bar.
- The Developer group (Patterns) in development and e2e builds.
- `Breadcrumbs` stays in the kit for the Organisation page's unit path (`OrgPage`), which is content, not navigation.
- The 60 s unread poll. (The plan kept the count badge's "9+"; T4 follows the board instead: a dot while anything is unread, the count in the bell's name.)
- The search box's "/" shortcut, recent words for this session only, and the fragment for search words.

## 11. Performance budget
- First-route JS stays within NFR P5 (≤ 250 KB gzip; 209.5 KB after E02 T4, the entry script and its modulepreloads). The sidebar adds Base UI's `useRender` and `mergeProps` only; its collapsed tooltips, the search palette, the bell's popover and the account menu load when first wanted. Each task records the figure in the log.
- At most one new request on a page load: the sidebar's organisation name comes from the session already read, the logo from the branding query the frame already makes, the Dashboard audience from `/me/access` and, for people without `memo.dashboard.read`, the team view's one-row probe (the inbox's query; Home does not make it, so this is one small request per five minutes, answered 403 for most people).

## 12. Tests and guards
- **Component tests:** the frame's landmarks and axe; the toggle collapses and expands, `aria-expanded`, the choice kept across a reload, names kept when collapsed; the drawer opens, a link closes it, Escape and focus back; one current entry; the back link; the page title. T2: sections, the audiences, the current entry. T3: the palette's keys. T4: the bell and the account menu. T5: each state. T6: the signed-out surface once for many 401s, `next`, the offline bar's show and hide.
- **Backend (T6):** `SessionEndedIT` (expired, revoked, signed out elsewhere, a made-up cookie value, no cookie, a partial session, the operator console).
- **E2E:** `e2e/smoke/shell.spec.ts` (T1): collapse at 1280 px and reload, the drawer at 800 and 390 px, the skip link, axe in light, dark and Arabic, the CSP fixture; each later task extends it. The journeys that used the old labels ("Open menu") are updated.
- **Visual baselines:** the frame changes every page's picture; they are re-rendered at the close (T9), as E02 does at T7. The nightly visual job is expected to be red on the frame until then.

## 13. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `routes/_shell.tsx` | T1 (slots), T3 (search), T4 (bell, account, menus), T5 (no-access guard), T6 (notices, signed out) | One line each; merge `master` often |
| `components/shell/AppShell.tsx` | T1 owns it; T5 and T6 only through its slots | Later tasks do not restructure it |
| `app/navigation.ts` | T1 (exports `visibleTo`, the current-entry helper), T2 (sections, audiences) | T5 reads it through `app/page-access.ts` |
| `features/auth/session.ts` (`viewerOf`) | T2 (`unitScope`) | — |
| `main.tsx`, `api/http.ts` | T6 | — |
| `routes/__root.tsx` | T5 (not found) | — |
| `page/States.tsx`, `features/patterns/*` | T5 | — |
| `styles/tokens.css` | T7 (`--bar-*`) | — |
| `styles/index.css`, `test/setup.ts`, `lib/use-media-query.ts` | T1 | — |
| `i18n/messages/*.json` | all | `ar.json` by unioning keys, then `pnpm --filter web i18n` |
| `e2e/smoke/shell.spec.ts` | T1, then T2–T7 add tests | Append, don't reorder |
| `components/README.md`, this folder's `log.md`, `docs/plan/STATUS.md` | all | Append |
