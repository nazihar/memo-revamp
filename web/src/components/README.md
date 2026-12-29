# Building screens

Every screen is built from one kit: `ui/` (controls, overlays, forms) and `page/` (page-level parts). The patterns
gallery (`/patterns`, development and e2e builds only) shows each part with synthetic data, in light and dark, English
and Arabic. The look is the web redesign's (`docs/design/web-ui`, the Rules board): shadcn/ui on Base UI (ADR-0071), the
neutral tokens, Geist and compact density (ADR-0072). The kit was built in redesign E02; its log
(`docs/plan/web-redesign/epic-02-component-kit/log.md`) has the decisions behind each part.

## Where components come from

- **shadcn on Base UI.** A kit file starts from the shadcn CLI (`shadcn@4.23.1 add <name>`, style `base-nova`), and its
  first line names the command. `components.json`'s `aliases.ui` points at `@/components/ui`, where our files of the
  same names live, so **run the CLI in a scratch copy** with a bare `package.json` (never in `web/`, and never `init`,
  which rewrites `index.css` and `lib/utils.ts`), then move the file in by hand. Once added the file is ours: review it
  like code and adapt it as the others are (below).
- **Adapting a shadcn file:** the global focus outline instead of shadcn's `outline-none` and 3 px ring; `--ring`
  borders where a control's edge is its only cue (3:1, WCAG 1.4.11); the `touch:` sizes; `className` as a string only
  (Base UI's function form is not exposed, so `cn()` and tailwind-merge keep working); every string through react-intl,
  overriding Base UI's English labels wherever it allows; logical properties only.
- **Not allowed** (ESLint fails the build, with no exceptions; `eslint.config.js`):
  - imports of `radix-ui` or `@radix-ui/*`, `@/components/ui/base/*`, and the parts E02 removed
    (`ui/form-controls`, `ui/misc`, `page/problem-details`);
  - a native `<select>`, `<input type="date">` (or `datetime-local`, `month`, `week`) or `type="time"`;
  - a `<form>` without `noValidate`;
  - Radix's `asChild` (pass Base UI's `render`).

  Also not allowed: `input-otp` (it appends a `<style>`), a Combobox with its search field on the page (axe
  `aria-hidden-focus`), vaul, Sonner or anything else that injects `<style>`. A new package needs an exact pin and a
  row in `docs/dependencies.md`.

## The CSP

The CSP is `style-src 'self'` with no nonce (ADR-0021). The app root renders `<CSPProvider disableStyleElements>`
(`main.tsx`), so Base UI renders no `<style>`; the rules it would inject are at the end of `styles/index.css`. Base UI
locks scrolling through the element's style object, which the CSP allows. Every e2e test fails on a CSP violation, and
the gallery's Primitives, Kit, Overlays and Choosing sections open every surface under it
(`e2e/smoke/primitives.spec.ts`).

## The kit (`ui/`)

| Need                                   | Part                                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An action                              | `button` (`Button`)                                                      | One filled button for the page's main action; every other button with words is `outline`, never borderless; Approve, Submit, Return and Reject keep their colours; `destructive` (red fill) only inside its confirm dialog. `ghost` is for icon-only buttons, whose name shows in a tooltip by itself (`ui/icon-tips`). 32 px on pages, `sm` 28 px in table rows and small cards, `lg` 36 px in dialogs and a memo's decisions; buttons side by side take one size. `e2e/kit-guards.test.ts` holds the rule. Sizes below. `render={<Link … />}` draws the button's look on a link, which keeps its own role; add `nativeButton={false}` to make a real button of another element. Never disabled for a mistake (Rules §6) |
| Text                                   | `input` (`Input`), `textarea` (`Textarea`)                               | Native elements at the kit's density, so every prop, ref and event passes through                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A label, a hint, an error              | `field` (`Field`), `label` (`Label`)                                     | `Field` names its control (`<label for>`) and wires `aria-describedby` / `aria-invalid` through its render prop; `size="room"` (or a `large` FormDialog around it) makes it the committee room's size (`field-size.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Yes or no                              | `checkbox` (`Checkbox`), `switch` (`Switch`)                             | Base UI: `checked` / `onCheckedChange(checked)`. Named by the label that wraps them. A disabled one is `aria-disabled` and ignores `<fieldset disabled>`: pass `disabled` to each                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2–4 choices kept in view               | `radio-field` (`RadioField`), `radio-group`                              | `RadioField` is the labelled group (label or `aria-label`, hint, error, `inline`, `look="boxed"`, `size="room"`, `before` / `after` slots). In a form, `field.RadioField`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A fixed list of about ten              | `select` (`SimpleSelect`)                                                | `value`, `onValueChange(value)`, `options`; an `''` option ("All") works like any other                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| The organisation's data or a long list | `combobox` (`ComboboxSelect`)                                            | Search field in the popup (a bottom sheet on phones); `searchLabel`, `emptyText`, `selected`, `search` (a server search), `clearable`, `dir`, `ref` (the trigger). `''` is a value like any other. The directory (people, positions, units) is `features/org/PeoplePicker` on it                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A day                                  | `date-picker` (`DatePicker`)                                             | ISO `YYYY-MM-DD` (`''` for none), shown "28 Nov 2026"; typing accepted; the calendar loads on first open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| A period                               | `date-range-picker` (`DateRangePicker`)                                  | One field for both ends, "1 Dec 2026 – 19 Dec 2026"; typing accepted (one day, either end open, a reversed period swapped); the calendar takes the first day, then the last                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A time of day                          | `time-input` (`TimeInput`)                                               | `HH:mm` on a 24-hour clock (`''` for none); typing accepted ("9.30", "0930", "2:30 pm", Arabic digits); "Not a time…" under it otherwise                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| A one-time code                        | `input-otp` (`InputOTP`)                                                 | Six boxes on Base UI's OTP field; `autocomplete="one-time-code"` on the first, which takes paste and autofill                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Status                                 | `badge` (`Badge`, `StatusPill`)                                          | Tones `neutral`, `warn`, `ok`, `danger`, `overdue`, `info`, `now` (the one solid badge: the item in progress), `muted`; the action pill (icon and word) has the same corners. Pale background, coloured text. A due date is red once overdue and amber when due soon everywhere (`lib/due`, `dueTone`). Status is always text and icon; a label (For noting, Built-in, a classification) is `muted`, with no icon                                                                                                                                                                                                                                                                                                         |
| A count                                | `count` (`Count`)                                                        | One 20 px pill with 12 px figures: tabs, the sidebar, headings. Say the number in the name beside it too, or hide the pill                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A person                               | `initials` (`Initials`)                                                  | Initials in a circle: `sm` 24 px in rows, `md` 32 px beside a name with a second line, `lg` 48 px on the person's page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Text sizes                             | the type scale (`styles/index.css`)                                      | `text-xs` 12, `text-meta` 13, `text-sm` 14, `text-base` 16, `text-lg` 18, `text-title` 22, `text-2xl`/`text-figure` 24/28 for big numbers; never a size by hand (a test checks). Headings: h2 16 px semibold, h3 14 px semibold; the page title is `PageTitle` (`page/PageHeader`). Icons 16 px beside 14 px text, 14 px beside 12–13 px                                                                                                                                                                                                                                                                                                                                                                                  |
| Messages on the page                   | `alert` (`Alert`), `toast` (`useToast()` from `toast-context`)           | `Alert` is `role="alert"` unless told otherwise; a toast is a short confirmation ("Saved.", "Done."), read out through one polite live region; `show(message, tone, actions)` may add buttons for a next step that is also reachable elsewhere ("Open next task"). Errors belong on the fields or in `ErrorState`, never in a toast                                                                                                                                                                                                                                                                                                                                                                                       |
| Surfaces                               | `card`, `separator`, `skeleton`, `scroll-area`, `tooltip`, `breadcrumbs` | Tooltips only repeat a visible or accessible name (Base UI's are not announced). `Breadcrumbs` is the Organisation unit path (the shell has none since E03 T1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Sections                               | `tabs` (`Tabs`, `TabsList look`, `TabsTrigger`, `TabsContent`)           | Looks `underline` (sections), `segmented` (a list's main filter), `pills` (phones). Arrows choose (`activateOnFocus`); pass `activateOnFocus={false}` where each tab is an address                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A table                                | `table`                                                                  | The parts under `DataTable`; `TableRowHead` is a cell that names its row. A hand-written `<table>` goes in `page/TableScroll`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Dialogs                                | `dialog` (`Dialog`, `AlertDialog`, `Sheet`), `drawer`                    | `Dialog` `size` `form` 460 px, `list` 560, `preview` 900, `full`; `side="start" \| "end"` is a side sheet (a tall bottom sheet on phones); `form` makes the body and footer one `noValidate` form. Below 640 px a Dialog or AlertDialog is a bottom Drawer with the action first. `Sheet` `side` takes `start` / `end` by reading direction. Focus goes in, stays in, and returns to the opener; menus and pickers inside portal into it (`modal-layer`)                                                                                                                                                                                                                                                                  |
| Menus                                  | `dropdown-menu`, `responsive-menu` (`ResponsiveMenu`)                    | `DropdownMenuTrigger render={<Button … />}`; an item's `onSelect` (with `preventDefault()` to keep it open). A row's ⋯ menu is `ResponsiveMenu`: a menu on desktop, a bottom sheet of buttons on phones, titled by its `label`; `text="Triage"` puts words and ▾ on the trigger in place of ⋯                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Forms                                  | `form` (`useAppForm`, field parts), `form-dialog` (`FormDialog`)         | See "How to write a form"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The frame                              | `sidebar`, `sidebar-tooltip`                                             | The shell's (E03 T1); see Frame below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Other                                  | `popover`, `calendar`                                                    | The parts the pickers are built from                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**`AlertDialog` without Cancel:** `cancelLabel` is optional. Without it the dialog is a notice with one way forward:
the action alone, with the focus, on desktop and in the phone sheet; the page decides in `onOpenChange` whether Escape
closes it ("You were signed out" does not; see Frame).

## Page parts (`page/`)

- **Frame:** routes render inside `AppShell`; see Frame below.
- **Document editors** (`EditorFrame`, 2026-12-12): a page that edits a document in the browser takes the whole window
  (its route sets `staticData.fullWindow`, so `AppShell` leaves out the sidebar and the top bar). `EditorBar` is its one
  bar (Back, the title and its line, then the page's controls), `EditorStatus` the save status, `EditorNote` the note on
  saving until "Got it" (`useEditorNote`, one flag in Web Storage) and `EditorNoteButton` the same words behind ⓘ. The
  editor fills the rest. The memo's document and the minutes editor use it.
- **Page header:** `PageHeader` (one h1, description, actions). A page about one thing uses `RecordHeader` (`back`,
  `title`, `status`: one badge, `facts`: a line joined by "·", `actions`: the main one last and filled).
- **Page width** (feature updates, item 7): a record's page takes the whole width. `PageColumns` puts a side column of
  320 to 380 px beside the main one from 1024 px (`aside`, `asideLabel`); inside the main column running text keeps
  `TEXT_WIDTH` and a form's single fields `FIELD_WIDTH` (`page/widths`).
- **Dates and numbers:** `intl.formatDate` and friends, never a locale of one's own: English is day first everywhere
  ("23 Dec 2026, 2:05 PM"; `ENGLISH_FORMATS` in `lib/day`, which `Intl` calls outside react-intl take through
  `dayLocale(intl.locale)`).
- **Lists:** `DataTable` with `DataTableColumn<T>` columns, server-side sorting, optional selection (`rowLabel`) and the
  `state` prop for loading and errors. A cursor list adds **Show more** through `useShowMore(options, page)`, 50 rows a
  batch (25 on phones); a list without it is one batch. Below 640 px the rows are cards: each column says its `phone`
  role (`title`, `meta`, `badge`, `actions`, `hidden`), or `{ line: n }` for a line of its own under the meta line, the
  columns of one line joined by "·" ("ALCO · Management", then "Chair: Amina Rahman · 9 members"). `rowHeader: true`
  makes a column's cells row headers; `grow: true` makes one column take the room the others leave, its truncated
  content never widening the table (the Memo column of a table with many columns). `phoneLabel: true` puts the column's
  header before its value on the card ("Approver: Demo Director"), for a value that says nothing alone. The whole row opens the item through
  its own link. A hand-written `<table>` goes in `TableScroll`, so a wide table scrolls inside it at 320 px (WCAG 1.4.10).
- **The list kit** (redesign E04 T4; the gallery's "Lists" section), for lists with filters and bulk actions:
  - The toolbar is `page/ListFilters`: the words (`SearchField`, debounced), a `FilterButton` per filter,
    `custom` filters with a picker of their own, `toggles` (on/off filters), `ClearFilters` while one is on, and the
    sort at the end. On phones the filters are one "Filters (n)" sheet. Owner feedback 2026-12-19: every list's
    filters go through it (no labelled fields, chip rows or "More filters" popovers above a table).
  - `FilterButton` (`label`, `value`: the chosen words, `onClear`, the picker as children, or `(close) => …` for a
    picker that closes once chosen): a dashed ⊕ button; once chosen it is solid and shows up to two values as chips,
    then one "3 selected" chip. It opens a Popover with the picker and Clear at its foot. A list of choices is always
    `FilterOptions` (with `flush`); dates a `DateRangePicker`; a person a `PeoplePicker`. `FilterToggle` is an on/off
    filter in the same look. `atMost` on a filter shows that many choices and asks for words to find the rest (the
    audit's recorded actions).
  - `ui/search-field` (`SearchField`): every list's search box, 320 px, the magnifier inside, "Search name or code…".
  - `RowActions`: a row's actions at its end. Two or more: one ⋯ menu (`RowMenu`, destructive last and red); one
    that is the row's purpose: an outline sm button.
  - `ListFooter`: DataTable's foot (the count, `useShownNote`'s "25 of 140 shown", and an outline Show more) for a
    list that is not a DataTable.
  - `SortButton` (`value`, `options` of `{ value, label }`, `onValueChange`): "Sort: Due first", a menu of radio items;
    on phones it shows only the order.
  - `BulkBar` (`count`, `onClear`, `status`) with `BulkBarAction` buttons: the dark bar, floating at the bottom of the
    content from 640 px and a full-width bar at the bottom of the screen on phones, a toolbar named "Bulk actions";
    `status` is the last action's outcome, said politely. Never a decision.
  - `DataTable`'s `selectMode` (phones: checkboxes only after "Select", "Done" clears), `selectRowLabel` and
    `selectAllLabel` (the checkboxes' names), `footer={{ total }}` ("{n} of {total} selected" while rows are selected,
    else the note) and `rowState` (`selected` or `muted` backgrounds).
  - Their words are the `listKit` catalogue part (`i18n/catalogue-parts.json`), loaded on every page with a list: a
    new top-level page that uses one of them adds its route there.
  - The Inbox's tables wrap all of it in `features/inbox/InboxList` (with `SubjectCell` for the memo column).
- **Forms:** `FormPage` (with `FormGrid`, `FormActions`, `UnsavedBanner`, `UnsavedChangesGuard`) for a page's form.
  Every form asks before what was typed is lost: a page with a form of its own puts `UnsavedChangesGuard` beside it.
- **Trees:** `TreePanel` (WAI-ARIA tree keyboard pattern).
  **Files:** `FileUpload` (one file), `FilesUpload` (several at once; `look="line"` is one drop line with the choose link in it, for a narrow panel).
- **Page states** (`page/States`, redesign E03 T5; the gallery's "Page states"): `LoadingState` (`rows`, `rowHeight`:
  the list's real row height) and `PageSkeleton`, both saying "Still loading…" after 10 s; `EmptyState` (one action,
  or `onClearFilters`), a solid bordered box that brings its own border, so never inside another card, and in a
  `DataTable`'s `empty` it takes the whole table's place, headings included; `EmptyLine`, one grey line for a small
  section inside the section's own card; a dashed border is only for dropping files; `ErrorState` and, for one part of a page, `SectionError`, each with the reference
  (`correlationId`) and "Try again"; `MissingState` for one object (the same words whether it does not exist or may not
  be seen), `NotFoundState`, `NoAccessState`. For a failed read, `pageStateFor(query.error, { onRetry, missing })`
  picks the state from the status and carries the reference. An unknown address and an Administration page the viewer
  may not see get their state from the root and the shell (`app/page-access.ts`); pages need not check.

## Frame (redesign E03)

Every page of the organisation app renders inside `components/shell/AppShell`, which `routes/_shell.tsx` fills; the
operator console has its own frame (`features/platform/PlatformFrame`, below). Logical properties throughout, so it
mirrors in Arabic. The decisions are in `docs/plan/web-redesign/epic-03-shell-and-states/` (design and log).

- **Sidebar** (`ui/sidebar`, shadcn's, adapted; `shell/AppSidebar`): 240 px, or 56 px with icons only after "Toggle
  navigation" (`aria-expanded`; the choice kept in `memo.sidebar` through `lib/preferences.ts`), the names kept for
  screen readers and as tooltips. Below 860 px (the `shell:` / `max-shell:` breakpoint, `SHELL_DRAWER_QUERY`) it is a
  drawer from the start side behind "Open navigation"; there is then no `navigation` landmark until it opens. The
  header is the organisation's logo or initial and name (`app/branding.ts`). The entries come from
  `navigationGroups(viewer)` in `app/navigation.ts`: four groups (Your work, Look up, Reports,
  Administration), a group with nothing in it left out; Administration shows one entry per section, named after the
  section (`menuLabel`) and opening the first page of it the viewer may see; exactly one entry is current (`currentEntry`, the longest match), with `aria-current="page"`. A new
  screen gets its entry there (`enabled: true` when its epic ships; `audience` for who may open it, `menuAudience`
  when the menu shows fewer people). `AppShell`'s `badges` (by entry id) puts a count inside an entry's link, so it is
  part of the link's name: give it words for screen readers, not a bare number.
- **Top bar** (48 px, sticky, no breadcrumbs), its slots set by `routes/_shell.tsx`:
  - `search`: `features/search/SearchButton` ("Search memos… ⌘K", Ctrl K off Apple; 280 px, the bar's width from 640
    to 859 px, a search icon linking to the Search page on phones). ⌘K, Ctrl K and "/" open `SearchPalette` (a lazy
    chunk: the kit's `Dialog` with Base UI Autocomplete), except while typing in a field or under a modal.
  - `menus`: language and theme, for anonymous visitors only (the gallery; the status page left the app on 2026-12-12).
  - `notifications`: `features/notifications/NotificationBell`, a dot while anything is unread and the count in its
    name ("Notifications, 4 unread"; polled every 60 s). On desktop it opens `BellPanel` (lazy): the five latest, Mark
    all as read, See all notifications, Notification settings. On phones it is a link to the Notifications page.
  - `account`: `features/auth/AccountMenu`, the initials (with the name and email from 1024 px), and a menu of My
    security, My committees, My meetings, Notification settings, Language (a submenu), Theme and Sign out; "Sign in"
    for anonymous visitors.
- **`main`:** 20 px top, 32 bottom, 24 px sides (16 on phones); first the `notices` slot, then the route's back link,
  then the page.
- **The page's name and way back:** `staticData: { crumb: messages.x }` titles the tab ("{page} · Memo & Meetings",
  with the organisation's terms). A page deeper than its menu entry declares `staticData: { back: { to, label } }` and
  the shell shows "Back to {label}" above it; a page that needs its own (a label from data, a choice by role) draws
  `page/BackLink`. Each page has exactly one.
- **Page states from the frame:** an unknown address gets `NotFoundState` inside the frame (the root route's
  `notFoundComponent`; on the console, its own). An Administration page whose entry the viewer may not see gets
  `NoAccessState` from `shell/PageAccessGate` (`app/page-access.ts`), and the page, with its requests, is not
  rendered. Pages under Work keep their own refusals (`pageStateFor`). The server checks every call regardless.
- **Signed out** (`shell/SignedOutDialog`, `shell/signed-out.ts`): when the API answers 401
  `urn:memo:problem:session-ended` (the browser still sent a session cookie, no session stood behind it), `main.tsx`
  raises one flag however many requests fail, and the frame shows "You were signed out" once: an `AlertDialog` without
  Cancel over an opaque cover, which Escape does not close. "Sign in again" clears the query cache and goes to
  `/login?next={path and search}` (`next` only when it starts with one "/") or `/platform/login`. Any other 401 goes
  straight to sign-in. Mounted in `routes/_shell.tsx` and `PlatformFrame`.
- **Offline** (`shell/OfflineBar`, `api/connection.ts`): "You are offline." in the `notices` slot (and in
  `PlatformFrame`), a `role="status"` that appears with its text, while the browser is offline or a request got no
  answer (`api/http.ts` reports it). While it shows and the tab is visible it asks `GET /api/v1/health` every 15 s;
  that answer or the browser's `online` hides it, and only the reads that failed run again. Nothing on the page is
  disabled.
- **The operator console** (`features/platform/PlatformFrame`): a dark bar in both themes (its tokens below),
  "Memo & Meetings · Platform administration", Organisations and Platform audit, the operator's name and email,
  language, theme and Sign out; from 640 to 1023 px the links in a row under it, on phones a ⋯ sheet. Pages are full
  width.
- **Tests:** `components/shell/*.test.tsx` and `app/navigation.test.ts` for the parts; `e2e/smoke/shell/` for
  the frame in a browser (390, 800, 1280 and 1440 px in light, dark and Arabic, the keyboard order and 400 % zoom).
  Unit tests choose the window with `media.narrow` and `media.phone` (`test/setup.ts`).

## Memo pages (redesign E05)

`/memos/$memoId`, `/memos/new` and the document page live in `features/memo/`. The decisions are in
`docs/plan/web-redesign/epic-05-memo-pages/` (design and log); the boards are `Memo`, `Sent`, `Returned`, the ended
states, `Draft`, `NewMemo`, `Imported`, `Document`, `MemoParts` and `MemoDialogs`.

- **One page model.** `MemoPage` loads the memo (`page/use-memo-view`) and chooses the read page
  (`page/MemoReadPage`), the draft page (`draft/DraftPage`) or the imported page (`imported/ImportedPage`) from
  `pageModel(view, me)` (`page/memo-page-state.ts`, design §3 as a pure function: reader, outcome tone, lead cards, the
  right column's first card, the tabs, the phone layout). Add a state there, with its row in
  `memo-page-state.test.ts`, before drawing it. A memo that does not exist and one the person may not see both give
  `MissingState` ("This memo does not exist, or you cannot see it.").
- **The address** carries only `tab` (`overview`, `notes`, `attachments`, `links`, `history`) and `from` (fixed words or
  `committee:{id}`; `page/memo-search.ts` drops anything else). `from` picks the header's one way back
  (`MemoBackLink`); the route declares no `staticData.back`. Never put subjects, search words or queue filters in it.
- **Header** (`page/MemoHeader`): the back link, the reference line, the subject, the status badge (`data-tone`, one
  per page: the journeys find the status by it), Watch (`aria-pressed`), Edit details, and More options for Claim,
  Release and Raise classification, hidden when empty. `compact` is the reading pane's.
- **Layout:** the tabs (`page/MemoTabs`, in the address, `activateOnFocus={false}`, the counts from `MemoView.counts`)
  and the right column (`page/MemoAside`, from 1024 px beside the tabs at 320–380 px, narrower under them). Its order
  is fixed: the state's card, Approvers (`aside/RouteProgress`), Committees, People with access, Co-authors, Declared
  interests; nothing else goes in it. Below 640 px a memo in review keeps its tabs as pills and puts the decisions in
  a bottom bar with the safe-area inset (`PhoneDecisionBar`); a returned or ended memo shows rows with summaries
  (`page/tab-summaries.ts`) that open each part with "Back to the memo".
- **Decisions** come only from `allowedActions` (`decide/decision-kinds.ts`, `allowedKinds`), through `DecisionBar`
  (the cards and the phone bar) and `decide/DecisionDialog` on `FormDialog form`. The dialog makes the
  `Idempotency-Key` when it opens and reuses it on every retry and through step-up; refusals go under their field or
  in its "Not done" alert, never to a page toast; a 409 or 412 reloads the memo and keeps the text. On success it
  updates the cache and the memo's reads itself, so it works the same outside the page. Hidden, not disabled, when
  not allowed: the server checks every call.
- **Next task** (`next/`): on E04's `features/inbox/queue.ts`; the queue travels in history state. "Open my next task
  after this" is `memo.nextTask` (`lib/preferences.ts`); J and K follow `useTaskKeys`' guards (no modifier, not in a
  field, menu or under a modal).
- **Since you last looked** (`since/`): `useVisit` makes one visit per mount (`POST /memos/{id}/visits`, the
  `visitId` made once), kept for the visit, then invalidates My tasks and Watching so their unread dots clear. A
  failed visit shows nothing. `SinceCard` makes its own visit (the pane); the page gives its one visit to the card and
  the note sheet's `newSince`.
- **The draft** (`draft/`): stacked sections, no tabs; the readiness checklist (`draft/readiness.ts`, a pure function
  of what the page reads) and Submit, never disabled: while anything is left it moves the focus to the list. The
  route editor keeps its changes until "Save approvers" (`If-Match`).
- **Parts other features use** come from `features/memo/index.ts` only: `useMemoView`, `MemoHeader`, `DecisionBar`
  (`onDecided`, `hideNextTask`) and `SinceCard`. Their words are in the `memoPage` catalogue part; a page outside
  `/memos` that mounts them needs the part on its route (`i18n/catalogue-parts.json`).
- **Messages:** new memo-page words go in the folder's `*-messages.ts` with `memoPage.*` ids (the `memoPage` part);
  `memo-messages.ts` keeps the words other features share (statuses, action labels, dialog titles).
- **Tests:** `page/page.test.tsx`, `page/memo-page-state.test.ts` and one test file per folder (`aside`, `decide`,
  `draft`, `next`, `since`, `overview`, `notes`); in the browser `e2e/smoke/memo-page.spec.ts` (every state, 390, 800,
  1280 and 1440 px in light, dark and Arabic, the keyboard order and 400 % zoom), `next-task.spec.ts` and
  `since.spec.ts`. Journeys act through `e2e/decide.ts` `openMemoAction` (the state's card or its "More decisions"
  menu), `e2e/cycle.ts` `memoAction`, and `e2e/draft.ts` for the draft's upload and approvers.

## Home and Memos (redesign E04; the Inbox until the feature updates)

`/` (Home) lives in `features/home/`, `/inbox` in `features/inbox/`. The decisions are in
`docs/plan/web-redesign/epic-04-home-and-inbox/` (design and log); the boards are `Home`, `HomePhone`, `Main`, `Phone`,
`InboxWatching`, `InboxTeam`, `InboxActions` (with their phone boards) and `InboxReading`.

- **The address** (`inbox-params.ts`): every parameter is defined there once, and each belongs to one tab (`tab`, My
  tasks' `sort`, `type` and `due`, Sent's `status`, Team's `unit`, `status` and `person`, the pane's `task`). Build addresses with `inboxSearch`. My tasks' words are only in the fragment (`#q=`) and the body of
  `POST /inbox/tasks/query`, never in a query string, a log or Web Storage.
- **The tabs** (`tabs.tsx`): one entry per tab, a lazy chunk of the route, with its audience (everyone, people with
  a team view). `InboxPage` is the frame: segmented tabs (pills on phones), each an address, the
  arrow keys moving and Enter opening (`activateOnFocus={false}`, so the arrows do not load every list).
- **The lists** use `InboxList` (the list kit above) with `SubjectCell` for the memo: the subject is the row's link, in
  its own direction (`dir="auto"`, so a cut English subject keeps its start in Arabic), with the unread dot and
  "Unread: " in its name; a restricted row is selectable but not a link. My tasks' and Team's Memo column is `grow`.
  Due words come from the server's `dueSoonBefore`; never re-sort the server's order on the client.
- **Actions** (`features/actions/ActionsPage`, `/actions`) is a page and menu entry of its own (feature updates, items 5
  and 31), its address parameters in `actions-params.ts`. `/inbox?tab=actions…` still opens it: `routes/…/inbox.tsx`
  sends the address on with its choices and words. The page's address stays `/inbox`; only its name is Memos.
- **The queue** (`queue.ts`): My tasks' view travels to the memo page in history state (`queueState`), so next task and
  the reading pane follow the list the person had; `actionable` skips restricted and blocked tasks.
- **The figures** (`summary.ts`): one `GET /inbox/summary` query serves the sidebar's badge, Home's memos in progress and
  end of the week, and My tasks' count; it is read every minute while the page is visible and after any successful
  change (`refreshSummaryOnChanges`, installed in `main.tsx`). A POST that only reads goes in its `UNCHANGED` list.
- **The reading pane** (`ReadingPane`, `PaneList`): only from 1400 px (`WIDE_QUERY`), off by default and remembered as
  `memo.readingPane`; it loads a memo once the selection rests for 300 ms and mounts E05's parts (`MemoHeader`,
  `SinceCard`, `DecisionBar`); J, K and the arrows follow `use-pane-keys.ts`' guards.
- **Home** (`HomePage`; feature updates round 2, item 37): a box for a meeting under way or about to start
  (`MeetingBox`, a lazy chunk), four figures, **Waiting for you**, Coming up and Your memos in progress, then Go to; on
  phones the figures come after the list. `useWaiting` (`waiting.ts`) reads every kind of thing that waits and makes one
  list of it (`waiting-items.ts`, `committee-work.ts`), and the figure counts that list: a new kind of work is a new
  read and a new `…Item` there, never a card of its own. A read that failed says so and leaves the figure a dash, never a
  wrong 0. A section with nothing in it is left out.
- **Overview pages** (`components/page/`: `PageSection`, `FigureRow`, `TodoList`) are the parts Home shares with the
  Administration overview.
- **Messages:** each tab its own `*-messages.ts` (the `inbox` catalogue part); Home's are the `home` part; the badge's
  words are core (`nav.*`), as it shows on every page.
- **Tests:** `inbox.test.tsx` (one `describe` per tab), `InboxList.test.tsx`, `queue.test.ts`, `reading-pane.test.tsx`,
  `home.test.tsx`; in the browser `e2e/smoke/inbox.spec.ts` and `home.spec.ts` (every tab and Home at 390, 800, 1280
  and 1440 px in light, dark and Arabic, the keyboard order and 400 % zoom, with `e2e/focus.ts`), `inbox-team.spec.ts`
  and `next-task.spec.ts`; the nightly's `e2e/visual/inbox.spec.ts`, `home.spec.ts` and `memo.spec.ts`' reading pane.

## Admin kit (`admin/`, redesign E07)

The parts every Administration page is built from (Rules §9). The decisions are in
`docs/plan/web-redesign/epic-07-administration/` (design §3); the gallery shows them at `/patterns` → "Admin kit".
Strings are in the `adminKit` catalogue part, except the section names (`nav.section.*` in
`app/navigation.ts`), which are the menu's too.

- **Section links** (`SectionLinks`, `sectionLinksFor`): the row of underlined links under the top bar on a section's
  own pages (People and access: Users, Roles, Classification), from `adminSections` in `app/navigation.ts` and each
  page's `audience`. Mounted once in `routes/_shell.tsx`; pages do nothing. Hidden on detail pages (they keep their
  back link) and when the viewer may open only one page of the section. `SectionLinksNav` draws a given row.
- **Admin list** (`AdminList`): `DataTable` plus `tabs` (segmented, pills on phones, a count chip each), the list kit's
  `ListFilters` as its one search and filter bar (feature updates, item 17; filter client-side with `matchesFilter`, or
  pass the words to the server on long lists), the count of what is found under it, `empty` (`EmptyState` with its action) and `noMatch` ("No … matches." with Clear filters;
  `alsoClear` for a page that clears its tab too). `RowMenu` is the row's ⋯ menu: actions in order, the destructive one last after
  a separator.
- **Versioned editor** (`VersionedEditor`): the shell around a memo type, workflow, delegation of authority or
  committee type editor. The page keeps its query, form and mutations and passes `versions`, `version`, `onSelect`,
  `canManage`, `canApprove`, `me`, `dirty` and the actions (`onSave`, `onSubmit`, `onApprove(remark?)`,
  `onSendBack(remark)`, `onNewDraft`, `onChanged`, `onReset`); the shell draws the version picker, the state's line,
  the sticky bar by state (Save and Submit; Send back and Approve and publish with their remark dialogs, approve
  through step-up; New draft or Open version N), refusals (shared reasons plus the page's `reasons`; field errors
  listed and given to fields through `useVersionProblems()`), conflicts (`conflict="reload"`, or `"keep"` with
  `conflictActions`) and the unsaved-changes guard. Extra buttons go in `draftActions` and `publishedActions`;
  `locked` makes a version read-only with its own reason. `VersionStateBadge`, `VersionPicker`, `versionEditable` and
  `openVersionOf` are there for pages that need them alone.
  Its header is the meeting page's `RecordHeader` (feature updates, item 19): the back link, the name with the state's
  badge, who submitted or approved it, the version picker at the end; underlined tabs under it. The bottom bar shows only
  while there is something to do: a draft's Save and Submit, or a review's Send back and Approve.
- **Words, not codes** (feature updates, item 20). A condition is said by `describeCondition`
  (`workflows/builder/condition-words.ts`: "Classification is at least Confidential") and edited in `ConditionEditor`,
  levels and memo types by name. A deadline is `DurationInput` (an amount and a unit), never `P2D`. A recorded action is
  `actionText` (`admin/audit-actions.ts`; a test asks for a sentence for each code in `contracts/audit-actions.json`) and
  its values `valueWords`. A key is made by the server from the name: no form asks for one. The code itself stays in one
  place, for whoever needs it: the audit entry's panel ("As recorded"), a queue's edit dialog, the JSON tab.
- **An entry's details** open in a side panel (`Dialog` with `side="end"`; feature updates, item 21), never in a row that
  grows. A panel that holds only text gives its content `tabIndex={0}`, so it scrolls by keyboard on a phone.
- **A long form is a page**, not a dialog: a role (`/admin/roles/new`, `/admin/roles/$roleId`; feature updates, item 23),
  its permissions in groups, two columns on a wide screen.
- **Read-only mode** (`ReadOnlyProvider`, `ReadOnlyFieldset`, `useEditable`, `EditOnly`, `ReadOnlyNote`): inside
  `VersionedEditor` it is set from the version's state. `ReadOnlyFieldset` disables and greys native controls; Base UI
  controls (Checkbox, Switch, RadioGroup, Select, Combobox) ignore a fieldset, so give them
  `disabled={!useEditable()}`. Add, remove and move buttons go in `EditOnly` (hidden, not disabled). The note says why
  nothing can change and what to do instead.
- **Changes** (`ChangesTable`): What, Change (Added, Removed, Changed), Before (version N) and After; cards on phones.
  The page works out the changes; with no version to compare against it says the first version is all new.
- **Save bar** (`SaveBarForm`, E07 T10): a settings page's `<form>` that saves as a whole. Give it the `useAppForm`
  form, `label` (the bar's name), `onSave(values)` (throw the API's problem), `onSaved` and `onReload` (refetch), and
  `stepUp` for sensitive settings. The bar sticks to the bottom while the form has changes: "Unsaved changes." with
  the page's `note` or its `warning` (what saving does to people), Discard changes and Save. Field errors go under
  their fields, other refusals in "Not done" in the bar, a 412 says the settings changed and offers Reload, a cancelled
  step-up says nothing. A page with two bars passes `guard={false}` and `onDirtyChange`, and keeps one
  `UnsavedChangesGuard` itself (Language and terms).
- **Phones:** section links are at least 44 × 44 px (`touch:min-h-11 touch:min-w-11`). A row's name in an admin list
  is an inline link (exempt from the target size as text in a line); if it must be a button, give it `min-h-6` and
  `touch:min-h-11`, as the gallery's does.
- **Sticky bars and the focus:** the version bar (`data-slot="version-action-bar"`) and the Save bar
  (`data-slot="save-bar"`) give the page 6 rem of scroll padding at the bottom (`styles/index.css`), so a focused field
  is never under them (WCAG 2.4.11). The version bar also lifts the toasts above it (`--toast-lift`).
- **Editor extras** (E07 T5, T8): `TabCount` (the count chip of a tab, also the admin list's), `heading` in place of
  the picker (the delegation of authority's versions table), `stateSuffix` after the state badge ("in force").
- **The pages** (E07 T3–T11): every Administration page but committee types (E09) is on the kit. A page keeps its
  messages in a file of its own (`users-messages.ts`, `settings-messages.ts`, `audit-messages.ts`, …) in the `admin`,
  `memoAdmin`, `workflowAdmin` or `imports` catalogue part; `admin-messages.ts` holds what is left of the old pages.
- **Tests:** `admin/admin-kit.test.tsx` and `admin/save-bar.test.tsx`; `e2e/smoke/shell/administration-sections.spec.ts` (section
  links) and `patterns.spec.ts` (the kit); `e2e/smoke/admin-pages/`, a spec file per task: each page at 1280 and 390 px with its dialogs and
  axe, then (E07 T12) every page at 390 px light, 800 px dark Arabic and 1440 px light, the keyboard order at 1280 px
  and 400 % zoom (320 × 256 px) in English and Arabic, through `e2e/focus.ts`. The full matrix, every page at 390,
  800, 1280 and 1440 px in light, dark, Arabic and dark Arabic, runs only with `E2E_FULL_MATRIX=1` (about three
  minutes a combination; for E11 or a nightly job).
- **Known (the shell):** axe's `target-size` counts a field that sits partly under the sticky top bar as a small
  target, since it measures the part left uncovered. The page is fine. Run axe with the field clear of the bar (the
  business calendar's journey does), or put such fields in a dialog.

## Committee pages (redesign E09)

The committees, meetings, minutes, registers, analytics and committee types (Rules §11). The decisions are in
`docs/plan/web-redesign/epic-09-committee-pages/` (design §3); the gallery shows the shared look at `/patterns` →
"Committee room".

- **The room's reading size:** `text-room` (17 px on 26 px lines from 640 px, 16 on 24 on phones) on the meeting
  page's column, the attendance and decisions panels and the minutes. Buttons there stay `size="room"` (44 px), fields
  `size="room"` or a `large` FormDialog. `cn()` knows `text-room` as a font size (`lib/utils.ts`).
- **Dialog or sheet:** a form is **long** when it has a file upload, a rich remark or more than four fields; a long form
  is a side sheet (`FormDialog side`), a short one a centred dialog. Below 640 px both are bottom sheets, so the rule
  is about desktop only.

  | Side sheet (`side`)                                                                                                                                                                                                                                                                                                                                         | Centred dialog                                                                                                                                                                                                                                                                                                                                                                                  |
  | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | New committee, Edit, Clone; Add member, Edit membership; Cover sheet; Schedule a meeting; Edit settings, Change the date and time, Reschedule; the agenda item; My declaration, Record a declaration; Correct the decision; New action, Edit action, Post an update, Mark as done, Record an update (on behalf); Ask others, Propose a correction (minutes) | Renew term, Change role, End membership, Withdraw, Dissolve; Accept, Defer, Return, Decline, Refer; Set the starting resolution number; Cancel, Start, Mark as held; the chair's ruling; Withdraw a declaration; Mark everyone who said yes as present; Verify, Change the owner, Ask for a new date, Cancel an action; the minutes' short confirmations; History of a decision (`size="list"`) |

  A form not in the table follows the rule. Refusals stay in the dialog's "Not done" alert or on the page, never in a
  toast.

- **A choice on a row:** `ResponsiveMenu` with `text` set to the value now ("30 min ▾"), `current` on the item chosen
  (a tick), and `warn` while the value is missing (amber, "Set the time"); `label` names the value and the row. The agenda
  builder's purpose and time are the example.
- **Menus from words:** `ResponsiveMenu text="Triage" label="Triage {reference}"` ("Triage ▾" on a paper's row): a
  menu named by the trigger on desktop, a bottom sheet titled by `label` on phones. `label` starts with `text`.
- **Cards that read as lines:** `phone: { line: n }` on `DataTable` columns (see Lists above), so a phone card says
  "ALCO · Management" and "Chair: … · 9 members" without new desktop columns.
- **Who sees what is the server's:** officers' tools are absent for others, not dimmed.
- **The document viewer** (`doc-viewer/DocViewer`, T3): papers, the minutes' copies and record, and the committee
  type's template preview open in one full-window viewer. Give it `use` (`paper`, `copy`, `record`, `template`:
  its words for Back, opening, being made, not available and failing), `title`, `open` (where the bytes are: an
  `Opening`, `{ state: 'ready', url }` or `making` with the `Retry-After` seconds, asked again by itself at most
  every 30 s, `notReady` with Try again, `notAvailable`, `failed` with an optional `reason`) and `onClose`;
  `onOpened` runs once the PDF has loaded. The bar is `Dialog`'s `bar`: Back, the title, "n / m", and zoom −, Fit
  width and + on desktop. Pages scroll as one column and draw near the view only (at most eight canvases, at the
  device's pixel ratio), with PDF.js's text layer (`doc-viewer.css`); PDF.js reads them through HTTP ranges. Keys:
  PageUp, PageDown, Home, End, +, −, 0 (fit), Escape (Back). No download and no print. `PaperViewer` and
  `CopyViewer` are its wrappers; `features/memo/PdfViewer` stays for the memo pages.
- **Tests:** `e2e/smoke/committee-pages/`, a spec file per task, one block per page at 1280 and 390 px (each visit with axe and the
  CSP fixture), on the helpers in `e2e/committee-pages.ts` (`as`: the MCC's people by role; `WIDTHS`, `at(width)`,
  `isPhone`). The close (T13) adds every committee page at 390, 800 and
  1440 px (the full matrix of four widths in light, dark, Arabic and dark Arabic with `E2E_FULL_MATRIX=1`), and the
  keyboard and 400 % pass over the pages and the viewer (`e2e/focus.ts`). The nightly's `e2e/visual/committees.spec.ts`
  replays the demo's answers per role (`committees.json`): re-capture them when a page reads a new endpoint.
- **One way out of a dialog:** a read-only dialog (a decision's History) has the kit's own Close (✕) and Escape, not
  a second Close in its footer. The viewer has its named Back and no ✕.
- **Known:** the committee type editor's page scrolls inside its column, so a full-page screenshot shows the window's
  height with the version bar at its foot; the visual baseline is the window, not the whole form.

## Finding things and account (redesign E06)

Search, Notifications, the Approvals dashboard, sign-in, My security, Platform status (now the operator console's),
Organisation and Position. The
decisions are in `docs/plan/web-redesign/epic-06-finding-account-org/` (design §3); the gallery shows the shared parts
at `/patterns` → "Copy and download".

- **`CopyButton`** (`ui/copy-button`): writes `value` (a string, or a function read when pressed) to the clipboard and
  says `copied` in a polite live region beside it; the icon turns to a tick for two seconds, the name (`label`) and
  the focus stay. `failed` is said when the browser refuses. `iconOnly` keeps `label` as the name; `toast` says it in
  a toast instead, on a page that already confirms with toasts. It has no words of its own (the page passes them from
  its part) and reads nothing of the organisation, so the operator console uses it too.
- **`downloadText(name, text)`** (`lib/download-text`): "Download as text" (recovery codes). A Blob, a click on an
  `<a download>`, the object URL revoked at once; nothing is stored.
- **Day groups** (`lib/day-groups`): `groupByDay(items, when, { timeZone, now })` gives Today, Yesterday, Earlier this
  week (the five days before yesterday) and Older, in calendar days of the person's time zone (the browser's unless
  given), empty groups left out. The words are the page's; times use `shortWhen` / `relativeWhen`
  (`features/inbox/when.ts`).
- **Catalogue parts:** sign-in's words are the `signIn` part (`login`, `reset`, `enrol`, `invitation`, `password`,
  `recoveryCodes`, `signIn`), Organisation's `org`, Notification settings'
  `notificationSettings`, the notification page's `notificationsPage` (in `notificationKinds`). The sign-in frame
  (`routes/_auth.tsx`) gates its page on core and its route's parts like the shell; a part that fails to load is asked
  for once more, then its pages show English rather than wait. E06 adds nothing to core.
- **Search** (`features/search/`): the words stay in the fragment (`#q=`) and the POST body. Filters apply on change
  after a 300 ms pause on desktop (`use-filter-draft.ts`: one request for ticks in a row, each applied change a
  history step); on phones the sheet applies them with Show results. Facets list every value with its count (E06-c).
  50 rows a batch on desktop, 25 on phones. Saved searches name their types and units from `labels` (E06-d).
- **Notifications** (`features/notifications/`): `show=unread` and one `category` in the address
  (`notifications-search.ts`, fixed words only); `NotificationRow` with the unread dot, the category's tile and Mark
  as read; the second line from the server's `context` (`context-line.ts`, ADR-0074), never from `params`. Settings:
  switches per category and channel, Security locked; Memos you follow's email is the watch radios. Keep
  `notificationText` and the label helpers: the bell, Home and the Email page read them.
- **Dashboard** (`features/dashboard/`): `useScopeOptions` (units by name, Me last; the first unit is the default and
  the one Home's fourth figure is about). `Figure` in chart-first mode has Show as table in the chart's place; its props are unchanged for
  committee analytics. Charts use `.memo-chart` (`styles/index.css`): series by class, grid lines in `--hover`, axes in
  `--input`, never an inline style.
- **Sign-in** (`features/auth/`): `AuthFrame` (the frame's look with no request; the operator console uses it),
  `AuthBrand`, `AuthHeading`, `FormAlert`; `EnrolSteps`, `TotpKey` and `RecoveryCodesStep` / `RecoveryCodeActions`
  (shared with My security's dialog); `safeNext` (a path on this site only); `password-messages.ts` with
  `usePasswordRules` (`GET /auth/password-rules`): no hint, refusal or lead names a fixed minimum. Fields say what is
  missing and buttons are never disabled; every refused sign-in gets the one alert.
- **My security** (`features/me/`): Change password and Set up a new authenticator are dialogs behind step-up (the
  server asks for it before a new enrolment, E06-i); devices with `lastActiveWhen` (`last-active.ts`) and
  `deviceLabel` (`device-label.ts`, also the sign-in notice's second line).
- **Platform status** (`features/platform/PlatformStatusPage.tsx`, `/platform/status`): on the operator console only
  since the ADR-0016 amendment (2026-12-12), the console's third section; `/status` is an unknown address in the app.
  One row per service as `GET /platform/health` sends them, in words, with what stops for users when it is down; the
  latest answer wins (a 503's body is read as the answer). Its words keep their `health` ids, in the `platform` part.
  The public `GET /health` says only the overall state (the offline bar's check).
- **Organisation and Position** (`features/org/`): the first top unit when the address names none; refusals under
  their fields through `orgRefusal`, the rest in "Not done"; a 412 reloads the page's queries before it says so; the
  history in words (`HistoryList`, the paged endpoint, E06-e/f), shown only with `audit.read` or `org.manage` there.
- **Tests:** `e2e/smoke/finding-account/`, a spec file per task, one block per page at 1280 and 390 px (each visit with axe and the
  CSP fixture), on the helpers in `e2e/finding-account.ts` (`as`: a head of a unit, an approver, the organisation
  administrator, a branch administrator; `WIDTHS`, `at(width)`, `isPhone`); the close (T10) added every E06 page at 390, 800, 1280 and 1440 px in light, dark and Arabic (three combinations in
  the PR stage, the rest with `E2E_FULL_MATRIX=1`), the keyboard order and 400 % zoom with `e2e/focus.ts`, signed in
  and signed out. The journeys `search`, `notifications`, `auth`, `security`, `health` (now the operator's) and `org`
  follow the pages. The nightly's `e2e/visual/account.spec.ts` (Notifications, settings, the dashboard, sign-in's
  screens, My security), `search.spec.ts` and `org.spec.ts` (with the position and the phone).
- **Known:** the sign-in notice's first line still names the device as the server stores it (the browser's whole
  user agent); its second line reads "Chrome on Windows". A follow-up, not changed at the close.

## How to write a form

Every form is TanStack Form through `ui/form`, in a `FormDialog` (`ui/form-dialog`) or a `FormPage` (`page/FormPage`).
Both are `noValidate` forms that check on submit, then again as the person types once they have submitted; they put
"Required." (or your message) under each field, move focus to the first field with an error, never disable the submit
button for a mistake, and show a refusal under its field or in a "Not done" alert above the buttons, keeping what was
typed (Rules §6, E02 design §4). The gallery's "Form page" and "Dialogs" sections are the working examples
(`features/patterns/PatternsPage.tsx`).

One wording, look and timing for every form (owner feedback 2026-12-19):

- An empty field says **"Required."** (`required`); the label says what is missing. Every other problem is a short
  statement with a full stop and no "Please": `atMost(500)` "At most 500 characters.", `atLeast`,
  `between(0, 600)`, `email`, `webAddress`, `notBefore(day)` / `notAfter(day)` "Must be on or after 1 Dec 2026.",
  `formMessages.taken` "Already in use."; `all(required, atMost(200))` chains them.
- A field with the `required` validator has the `required` prop; an optional one has `optional` ("(optional)" after
  the label, never written into the label). A radio or select that always has a value has neither.
- No `maxLength` on text: a limit is `atMost`, so nothing is cut short without a word. No browser `min`/`max`; no
  number quietly changed to another.
- Every error is in the slot under its control (a field part, `Field`, `CustomField`, or `FieldError` for a group
  or a list of rows), with `aria-invalid` and the red border on the control. `FileUpload` takes the form's `error`.
- A form's refusal is the "Not done" alert above its buttons (`FormRefusal`), never a toast or a red box.

```tsx
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'

function NewUnitDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { name: '', code: '', parent: '', opens: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.newUnit)}
      submitLabel={intl.formatMessage(m.save)}
      saved={intl.formatMessage(m.saved)} // "Saved." as a toast, then close; leave it out to finish yourself
      problemMessage={(error) => orgProblemMessage(intl, error)} // a thrown API problem in words
      onSubmit={async (value) => {
        await createUnit({ body: value, throwOnError: true })
        // or return a refusal: 'A sentence.' or { fields: { code: 'This code is taken.' }, message: '…' }
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(m.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="parent" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField label={…} required options={units} searchLabel={intl.formatMessage(m.searchUnits)} />
        )}
      </form.AppField>
      <form.AppField name="opens">{(field) => <field.DateField label={…} optional />}</form.AppField>
    </FormDialog>
  )
}
```

- **The form:** `useAppForm({ defaultValues })` only. The submit is `FormDialog`'s or `FormPage`'s `onSubmit(value)`,
  which runs when every field is valid. It returns nothing when it worked, a sentence for the "Not done" alert, or
  `{ fields, message }`: errors by field name go under those fields (a name the form lacks goes to the alert). A thrown
  error goes through `problemMessage` (return a sentence or `{ fields }`); without one, an API problem's `errors` go on
  their fields and anything else reads "That did not work. Try again."
- **Fields:** inside `<form.AppField name="…" validators={{ onDynamic: … }}>{(field) => …}</form.AppField>`:
  - `field.TextField` (the kit's `Input`; other input props such as `autoComplete`, `maxLength`, `inputMode`, `dir`
    pass through to the control, and `controlClassName` styles it) and `field.TextareaField` (`rows`,
    `controlClassName`), string values;
  - `field.SelectField` (`options`, `placeholder`: a fixed list of about ten or fewer) and `field.ComboboxField`
    (`options`, `searchLabel`, `emptyText`, `selected`, `search`, `clearable`, `onChoose`: the organisation's data or
    a longer list, `dir`), string values with `''` for none unless `''` is an option itself ("All"); design §5 says
    which;
  - `field.DateField` (`min`, `max`), an ISO `YYYY-MM-DD` string, `''` for none;
  - `field.TimeField`, an `HH:mm` string, `''` for none;
  - `field.RadioField` (`options` with `detail`, `inline`, `look="boxed"`, `before` / `after`), the chosen value,
    `''` for none: 2–4 choices that stay in view;
  - `field.CheckboxField` (one box, a boolean) and `field.CheckboxGroupField` (`legend`, `options` with `detail`, a
    `string[]`);
  - `field.CustomField` for any other control (the directory `PeoplePicker`, a native control not swept yet): it is the
    kit's `Field` with the field's error; render the control from `field.state.value` and `field.handleChange`, with the
    `Field`'s props (`id`, `aria-describedby`, `aria-invalid`).
  - Every part takes `label`, `hint`, `required` (says so; the rule is the validator), `optionalLabel`, `className`
    (on the field's box, such as `md:col-span-2`) and `size` (`room`: 16 px text and 44 px controls; a `large`
    FormDialog gives it to every field inside).
- **Validators** are `onDynamic` (the kit's rhythm): `required` ("Required."), `between(5, 480)` ("Between 5 and
  480."), or your own `({ value, fieldApi }) => intl.formatMessage(m.x) | undefined`. Read another field with
  `fieldApi.form.getFieldValue('…')`. A value that depends on another field on screen:
  `useSelector(form.store, (s) => s.values.roleId)` (`@tanstack/react-form`).
- **FormDialog** also takes `description`, `cancelLabel`, `secondary` (`{ label, onSubmit }`, a second way to submit,
  validated the same way), `side` (a long form: a side sheet, a tall bottom sheet on phones), `size` (`form` 460 px
  or `list` 560 px), `destructive` and `large` (44 px buttons, 16 px text, for the committee pages). It is always open:
  render it while it should show and close it in `onClose`. Its buttons are the dialog's footer, action first on phones.
- **Old dialogs** that keep fields in `useState` can use `FormDialog` without `form`: `onSubmit` then gets `{}` and
  returns its refusal sentence, as with the forums copy it replaced. Move them onto `form` as you touch them.
- **FormPage** takes `form`, `onSubmit`, `submitLabel`, `problemMessage`, `actions` (more buttons, before Discard),
  `discard` (default on) and `guard` (asks before leaving with unsaved changes; default on). After a save the form starts
  again from the saved values. Show `UnsavedBanner` in the header with
  `<form.Subscribe selector={(s) => s.isDirty}>{(dirty) => <UnsavedBanner visible={dirty} />}</form.Subscribe>`.
- **Tests:** a missing field is `getByText('Required.')` and the control has `aria-invalid="true"`; the refusal is
  `getByRole('alert')` with "Not done".
  - A Select or Combobox is `getByRole('combobox', { name })`: click it, then `findByRole('option', { name })`. In e2e,
    `chooseOption` (`e2e/choose.ts`) and, for the directory, `pickInDirectory` (`e2e/picker.ts`); `selectOption()` does
    not work on them.
  - A DatePicker shows "9 Nov 2026", not the ISO value; fill it with ISO text (read as typed).
  - Base UI's checkbox renders a hidden input inside its label, so `getByLabelText` finds two: use
    `getByRole('checkbox', { name })`. A disabled Base UI control is `aria-disabled`, not `disabled`.
  - Base UI hides the page behind a modal: query it with `hidden: true` while a dialog is open; find menu items with
    `findByRole` (a menu opens on the next frame).

## Tokens, fonts and density (ADR-0072)

- **Colours** only through the tokens in `styles/tokens.css` (the shadcn names plus `--hover`, `--chip`, `--text-1..3`,
  `--info-*`, `--series-*`), never a hex value in a component. `text-destructive` is the status red for text,
  `bg-destructive` the fill and `bg-destructive-hover` its hover (a darker red: 6.5:1 under white, where shadcn's
  `bg-destructive/90` was 4.3:1). A selected table row is `bg-hover/60` (muted text stays above 4.5:1). Status is always
  text + icon (`Badge`). A tenant colour replaces `--primary` only at 4.5:1
  with its text (`lib/contrast`, `BrandingApplier`).
- **The operator bar's tokens** (`--bar-bg`, `--bar-fg`, `--bar-muted`, `--bar-line`, `--bar-hover`,
  `--bar-ring`) are defined once on `:root`, the same in light and dark, and only the console's bar uses them. Inside
  an element with the `.platform-bar` class the kit's `--foreground`, `--muted-foreground`, `--accent`, `--border`,
  `--input` and `--ring` map to them (and `color-scheme` is dark), so ghost and outline buttons and menu triggers sit
  on the bar unchanged. The scope ends at the element: a menu or sheet opened from the bar is portalled to `body` and
  keeps the page's tokens. Use the class for nothing else, and check 4.5:1 on `--bar-bg` for anything new on it.
- **Fonts:** Geist for Latin, Geist Mono (`font-mono`) for references, hashes and codes, IBM Plex Sans Arabic under
  `:lang(ar)`; all served from the app's origin.
- **Sizes:** `Button` `default` 32 px, `sm` 28 (tables, footers, row menus), `lg` 36 (Approve/Return/Reject, dialogs),
  `icon` 32, `icon-sm` 28, `room` 44 with 16 px text (the main actions on the meeting, minutes and attendance pages).
  A Button with no `size` takes its surface's (`ButtonSizeContext`, `ui/button-size`): a `Dialog` footer gives `lg`.
  Inputs, selects and textareas 32 px; tabs 36; menu items 32; a checkbox is a 16 px box inside a label or 24 px of space.
  A field of size `room` (`Field size`, or a `large` FormDialog) has 16 px text and 44 px controls, as the room's
  buttons do.
- **Phones and touch screens:** the `touch:` variant (`index.css`: below 640 px or a coarse pointer) makes every button,
  tab and menu item at least 44 × 44 px and inputs 40 px with 16 px text. A new tappable element says `touch:min-h-11`
  in its own classes; `e2e/visual/density.spec.ts` checks the gallery at 390 px. Don't set heights on a page
  (`min-h-10`, `min-h-11`): pick the size.

## Rules

- Every string through react-intl, with Arabic in `ar.json` (`pnpm i18n`; the `pseudo` e2e project fails on any text that
  is not externalised).
- Logical CSS properties only (`ms-`, `pe-`, `start-`, `text-start`), so right-to-left works.
- Every e2e visit runs axe (WCAG 2.2 AA) in light and dark; component tests check focus for anything modal.
