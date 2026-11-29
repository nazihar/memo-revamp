# E03 App shell and page states — research

> E03 has no research question of its own in the overview (`../overview.md §6`). These are the questions its design raised, answered from the sources below (accessed 2026-11-30) and the code. Versions are the repository's, checked against the registry the same day; nothing is taken from memory.

## Versions
- `@base-ui/react` **1.9.0** (MIT): the registry's `latest` on 2026-11-30 is still 1.9.0, the version E01 proved under the CSP. It ships `autocomplete`, `combobox`, `dialog`, `drawer`, `menu`, `popover`, `tooltip` and `avatar`; E03 uses only these, so no package is added.
- shadcn CLI **4.23.1**, style `base-nova` (`web/components.json`, E01). `add sidebar` was run in a scratch copy with a bare `package.json` (never in `web/`); it pulled `sidebar`, `sheet`, `tooltip`, `input`, `separator`, `skeleton`, `button` and the hook `use-mobile`. Only `sidebar.tsx` is taken; the kit already has the others (`ui/dialog` `Sheet`, `ui/tooltip`, …).
- No new dependency, so no `docs/dependencies.md` row.

## Q1 — The sidebar: shadcn's Sidebar or our own frame
The Rules (§1, "Shell: Sidebar, Breadcrumb, Tooltip, Separator, ScrollArea, Command (⌘K)") and the build note say to add the shadcn component rather than hand-build one.

What shadcn's `sidebar.tsx` (base-nova, 723 lines, read in the scratch copy) does, against what the boards and our rules need:

| shadcn | Boards / our rules | Change |
|---|---|---|
| Open state in a cookie, `sidebar_state`, 7 days | No tokens in browser storage; a preference needs no cookie sent with every API request | Kept in `localStorage` (`memo.sidebar`), read once at start, like `memo.theme` |
| Ctrl/⌘ B toggles it | Ctrl B is bold in the note sheet editor (TipTap) and in ONLYOFFICE | No shortcut |
| Widths 16 rem, icon 3 rem, phone 18 rem | 240 px, 56 px, drawer 280 px (Rules §5) | 15 rem and 3.5 rem; the drawer takes the kit Sheet's 18 rem (288 px; the Phone board draws 300) |
| Phone below 768 px (`useIsMobile`), a shadcn Sheet with English "Sidebar" | A drawer below 860 px; our `Sheet` (Base UI, `side` by direction, `ModalLayer`) | `useMediaQuery('(max-width: 859.98px)')`; the kit's `Sheet`, labelled "Main navigation", with a Close button |
| `side` left / right, physical classes (`left-0`, `border-r`) | Logical properties only (Rules §8) | `start-0`, `border-e`; the side follows the reading direction |
| A Tooltip on every menu button, hidden unless collapsed | Tooltips only repeat a name the trigger has (ADR-0071); first-route budget (NFR P5) | The label stays in the link (visually hidden when collapsed), and the tooltip is a lazy part that loads only once the sidebar is collapsed |
| English strings ("Toggle Sidebar") | Every string through react-intl | Our messages |
| `SidebarRail`, `SidebarInput`, `SidebarMenuSub`, `SidebarMenuAction`, `SidebarMenuSkeleton`, `SidebarFooter`, `SidebarSeparator`, `SidebarGroupAction` | Not on any board | Left out; re-add from the CLI if a later board needs one |

**Options:**
1. **shadcn's file, adapted as above** (recommended). Pros: the composition API every shadcn example uses (`SidebarProvider`, `Sidebar`, `SidebarGroup`, `SidebarMenuButton` with `render`, `SidebarMenuBadge`); it follows the Rules. Cons: about 250 lines to own; the changes above are ours to keep across CLI updates (the file's first-line comment says what changed).
2. **Our own frame on kit parts** (what `AppShell` is today). Pros: smaller. Cons: against Rules §1; every later shadcn sidebar pattern would be hand-ported.

**Decision:** option 1, in `components/ui/sidebar.tsx`, under ADR-0071 (no new ADR: it is a shadcn Base UI component with the CSP and RTL rules applied). It sets `--sidebar-width` through React's `style` prop, which React applies through the CSSOM (`element.style.setProperty`), allowed by `style-src 'self'` (E01 R1).

## Q2 — ⌘K search
Today the top bar has `SearchBox` (Phase 3 E05): an input with our own ARIA 1.2 combobox (memo suggestions after three letters, recent words for this session, saved searches; "/" focuses it). The boards draw a button, "Search memos… ⌘K", and the Rules list "Command (⌘K)".

How others do it: GitHub's command palette opens with Ctrl K or ⌘ K, starts in navigation mode, and switches to search or commands by a prefix; Enter opens the highlighted result (GitHub Docs, "GitHub Command Palette", https://docs.github.com/en/get-started/accessibility/github-command-palette, accessed 2026-11-30). Adopt: one shortcut, Enter opens, the palette is a dialog. Do better: no prefixes to learn; our palette has one job, finding memos, with recent and saved searches under the field.

**Options:**
1. **Base UI Autocomplete inside the kit's `Dialog`** (recommended). Autocomplete is Base UI's free-text field with suggestions (Combobox is for a remembered choice); its `inline` prop renders the list in place, for a list inside a dialog (Base UI docs, https://base-ui.com/react/components/autocomplete, accessed 2026-11-30). No new package; the Dialog is already proven under the CSP and axe (E02 T2).
2. **cmdk 1.1.1** (shadcn's `Command`). A new package, and E01 recorded that Base UI's Combobox family replaces it (E01 research R1).
3. **Keep the field and add ⌘K to focus it.** Least work, but against the boards (a button that opens a palette) and it keeps a hand-built combobox (Rules §1).

**Decision:** option 1 (T3). The suggestion, recent and saved-search logic of `SearchBox` is kept; only the control changes. On phones the top bar has a search icon that opens the Search page (Phone board), not the palette.

## Q3 — Telling "signed out" from "not signed in" (NOTES 9)
Every 401 today goes straight to sign-in (`main.tsx` `onApiError`). The boards add "You were signed out" for a session that ended mid-task, so the person knows why and comes back to the same page. The server has to say which 401 is which.

**Options:**
1. **The browser sent a session cookie, and no session came of it** (recommended). The entry point checks only that the request carried the session cookie (`MEMO_SESSION`, or the operator's cookie on the console's host) and answers `type: urn:memo:problem:session-ended` with `reason: SESSION_ENDED`. It never looks the id up, so the answer is the same for an expired, revoked or made-up value: no oracle for which session ids exist.
2. **Look the id up** in the session table to say why (timed out, signed out elsewhere, ended from My security). More helpful, but an extra query per 401 and an answer that differs by id. The board's message does not need the why.
3. **Spring Security's invalid-session strategy.** Not reachable here: sessions are read by our `MemoSecurityContextRepository`, and Spring Security never creates or validates sessions itself (`SessionCreationPolicy.NEVER`).

**Decision:** option 1 (T6). The partial session (password accepted, code outstanding) keeps its `mfa-required` 401; a request without the cookie keeps the plain 401, which sends the person to sign-in as today.

## Q4 — Knowing the connection is lost
MDN: `navigator.onLine` is "inherently unreliable" (a LAN with no Internet counts as online; it changes only after the browser checks), so use it for hints, never to disable features; `online` and `offline` events fire on `window` when it changes (https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine, accessed 2026-11-30).

**Decision (T6):** the bar shows when `navigator.onLine` is false **or** a request to our API failed at the network level (`fetch` rejected, not an HTTP error). While it shows, the page asks `GET /api/v1/health` every 15 seconds while visible; the first answer hides it and TanStack Query's `onlineManager` refetches. Nothing is disabled: a mutation that fails offline shows its own error in its dialog (Rules §6), and the bar says nothing sent is saved until the connection is back. Matches the board: "this page checks again by itself".

## Q5 — Where the sidebar's collapsed state lives
- **`localStorage`, per browser** (recommended): a layout preference, not a secret or a token (`AGENTS.md §2`, web sessions); the existing keys are `memo.theme` and `memo.locale`. A person on two screens may well want different layouts.
- A cookie (shadcn's default): sent to the server with every request for no use.
- The server (the overview's R5, for the Inbox's reading pane and next task, answered in E04): more moving parts for a per-device choice.

**Decision:** `memo.sidebar` = `collapsed` or absent. The unit test that checks Web Storage holds only preference keys lists it.

## Q6 — Page titles
The tab title is "Memo & Meetings" on every page today (`index.html`); WCAG 2.4.2 (Page Titled) asks for a title that names the page. The routes already declare a name each (`staticData.crumb`, 58 routes), used only by the breadcrumb that E03 removes. **Decision (T1):** the shell sets `document.title` to "{page} · Memo & Meetings" from the deepest route's name (with the organisation's terms), so the names keep a use and every page gets a title at once.
