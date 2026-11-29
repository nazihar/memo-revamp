# E02 The component kit and the sweep — log

## 2026-11-29 — Plan

- E01 is built (T1–T4 merged in #271, #273 and #274; T5 closing). Per the owner's rule of 2026-11-29, E02's plan rides in its first build PR (T1).
- Counted in `web/src` to size the sweep:

  | What                      | Files                 |
  | ------------------------- | --------------------- |
  | Our `<dialog>` surfaces   | 58                    |
  | `form-controls`           | 137 (`<Select` in 81) |
  | `useToast`                | 66                    |
  | `DataTable`               | 29                    |
  | `PeoplePicker`            | 30                    |
  | `FormDialog` (two copies) | 36                    |
  | `type="date"`             | 22                    |
  | Radix DropdownMenu        | 13                    |
  | Tabs                      | 12                    |
  | TanStack Form `useForm`   | 2                     |

- No research or ADR of its own: the component decisions are ADR-0071 and ADR-0072, proven by E01's spike. The two replacements the spike named, InputOTP on `OTPField` and the Combobox with its field in the popup, are T3.

## 2026-11-29 — T1 (the kit's base)

- **`components.json`:** `aliases.ui` is `@/components/ui` again, so `shadcn add` writes into the kit. Run it in a scratch copy, not in `web/` (it would overwrite our files of the same name; see "For T2–T5").
- **The live kit** (`web/src/components/ui/`), each file headed with the `shadcn@4.23.1 add …` it came from:

  | File                                                                  | What                                                                                                                                                                                                           | API notes                                                                                                                                                                                                                                                              |
  | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `button.tsx`                                                          | shadcn's Base UI Button merged with ours                                                                                                                                                                       | Our variants (`default`, `outline`, `ghost`, `destructive`, `link`), sizes (`sm` 28, `default` 32, `lg` 36, `icon` 32, `icon-sm` 28, `room` 44), `touch:` minimums and `ButtonSizeContext`, all unchanged. Base UI's `Button` underneath. Radix `Slot` is gone (below) |
  | `input.tsx`, `textarea.tsx`                                           | shadcn's look at our density                                                                                                                                                                                   | The native elements (below)                                                                                                                                                                                                                                            |
  | `label.tsx`, `field.tsx`                                              | shadcn's Label; `Field` keeps its API (`label`, `hint`, `error`, `required`, `optionalLabel`, the render-prop wiring) and now renders the Label                                                                | —                                                                                                                                                                                                                                                                      |
  | `checkbox.tsx`, `switch.tsx`, `radio-group.tsx`                       | Base UI's                                                                                                                                                                                                      | `checked` / `onCheckedChange(checked)`; `value` / `onValueChange(value)` on the group                                                                                                                                                                                  |
  | `badge.tsx`                                                           | `Badge` with the Rules' tones `neutral`, `warn`, `ok`, `danger`, `overdue` (solid red), `muted`; `StatusPill` (the action status pill, icon and word: `red`, `amber`, `green`, `blue`, `grey`, `draft` dashed) | `tone` stays the prop name (62 files pass it); `icon` replaces or (`null`) drops the tone's icon                                                                                                                                                                       |
  | `card.tsx`, `alert.tsx`, `skeleton.tsx`, `separator.tsx`, `table.tsx` | shadcn's, on our tokens and radii                                                                                                                                                                              | `Alert` is `role="alert"` unless told otherwise; `CardTitle` is an `h3` (`as` for another level); `Table` sits in `TableScroll`                                                                                                                                        |
  | `tabs.tsx`                                                            | Base UI Tabs with `look="underline" \| "segmented" \| "pills"` on `TabsList`                                                                                                                                   | `activateOnFocus` on by default, as the Radix tabs were                                                                                                                                                                                                                |
  | `tooltip.tsx`, `scroll-area.tsx`                                      | E01's, moved from `ui/base/`                                                                                                                                                                                   | —                                                                                                                                                                                                                                                                      |

- **Decisions:**
  - **`asChild` kept.** The 36 `<Button asChild>` uses in 31 files (links, mostly) keep working: the child gets the button's look through Base UI's `useRender`, as Radix `Slot` did. New code passes `render={<Link … />}`, which does the same. Base UI's own `Button` is not used for either, because it puts `role="button"` on a link (its docs advise against links through `render`). `render` with `nativeButton={false}` makes a real button of a non-button element. The sweep can move `asChild` callers to `render` as it touches them; T7 can then drop `asChild`. `DropdownMenuTrigger asChild` is Radix's and goes with T2.
  - **Input and Textarea are native.** Base UI's `Input` is its `Field.Control`, with its own ids and validity tracking, which would fight our `Field` and TanStack Form (design §4). The native elements keep every prop, ref and event the 137 `form-controls` files pass. Textarea drops shadcn's `field-sizing: content`, which ignores `rows`.
  - **`form-controls`:** `Input` and `Textarea` are re-exports of the kit's. `Select` stays the native `<select>` (T3), now with the kit's field look (`controlClassName`). `Checkbox` stays native, because its 54 uses pass `onChange` reading `event.target.checked` and Base UI's takes `onCheckedChange(checked)`; the sweep moves each page to `ui/checkbox`.
  - **`misc.tsx`:** its Radix `Tabs` stay until the sweep (Base UI's `onValueChange` and `data-active` differ, and the 10 pages' tests rely on the Radix ones); its `Skeleton` re-exports the kit's.
  - **Contrast (WCAG 1.4.11):** the unticked checkbox and radio borders and the switch's off track are `--ring` (`#8a8a8a` / `#a1a1aa`, 3:1 on every surface), not shadcn's `--input` (`#e5e5e5`, about 1.2:1).
  - **Targets:** the checkbox and radio are 16 px with a 24 px target through an invisible `::after` (44 px under `touch:`); the switch is 18 × 32 with a 24 px-high target (44 × 44 under `touch:`).
  - **Focus:** shadcn's `outline-none` and 3 px `ring-ring/50` are removed everywhere, so the global 2 px outline (E01 T4) applies.
  - **Badge borders:** `--status-ok-border`, `--status-warn-border` and `--status-danger-border` added to `tokens.css` (the Rules' values, light and dark). Neutral is a bordered chip with `--text-2` (Rules §6), no longer grey-filled. `RagBadge` is now a thin wrapper of `StatusPill` (`BLUE` takes the info colours, `NONE` the dashed draft look); `RagKey` uses the same looks. The meetings `StatusBadge` already wraps `Badge`; the health page's `StatusBadge` is an icon-and-word status, not a badge, and is unchanged.
- **Left in `ui/base/` for T2 and T3** (each file imports the kit's `Button` and `Input` now; no page uses them yet):
  - T2: `dialog`, `alert-dialog`, `sheet`, `drawer`, `dropdown-menu`, `toast`.
  - T3: `select`, `combobox`, `input-group`, `otp-field`, `calendar`, `popover`.
  - `base-ui.test.tsx` covers both sets; move its cases with the files. The combobox chip's remove button takes `icon-sm`: the kit has no 24 px `icon-xs`.
  - Our `dialog.tsx`, `dropdown-menu.tsx`, `toast.tsx` and `toast-context.ts` are the live ones until T2 replaces them in place.
- **Gallery:** a "Kit" section after Primitives (the visual spec's section indexes are unchanged): buttons (variants, sizes, a link through `render`), fields (hint, error, optional), checkbox, switch, radio group, badges and pills, card, alerts (a note and the "Not done" refusal), skeleton, separator, table, and the three tab looks; Tooltip and ScrollArea stay in Primitives. 70 strings with Arabic. Primitives and Kit are lazy-loaded: with Kit added, the gallery chunk passed Vite's 500 kB warning (509 kB); now 75.5 kB, Primitives 377.9 kB and Kit 41.8 kB.
- **Bundle** (production build, gzip level 9, measured against `master` built the same way):
  - Entry script plus its modulepreloads in `dist/index.html`: 169.3 → 177.2 KB (budget 250).
  - Every script the app root loads in Chromium with no backend: 169.8 → 177.6 KB.
  - The growth is Base UI's Button under every Button (the `button` chunk 2.2 → 3.9 KB), plus Rolldown splitting the shared kit modules out of the entry into small preloaded chunks (22 → 42 files; the entry 94.3 → 88.2 KB). T7's removal of Radix should give some back.
- **Checks:**
  - `pnpm install --frozen-lockfile`, lint (no warnings), typecheck, Prettier, `pnpm i18n`, build: clean, no new warnings.
  - Vitest: 634 tests. New: `ui/kit.test.tsx` (Checkbox label, click, Space, controlled, disabled and target classes; Switch; RadioGroup one Tab stop, arrows, label click; Tabs arrows, Home/End and wrap-around in each look and right-to-left; Field wiring with Input, Textarea and the kit Checkbox; the `form-controls` re-exports and the native Checkbox; Badge, StatusPill, Alert and Skeleton with axe) and six cases in `button.test.tsx` (type, `render` as a link with no button role, `asChild`, the surface size through both, `nativeButton={false}`, disabled). The full run on a loaded machine had 6 load timeouts in meeting and decision route tests; all 6 files (83 tests) pass when rerun alone.
  - E2E against the e2e build on a fresh preview port: smoke `primitives` and `patterns` 15/15, including the new Kit test (every component with the CSP fixture and axe, light/dark × English/Arabic: checkbox click, Space and label; switch; radio arrows; tab arrows in each look in the reading direction). `visual` and `pseudo` with `--ignore-snapshots`: 99/99 (the visual projects' mocked pages exercise `asChild` links, badges and fields). `density.spec` now also measures the kit: buttons 28/32/36/44, icon squares 32/28, Input 32 (40 with 16 px text on phones), tabs 36 (pills 32; 44 on phones), the checkbox 16 px with a 24 px target (44 on phones), switch and radio targets 24 (44). Baselines were not rendered: badges, inputs and fields look different on every page now, as the plan expects until T7.
  - The smoke journeys need the local stack, which was not run here; CI runs them on the real stack.
- **For T2–T5:**
  - `shadcn add` now targets `src/components/ui`, where our `dialog.tsx`, `dropdown-menu.tsx` and `toast.tsx` still live: run it in a scratch copy (with a bare `package.json`, so its `npm install` cannot reach our `node_modules`) and move the files in by hand.
  - T2 and T3 take their files from `ui/base/` (lists above), adapt them like T1's (our focus outline instead of `outline-none` and `ring-3`, `--ring` borders where a control's edge is its only cue, `touch:` sizes), and delete `ui/base/` when the last file leaves.
  - Kit components take `className` as a string only (Base UI's function form is not exposed), so `cn()` and tailwind-merge keep working.
  - T5: `ui/table.tsx` is the parts `DataTable` should move onto.
  - Tests that matched classes may need updating as pages move to the kit (the neutral badge lost `bg-status-neutral-bg`; the RAG pill is `text-xs` now).

## 2026-11-29 — T5 (lists)

- **`DataTable`** (`components/page/DataTable.tsx`) now sits on the kit's Table parts (`ui/table.tsx`) inside one bordered box, with the footer in the box. Props as before, except:
  - `paging` / `CursorPaging` / `CursorPagination` (Previous and Next) are gone. `more?: ShowMoreState` (`{ hasMore, loading, failed?, onShowMore }`) adds the footer's **Show more**; `note?: ReactNode` replaces the footer's left side, which otherwise says "N shown" (Rules §9). A list without `more` or `note` is one batch and has no footer.
  - After Show more, focus moves to the first new row (`tr` / `li` with `tabIndex=-1`) and a polite live region says "N more shown". A failed batch keeps the rows, says "The next rows could not be loaded." (`role="alert"`) and the button reads Try again.
  - **Phone cards below 640 px** (`usePhone()`, `lib/use-media-query.ts`): a `ul` named by the caption instead of the table. Each column takes `phone?: 'title' | 'meta' | 'badge' | 'actions' | 'hidden'`: the title (two lines at most), the meta line (values joined by "·", empty ones dropped), then badges and actions at the end. A column with no role is meta; with no `title` column the first plain column is the title. Selection keeps its checkboxes, with a labelled "Select all rows" above the list. There is no sort control on phones yet (only the gallery sorts; the Rules' sort button comes with E04).
  - **The whole row opens the item** (Rules §6): a click on a row's background is passed to the row's own opener, the element marked `data-row-open` or else the first link or button in the title column. Clicks on links, buttons, inputs, labels, checkboxes, `details`, menus and dialogs are left alone, and so are clicks from portals (React bubbles them) and text selections. The row is not a fake button: keyboard and screen reader users use the link itself. Rows with an opener show the pointer (`:has()`).
  - Loading shows five skeleton rows at the real height (48 px rows, one bar per column; two-bar cards on phones) and an `sr-only` "Loading" status. Empty and error states are unchanged. Sorting (`aria-sort`) and selection (`rowLabel`) are unchanged; the checkboxes are the kit's (Base UI). TanStack Table v9's `getIsSomeRowsSelected()` includes "all", so "select all" is indeterminate only for some-but-not-all.
  - Selected rows take `--hover` at 60 %, not the Table part's `--active`: muted text on `#ebebeb` is 4.3:1 (axe found it on the phone cards). T7 may want `ui/table.tsx`'s `data-[state=selected]` changed the same way.
- **`useShowMore(options, page)`** (`components/page/use-show-more.ts`) over `useInfiniteQuery`: `options(batch)` returns the generated `…InfiniteOptions(…)` with the batch size as `limit`; `page(response)` returns `{ items, next }`. It returns `{ query, batch, rows, table }`, and `table` (`rows`, `state`, `error.onRetry`, `more`) spreads into `DataTable`. The batch is 50, or 25 when the window is below 640 px, read once when the list mounts (`useListBatch()`), so turning a tablet does not reload. A filter or sort is a new query key, so the list starts again at its first batch. A failed first batch is the error state; a failed later batch keeps the rows.
- **Callers:** all 29 files (31 tables) take phone roles. Show more on the 9 lists whose endpoint has a cursor: Users (was Previous / Next at 25), Audit, Import batches, Mail log, Number register (`after` cursor; was its own "Show more"), Open workflow tasks (was one batch of 50), Declarations register, Platform audit, Organisations (the others had their own button under the table: "Load more", or "Show older" on the mail log). The other 20 files (22 tables: roles, classifications, user detail, committee types, committees and their members, history and papers tabs, memo types, numbering series, distribution lists, org units, positions and org history, workflow definitions and versions, migration plan, delegation of authority, queues, substitutions) have no cursor in the API and stay one batch. Two "Open"/"Show" buttons take `data-row-open` (numbering series, workflow versions).
  - The Declarations register's endpoint takes no `limit`: its batches are the server's 50 on phones too.
  - Invalidations that named an exact key with `limit` now match by prefix (open tasks by filter, import batches), so they still hit the 25-row phone query.
  - Removed messages: `table.previous`, `table.next`, `table.pagination`, `patterns.showing`, `admin.audit.loadMore`, `platform.loadMore`, `declarations.register.loadMore`, `memoNumbering.more`. New: `table.loading`, `table.showMore`, `table.retry`, `table.shown`, `table.moreShown`, `table.moreFailed`, with Arabic plurals.
- **Gallery:** the List section is Show more over its 23 synthetic users in batches of 8, with phone roles; at 390 px it is the card list. No new section.
- **Checks:**
  - `pnpm install --frozen-lockfile`, lint, typecheck, `pnpm i18n`, build: clean.
  - Vitest: 648 tests. `DataTable.test.tsx` has 18 (14 new): sort both ways; selection with the indeterminate state; no Previous / Next; skeleton rows at height; Show more appends, focuses the first new row, announces and ends; a failed batch and Try again; the note; `useShowMore` against MSW asking 50 with no cursor then the cursor, 25 on a phone (`matchMedia` mocked), and a filter starting again at the first batch; cards at phone width (title, meta, badge at the end, checkboxes, axe), hidden columns and the default title, skeleton cards; row click vs checkbox vs ⋯ on desktop and phone; `data-row-open`. `register.test.tsx` clicks Show more instead of Load more. Two full runs on a loaded machine (two other worktrees building) had 5 s timeouts in 13 and 5 meeting, inbox, search and workflow files; each passes when rerun alone.
  - E2E against the e2e build on port 4281: smoke `patterns` 7/7 (Show more appends and focuses on desktop; at 390 px the cards, Show more, selection, no sideways scroll and axe) and `primitives` 9/9 (one Kit variant timed out under load and passed alone); `visual` and `pseudo` with `--ignore-snapshots` 99/99. Baselines were not rendered (T7).
  - The list journeys (users, imports, open tasks, platform) need the local stack, which was not running; CI runs them.
- **Bundle:** entry script plus its modulepreloads 177.3 KB gzip (177.2 after T1; budget 250). `DataTable` and the hook load with the list routes.
- **For T6:**
  - Lists not on `DataTable` still page by hand with "Load more" (imports dry-run problems and rows, originals), "Show older" (notifications) or their own Show more (inbox, actions, search, meetings, decision register); Rules §7 says Show more everywhere.
  - Admin lists that are one batch have no footer; pass `note` where the Rules want a count.
  - The committee pages' Show more was `min-h-11`; the footer's button is the default size until the `room` sweep.

## 2026-11-29 — T3 (choosing)

- **Kit components** (`web/src/components/ui/`), moved from `ui/base/` and adapted like T1's (the global focus outline instead of shadcn's ring, `touch:` sizes, `className` as a string). `ui/base/select`, `combobox`, `input-group`, `otp-field`, `popover` and `calendar` are gone; T2's files stay there.

  | File                                             | What                                                                                                                                                                                 | API notes                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
  | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `select.tsx`                                     | Base UI Select: 32 px trigger and options, 44 px under `touch:`; the list renders into the open dialog (`ModalLayer`); `alignItemWithTrigger` off, so the list drops below the field | The shadcn parts, plus **`SimpleSelect`** for the sweep: `value`, `onValueChange(value)`, `options: { value, label, disabled? }[]`, `placeholder`; a `Field`'s props go on the trigger (a `<button>`, so the `<label for>` names it). An `""` option ("All") works like any other                                                                                                                                                                             |
  | `combobox.tsx`                                   | Base UI Combobox in the "search field in the popup" form. Below 640 px the popup is a bottom sheet over a dimmed page                                                                | The parts, plus **`ComboboxSelect`**: `value` (string or null), `onValueChange(value, option)`, `options: { value, label, detail?, disabled? }[]`, `searchLabel` (names the search field and is its placeholder, "Search units"), `emptyText`, `selected` (the chosen option when `options` may not hold it), `search` (a server search: `inputValue`, `onInputValueChange`, `status`), `clearable` ("Clear {value}" at the top of the popup)                 |
  | `popover.tsx`                                    | Base UI Popover, non-modal, into `ModalLayer`                                                                                                                                        | shadcn's parts                                                                                                                                                                                                                                                                                                                                                                                                                                                |
  | `calendar.tsx`                                   | shadcn's Calendar on react-day-picker; 28 px days, 44 px under `touch:`                                                                                                              | The CLI's `CalendarDayButton` never attached its ref, so the arrow keys moved the calendar's focus but not the browser's: fixed                                                                                                                                                                                                                                                                                                                               |
  | `date-picker.tsx` (+ `date-picker-calendar.tsx`) | A text field and a calendar button; the Calendar in a Popover, loaded on first open                                                                                                  | `value` / `onChange` in ISO `YYYY-MM-DD` (`""` for none), `min` / `max` (ISO; they only grey out days). It shows the day as "28 Nov 2026" (`lib/day.ts formatIsoDay`: English day first through `en-GB`, Arabic in its own order). Typing is read on blur or Enter: `28/11/2026` (day first), `2026-11-28`, `28 Nov 2026`, Arabic digits. Text that is not a day stays, gives `""` and shows "Not a date…" under the field. English calendars start on Monday |
  | `input-otp.tsx`                                  | **`InputOTP`**: six boxes in two groups of three, on Base UI's `OTPField`                                                                                                            | `value`, `onValueChange`, `onComplete`, a `Field`'s props (on the first box). Boxes stay left to right on Arabic pages                                                                                                                                                                                                                                                                                                                                        |

- **The code field differs from the design's wording.** The design (§2 and Rules §6) asks for "one real input underneath; the boxes only show it", which is how `input-otp` works. Base UI's field has a real `<input>` per box, so the field works this way:
  - It is one Tab stop.
  - The first box takes the whole code: `maxLength` 6, `autocomplete="one-time-code"` and `inputmode="numeric"`, so phone autofill, password managers and Playwright's `fill()` fill all six.
  - A paste into any box fills them all.
  - The label names the first box; the others are "Character n of 6".
  - The group has no name of its own (`render` drops Base UI's `aria-labelledby`), so `getByLabel('Code')` finds one control, as it did before.
- **The directory picker** (`features/org/PeoplePicker.tsx`) is rebuilt in place on `ComboboxSelect` with the same props, so its 30 callers are unchanged.
  - The trigger shows the chosen person, position or unit. Its search field is in the popup: "Search people", "Search positions" or "Search units".
  - Typing waits for a 250 ms pause (`SEARCH_PAUSE_MS`), then needs two letters. Each search is its own TanStack Query with the text in the key, so when the person types on, the old query loses its observer and TanStack aborts it through the generated client's `signal`. The test checks the abort.
  - The popup's status line reads, in turn: "Type at least two letters…", "Searching…", "Nobody found.", "Search failed. Try again."
  - The option's second line is unchanged (position · unit, or email).
  - Clearing the choice is "Clear {name}" at the top of the popup. It used to be done by deleting the text. It is not a button beside the field, because the committee forms require every button to be 44 px (the officer test checks this).
- **Phones: the bottom sheet is the Combobox's own popup**, pinned to the bottom with a backdrop. It is not T2's Drawer: Base UI's Drawer portals to the body, which is inert under our native modal `<dialog>` until T2 lands, and the Combobox's keyboard and list semantics would have to be rebuilt inside it. After T2, `ComboboxContent` can move onto the Drawer if wanted; the API does not change. The switch is CSS (`max-sm:`), not T5's `usePhone()`: the same popup restyles, so no component swaps on resize.
- **Base UI's "Dismiss":** with the search field inside a non-modal popup, Base UI renders neither its English "Dismiss" button nor `aria-hidden` on the page. The unit and e2e tests check both. No untranslated labels are left in T3's components.
- **Code fields on InputOTP:**
  - Where: step-up (`StepUpProvider`), sign-in (`LoginPage`), MFA enrolment (`EnrolMfaPage`) and the operator console's sign-in and enrolment (`PlatformLoginPage` `CodeForm`).
  - Unchanged: labels, errors, the disabled Verify button and every flow. Recovery codes and the step-up password stay plain inputs.
  - `StepUpProvider` wraps every page, so it loads `InputOTP` lazily (with `autoFocus`). Without that, the OTP field was in the first route (+5 KB).
- **E2E helpers:**
  - `e2e/auth.ts` is unchanged: `enterCode` still uses `getByLabel(field).fill(code)` on the first box, and `platform.spec`'s `getByLabel('Code', { exact: true })` too.
  - New `e2e/picker.ts` `pickInDirectory(trigger, search, option)` clicks the trigger, fills the popup's search field and clicks the option. It replaces `.fill()` on the picker in `actions.ts`, `cycle.ts` (`routeTo`) and `access-and-copies`, `attachments`, `builder`, `committee-actions`, `committee-cycle`, `final-record`, `inbox-team`, `memo-types`, `memo`, `org` and `workflow`.
  - Unit tests: `src/test/picker.ts` `typeInPicker(user, trigger, text)`, used in the 13 picker interactions in 9 test files.
- **Proof conversions** (the rest is T6):
  - Users' Status filter → `SimpleSelect`.
  - Organisation "Move unit", New parent unit → `ComboboxSelect`.
  - Organisation date dialog ("Closes on", "First day without the position") → `DatePicker`.
- **How the rest classify** (148 `<Select` in features, read by hand; the rule is design §5: fixed and ≤ ~10 → Select, the organisation's data or > ~10 → Combobox, 2–4 form-level choices that should stay visible → RadioGroup):
  - **T6a** (6 Select, 15 Combobox, 7 RadioGroup):
    - dashboard/ApprovalsDashboardPage: Scope C, Period S
    - inbox/TeamList: Team C, Status S
    - notifications/MailSettingsPage: Encryption R
    - org/OrgDialogs: done
    - search/SearchPage: Sort S
    - memo/ActionDialog: Send back to C
    - memo/AllowedApproversEditor: Add a R, Role C
    - memo/CompareVersions: Older and Newer version C
    - memo/DistributionListsPage: Add a R
    - memo/ImportedMemo: Detail S, New classification C
    - memo/InboxPage: Sort S
    - memo/MemoAccess: distribution list C, "When to send to {name}" (per row) S
    - memo/MemoAttachments: classification C
    - memo/MemoFields: Memo type C, Classification C
    - memo/MemoLinks: How it relates R
    - memo/MemoTypeChooser: Memo type C
    - memo/MetadataFields: CHOICE field C, Currency C
    - memo/RouteEditor: Add R, The group decides when R, Member is R
  - **T6b** (17 Select, 25 Combobox, 15 RadioGroup):
    - access/UserDetailPage: Role, Where and Clearance C
    - admin/LanguagePage: Language S, Default language S, Grammatical gender S
    - admin/SecuritySettingsPage: Who must use two-step sign-in R
    - admin/UsersPage: done
    - memo-types/FieldsTab: Type S
    - memo-types/MemoTypePage: Version C
    - memo-types/NumberingTab: Digits S, year style S, Start again at 1 R, Financial year starts in C (12 months; S also fine), Count R, Give the number when R
    - memo-types/SettingsTab: Default classification C, Workflow C, Approvers R, Counted from R
    - imports/DryRunStep: Level S, Code C, Sheet S, Result S
    - imports/ImportsPage: Time zone C, Default classification C
    - imports/MappingsStep: "Ours for {value}" C
    - platform/NewTenantPage: Default language S
    - workflows/CalendarPage: The day is R
    - workflows/DoaPage: Memo type C, Version C
    - workflows/DoaRulesEditor: Memo type C, Unit C, Add a R, Role C
    - workflows/QueuesPage: Add a R
    - builder/AssigneeEditor: Unit C, Goes to S, Levels up S, Units above it S, Role C, Queue C
    - builder/ChangesView: Compared with C
    - builder/ConditionEditor: Holds when R, Attribute C, Comparison S, bool value R
    - builder/SimulationPanel: Memo type C, bool attribute R (it has an unset state)
    - builder/SlaEditor: Unit S, When it is late R
    - builder/StepDetails: Forwarding R, Decided when R, Sub-workflow C, committee type C
    - builder/StepPanel: Leads to / If condition / Otherwise C, Add a step after this one S
  - **T6c** (19 Select, 40 Combobox, 3 RadioGroup):
    - forums/ForumDialogs: Reports to, Classification and Type C
    - forums/MemberDialogs: New role S
    - forums/MemberSheet: Role S
    - forums/TriageDialogs: Purpose R, Refer to C
    - meetings/MeetingFields: Classification C
    - agenda/AgendaBuilderPage: Meeting to copy C
    - agenda/AgendaList: Section (move) C, Standing item S, Section (item form) C, Purpose R
    - agenda/ItemSheet: Classification ×2 C
    - agenda/PlaceOnAgenda: meeting C
    - agenda/Preview: Preview as C
    - agenda/TemplateTab: Kind S, Purpose S
    - attendance/EntryDialogs: During item C, Entry C
    - attendance/ItemQuorumDialog: Item C
    - declarations/RecordSheet: Member C, Item C
    - declarations/RegisterPage: Committee C, Member C, State S
    - page/MeetingAgenda: Revision C
    - minutes/ApprovedPanel and ReaderCard: Which part? C
    - resolutions/ResolutionsTab: Year C
    - decisions/DecisionForm: Meeting, Referred to and Ratifies C
    - decision-register/RegisterPage: Order S
    - decision-register/SearchForm: committee C, Type C, Outcome S, Memo type C, State S
    - actions/ActionReportPage: Agenda revision C
    - actions/FollowUpMemos: Level C
    - officer/ActionForm: Level C
    - officer/OfficerActions: The action that replaces it C
    - officer/Tracker: Status S, Colour S, Owner S, Meeting C, Sort by S
    - analytics/OverviewPage: committee C
    - analytics/PeriodPicker: Period S
    - forum-types/ActionsTab: Start from an example S, Reminders follow C
    - forum-types/ForumTypePage: Version C
    - forum-types/MinutesTab: Digits S, year style S, financial year month C
    - forum-types/PolicyTab: Default classification C
    - forum-types/QuorumTab: Add a role S, how many S, attribute C
    - forum-types/TermsTab: Late papers R
  - **Dates → DatePicker:**
    - T6a: memo/MemoAccess (Until), memo/MetadataFields (DATE field), search/SearchPage (From, To); org/OrgDialogs "From" in the assignment dialog is still native.
    - T6b: admin/AuditPage (From, To), workflows/CalendarPage (First and Last day), workflows/DoaPage (Takes effect on), workflows/SubstitutionsPage (From, Until).
    - T6c: actions/ActionDialogs, officer/ActionForm, officer/OfficerActions (`DateField`), analytics/PeriodPicker, decision-register/SearchForm, decisions/DecisionForm (×2), forums/ForumDialogs (×2), MemberDialogs (×3), MemberSheet (×2), MembersTab, TriageDialogs, meetings/MeetingFields (×2), declarations/RegisterPage (×2), minutes/dialogs (×2).
- **Gallery:** a new lazy section `features/patterns/ChoosingSection.tsx`, appended after Kit. It shows Priority (`SimpleSelect`), Unit (`ComboboxSelect`, 14 synthetic units), Person (the directory behaviour on synthetic people), the verification code and a due date. 26 strings, with Arabic. The Primitives section loses its Select, Combobox, OTP and calendar demos and their 12 strings (Arabic removed too); its Popover demo now uses the kit's `ui/popover`.
- **Bundle** (production build, gzip level 9, entry script plus its modulepreloads in `dist/index.html`):
  - First route: 174.3 KB after merging T5 (T5 logged 177.3; budget 250). The kit pieces are their own chunks, loaded by the routes that use them: `select` 10.8 KB, `combobox` 13.3, `input-otp` 4.1, `date-picker` 2.5, and `date-picker-calendar` 22.7 (react-day-picker and two date-fns locales, on first open of a calendar).
  - With `InputOTP` static in `StepUpProvider` it was 182.5 KB, hence the lazy load.
- **Checks:**
  - `pnpm install --frozen-lockfile`, lint (no warnings), typecheck, Prettier, `pnpm i18n` and build: clean.
  - Vitest after merging master (T5): 671 tests. Two full runs on a loaded machine (other worktrees building) timed out in 17 and 26 files; every one of them passes when rerun alone. The six step-up tests now wait for the code field (`findByLabelText`), since step-up loads it lazily.
    - New `ui/choosing.test.tsx` (20). Select: arrows, type-ahead, Enter, Escape, `SimpleSelect` with a `Field` and axe, the "All" option. Combobox: the parts; `ComboboxSelect` filter, Enter, Escape, focus back, the empty text, Clear, no "Dismiss" and no `aria-hidden`. InputOTP: six boxes in two groups, autocomplete and inputmode on the first, paste, autofill into the first box, typing, one Tab stop, the error, left to right in Arabic. DatePicker: ISO shown day first, four typed forms, not a date, the calendar's keyboard and focus.
    - New `lib/day.test.ts` (4).
    - The picker tests in `org.test.tsx` (4): pause and one search, cancellation of a search typed past, the status lines, Clear, axe.
  - E2E against the e2e build on port 4271: smoke `primitives` and `patterns` 21/21, including the new Choosing test (light/dark × English/Arabic, with the CSP fixture and axe while each popup is open) and the phone bottom sheet. `visual` and `pseudo` with `--ignore-snapshots`: 100/100, density included (desktop: triggers 32, code boxes 36 × 40, the date field and its button 32; phones: triggers and code boxes 44, the date field 40 with 16 px text, calendar days 44). axe on the phone sheet runs after filtering: with the whole list open, the row cut off at the bottom of the scrolling list is a partly visible target that axe's `target-size` counts as too small.
  - The smoke journeys, the auth ones included (sign-in with a code, enrolment, step-up), need the local stack. `memo-local` was not running and was not started here, so CI runs them on the real stack.
- **For T6:**
  - Use `SimpleSelect` or `ComboboxSelect` with the `Field` render prop. `onValueChange` gives the value, not an event.
  - Unit tests: a Select or Combobox trigger is `getByRole('combobox', { name })`. Click it, then click `findByRole('option', { name })`. A Combobox's search field is `combobox` named by `searchLabel`.
  - E2E: `selectOption()` no longer works on these controls. Click the trigger, then the option. For the directory picker use `pickInDirectory`.
  - A `DatePicker` shows "9 Nov 2026", not the ISO value, so tests that read `toHaveValue('2026-11-09')` change (as `org.test` did).
  - `components/README.md` still names `ui/base/otp-field`; T7 rewrites it.

## 2026-11-29 — T2 (overlays and toasts)

- **`ui/dialog.tsx`** is Base UI now: `Dialog`, `AlertDialog` and `Sheet` keep their names and props (`open`, `onOpenChange`, `title`, `description`, `footer`, `label`, `className`), so the 58 files that use them did not change, except as listed below. New props:
  - `Dialog` `size`: `form` 460 px (the default; it was 512), `list` 560, `preview` 900 (Rules §6), `full` (the whole window at every width, for the paper and minutes viewers).
  - `Dialog` `side="start" | "end"`: a long form (Rules §11) is a side sheet on desktop (560 px, 900 with `size="preview"`) and a tall bottom sheet on phones.
  - `Sheet` `side`: `start` (the default, as before) and `end` follow the reading direction and are mapped to Base UI's physical sides; `left`, `right`, `top` and `bottom` stay physical.
- **Phones (below 640 px):** a `Dialog` (other than `size="full"`) and an `AlertDialog` render as a bottom Drawer (`ui/drawer.tsx`, moved from `ui/base/`) with a swipe handle, the title, a Close button and the footer stacked with the action first (`flex-col-reverse`: pages pass Cancel, then the action). An `AlertDialog` stays an `alertdialog`, starts on Cancel and ignores a press outside. The phone sheets are a lazy chunk (`ui/dialog-phone.tsx`) that a Dialog starts loading as it mounts on a phone. The switch is T5's `usePhone()` (`lib/use-media-query.ts`).
- **Kept behaviour:**
  - The Safari opener rule: the opener is recorded as the surface opens; a control inside a menu or a phone action sheet stands for that menu's button (`aria-controls`), since the item is gone by the time the dialog closes.
  - Focus goes back to the opener at once when the surface goes (closed or removed by the page), and Base UI is told not to move it again: Base UI moves focus a moment later, after the page's effects, and took focus away from pages that then put it on what they say ("Your update was posted.", the action and minutes pages). When the page has already moved focus out of the popup, it is left there.
  - `onOpenChange(false)` also runs when the page closes the dialog itself (`open` to false), once per close, as the `<dialog>` surfaces did; Base UI only reports the closes it makes.
  - `ModalLayer`: menus opened inside a Dialog, Sheet or bottom sheet portal into its popup, so they sit inside the modal. The popups have no `overflow` of their own (the body scrolls inside).
  - Destructive `AlertDialog`: Cancel has the initial focus (`initialFocus`).
- **Removed:** the native `<dialog>` code, the `html.modal-open` class and its CSS (Base UI locks scrolling through the element's style), the test-only `dialog-polyfill.ts`, and `ui/base/` `dialog`, `alert-dialog`, `sheet`, `dropdown-menu` and `toast` (`drawer` moved into the kit; T3's files stay).
- **`ui/dropdown-menu.tsx`** is Base UI's Menu with the Radix API our 13 pages use. **Decision: `asChild` kept** through a small adapter (the child element becomes Base UI's `render`), so no page changed; new code passes `render={<Button … />}` and T7 can drop `asChild`. Also kept: `onSelect` (runs on click, Enter or Space; `preventDefault()` keeps the menu open), radio items close the menu (Base UI keeps it open by default), `DropdownMenuLabel` is a plain heading (Base UI's group label needs a group), radio values are strings. An `id` on the trigger's element is passed to Base UI as the trigger's `id` (the agenda builder focuses row menus by id; without it Base UI lost its trigger).
  - **Menus are modal now** (Base UI's default; the Radix menus were non-modal for the CSP): the page does not scroll and a press outside only closes the menu. A non-modal Base UI menu leaves its focus guards (aria-hidden spans with `tabindex="0"`) beside the trigger, which axe reports as `aria-hidden-focus` in the browser.
  - Inside a modal, Base UI's dialog takes focus to its own popup a moment after a closing menu gave it back to its button; the menu takes it back to the button (a `focusin` listener for 400 ms after it closes), so Escape in a menu inside a dialog leaves focus on the menu's button (`primitives.spec`).
- **`ui/responsive-menu.tsx`** (`ResponsiveMenu`, `ResponsiveMenuItem`, `ResponsiveMenuSeparator`): a row's ⋯ icon button named by `label` ("Actions for …"); a DropdownMenu on desktop, on phones a bottom sheet titled with the label, one full-width button per action (the sheet closes before the action runs) and Close (CommitteePhone board, Rules §9). Adopted by the committee members' and history rows (`forums/MemberRow.tsx`); T6 adopts it in the other row menus.
- **`ui/toast.tsx`** is Base UI's Toast behind the same `useToast().show(message, tone)`; the 66 callers did not change and no message was rewritten. Six seconds, up to three at once, no close button, as before: Base UI's hides from assistive technology while staying in the tab order (axe `aria-hidden-focus` in the browser), and the `toast.close` string went. **Announced:** the toasts sit in one polite live region (`aria-live="polite"`, named "Messages"), which Base UI leaves readable while a modal hides the page, so a confirmation shown as a dialog closes is heard (unit test and `primitives.spec`). Two roles differ from Base UI's: the region is a `status` (our toasts' region always was; the e2e journeys find confirmations by `role=status`) and each toast a labelled `group`, not a non-modal `dialog` (without Base UI's `aria-modal`, not allowed on a group), so tests that check no dialog is left open after a save still pass. The region is as tall as the front toast, so it is visible while one shows.
- **Callers changed** (layout classes on `Dialog` that targeted the `<dialog>` element):
  - side sheets → `side="end"`: `forums/FormDialog` (`side`), `meetings/agenda/ItemSheet` (was 640 px, now 560), `meetings/declarations/MyDeclarationSheet`;
  - widths → `size`: `list` for `MemoAccess` (2), `WriteNoteDialog`, `EditMemoDialog`, `ItemQuorumDialog`, `WhatChanged`, `actions/officer/Frame` (wide); `preview` for `agenda/Preview`, `CompareVersions`, `FilePreviewDialog`; `full` for `PaperViewer` and `minutes/CopyViewer`;
  - `memo/ActionDialog`: its phone full-screen classes dropped (a decision is a bottom sheet on phones, Rules §6);
  - the two `FormDialog` copies (forums, org) stack their buttons action-first below 640 px (`max-sm:flex-col-reverse`); their buttons are inside the form, not in `footer`. T4's `ui/form-dialog` replaces both;
  - `search/SearchBox`: "/" no longer looks for `dialog[open]` but for an open kit modal (`data-slot` `dialog`, `alert-dialog`, `sheet`).
- **Tests changed:** `ui/dialog.test.tsx` adapted (no `open` attribute or `modal-open` class to check; focus waits for Base UI's next frame) and extended; `AppShell.test` (the sheet leaves the document when closed); the agenda builder's tests find menu items with `findByRole` (Base UI opens a menu on the next animation frame after the press, so a synchronous `getByRole` raced it); two meeting and minutes tests query the page with `hidden: true` while a dialog is open (Base UI hides the page from assistive technology, which the native `<dialog>` did not).
- **Gallery:** a lazy-loaded Overlays section after Kit and before T3's Choosing (the other sections keep their order; Choosing stays last because its phone spec scrolls to the end of the gallery): a 460 px form dialog, a 560 px dialog with a menu and T3's Combobox inside, a side-sheet form, a destructive confirmation, an end-side Sheet, a ⋯ row menu and the two toasts; 44 strings with Arabic. The Primitives section lost its dialog, alert dialog, sheet, drawer and toast demos (now in Overlays) and its menu is the kit's; 20 of its strings went. With T3 merged, `ui/base/` is gone (its last test file too).
- **T3's pickers inside the dialogs:** the Select, Combobox and Popover portal into `ModalLayer` as the menus do. `primitives.spec` opens the Combobox inside the 560 px dialog (it opens inside it, filters, chooses, and Escape closes the picker, not the dialog) and, at 390 px, inside the bottom sheet, where its own sheet is full width on the bottom of the screen above the dialog's.
- **Bundle** (production build, gzip level 9, the entry script and its modulepreloads in `dist/index.html`; measured the same way): **209.9 KB** with T3 and T5 merged (`master` 177.6 KB before them, 174.3 after T3's lazy InputOTP; budget 250). Base UI's Dialog, its focus manager and Toast are on the first route now (the shell's navigation Sheet, the step-up Dialog and the ToastProvider), in place of our small `<dialog>` and toast. The phone sheets are lazy (they saved 8 KB). T7's removal of Radix (still under `misc` Tabs) should give some back.
- **Checks:**
  - `pnpm install --frozen-lockfile`, lint (no warnings), typecheck, Prettier, `pnpm i18n`, build: clean.
  - Vitest: 689 tests. New or rewritten: `ui/dialog.test.tsx` (17: focus in, Tab and Shift+Tab kept inside, Escape and focus back, the Safari opener with a click that focuses nothing, a dialog removed by the page, a page that then focuses its message, the close notice, a menu inside, a dialog opened from a menu item by pointer and keyboard, sizes and the side sheet by direction, the phone bottom sheet with the action first and axe, the tall sheet, the full-screen viewer, the phone confirmation, destructive confirmations starting on Cancel, Sheet sides by direction), `ui/dropdown-menu.test.tsx` (`asChild`, keys, `onSelect`, `preventDefault`, radio items, link items, `ResponsiveMenu` on desktop and phone, a phone action opening a dialog), `ui/toast.test.tsx` (the live region, tones, readable behind a modal), and in `org.test.tsx` T3's Combobox inside the Move-unit dialog on desktop and phone. Full runs on a loaded machine (other worktrees building) had 6–13 timeouts in route-heavy files; each passed when rerun alone.
  - E2E against the e2e build on port 4261: smoke `primitives` and `patterns` 25/25 (the overlays in light and dark, English and Arabic, with the CSP fixture and axe; the 390 px bottom sheets with the action first); `visual` and `pseudo` with `--ignore-snapshots` 101/101, `density.spec` measuring the dialogs, the ⋯ menu and the bottom sheets' 44 px targets.
  - The smoke journeys need the local stack (compose project `memo-local`), which was not running; CI runs them on the real stack.
  - Seen, not changed: a destructive button's hover shade (`bg-destructive/90`) is under 4.5:1 with its white text; `primitives.spec` moves the pointer off it before axe. A kit token for T7.
- **For T3–T7:**
  - Base UI hides the page behind a modal from assistive technology: a test that queries the page while a dialog is open needs `hidden: true`; one that queries right after a close may need `findBy` (the popup leaves after its exit transition).
  - Base UI opens a menu on the frame after the press: find its items with `findByRole`.
  - jsdom's axe reports Base UI's focus guards (aria-hidden spans with `tabindex="0"`) as `aria-hidden-focus` while a non-modal menu is open; browsers' axe does not. Run axe before opening the menu in a unit test, and with it open in e2e.
  - T3: `ui/drawer.tsx` is the kit's now (the Combobox and directory picker on phones); `ui/base/drawer` is gone. Pickers inside a dialog should portal into `ModalLayer` as the menus do.
  - T4: put the form's buttons in the Dialog's `footer` (or a footer slot of `ui/form-dialog`) so phones stack them action-first; the forums `FormDialog` `side` maps to `side="end"`.
  - T6: move row ⋯ menus to `ResponsiveMenu`; dialogs whose buttons sit inside their body (not in `footer`) do not stack action-first on phones yet; `className` widths on `Dialog` should become `size`.
- **After the PR's first CI run** (the smoke journeys on the real stack, rerun locally against `pnpm dev`):
  - _The agenda item sheet's "Remove from the pack":_ focus did not reach "Papers in the order members see them." When the focused control inside a Base UI modal is removed (the paper's ⋯ button, with its row), Base UI puts focus on the modal's popup, where the native `<dialog>` left it on the body; the page's `focusWhenGone` only takes over when focus is lost, so it left it on the popup. `ui/modal-layer` now has `focusLost()` (the body, a removed element, or an open modal's own popup), used by the agenda's and the declarations' focus helpers. A Dialog whose opener has gone now leaves focus to the page (it gave it to Base UI's fallback, which moved it after the page). Menus also keep focus where an item's handler put it (Base UI's open menu took it back) or where the page put it as the menu closed, give it to the menu's button otherwise, and force nothing when the button has gone; unit tests on the page and inside a dialog.
  - _Minutes approval:_ a toast's title was an `h2` (Base UI's), so "The record" matched two headings; it is a `p` now, and no toast renders a heading (unit test).
  - _The workflow builder:_ not reproduced against the local stack in four runs (CI's step was "No problems found." after closing a step). Locally the journey failed earlier, in `e2e/picker.ts`: the search field of the picker chosen a moment before can still be leaving when the next picker opens, so the helper now fills the expanded one.
  - _Against the local stack_ (`pnpm dev`, the full profile): the three journeys pass (the builder in four runs). The whole smoke suite: 78 passed and 8 failed (action items, authority ×2, the committee cycle, the dashboard, the team inbox, the legacy import, attachment search). The same 8 fail with `master`'s build against the same stack, so they come from that stack's long-lived demo data, not from this branch; CI's fresh stack passed them.

## 2026-11-30 — T4 (forms)

- **`ui/form.tsx`** is the kit's form layer on TanStack Form (`@tanstack/react-form` 1.33.5, already a dependency), through its `createFormHook`:
  - `useAppForm({ defaultValues })`: the only option. It sets `revalidateLogic({ mode: 'submit', modeAfterSubmission: 'change' })` (design §4: check on submit, then on every change once submitted, so a message goes as soon as the field is fixed). The submit is not an option: FormDialog and FormPage hand theirs in through TanStack's `onSubmitMeta`.
  - Field parts, used as `<form.AppField name validators={{ onDynamic: required }}>{(field) => <field.TextField … />}</form.AppField>`: `TextField`, `TextareaField`, `SelectField` (`SimpleSelect`), `ComboboxField` (`ComboboxSelect`), `DateField` (`DatePicker`), `CheckboxField`, `CheckboxGroupField` (a `fieldset` of kit checkboxes, a `string[]`) and `CustomField` (the kit's `Field` with the field's error, for any other control: the directory `PeoplePicker`, a native select the sweep has not reached). Each takes `label`, `hint`, `required` (says so; the rule is the validator), `optionalLabel`, `className`. Choices are strings with `''` for none.
  - Validators `required` ("Required.": blank text, no choice, an empty list, an unticked box) and `between(min, max)` ("Between 5 and 480."). They return a message descriptor the parts translate, so they need no hook; a page's own validator returns its translated sentence.
  - `Refusal`: what a submit returns when the change was not made, a sentence or `{ fields, message }`. Field errors go under their fields (TanStack's `onServer` error, cleared when the field changes or on the next submit); a field the form does not have, and the sentence, go to the "Not done" alert (`FormRefusal`, the kit's destructive `Alert` titled "Not done", `role="alert"`). A thrown error goes through `problemMessage`, else `defaultRefusal`: an API problem's `errors` on their fields, anything else "That did not work. Try again."
  - Focus: after a submit that fails validation, or a refusal with field errors, focus goes to the first field with an error in the page's order. `Field` now marks its box `data-invalid`, and the control with `aria-invalid` in that box (else its first focusable one) takes focus, so the directory picker and checkbox groups work too.
- **`ui/form-dialog.tsx` (`FormDialog`)** replaced `features/forums/FormDialog.tsx` and the org copy in `features/org/OrgDialogs.tsx` (both deleted). Props: the forums copy's (`title`, `description`, `submitLabel`, `cancelLabel`, `secondary`, `side`, `destructive`, `large`, `onSubmit`, `onClose`, `children`) plus `form`, `problemMessage` (the org copy's), `saved` (the org copy's "Saved." toast and close) and `size` (`form` / `list`).
  - Without `form`, `onSubmit` gets `{}` and returns its refusal sentence, as before, so the 28 forums-copy callers (forums, meetings, minutes, resolutions, decisions) only changed their import. With `form`, the fields validate first and `onSubmit(value)` gets the values.
  - The buttons are now the Dialog's `footer` (36 px, or 44 with `large` through `size="room"`; on phones stacked action first, as T2 asked). **`Dialog` has a new `form` prop** (`ui/dialog-form.tsx`): the body and the footer are one `noValidate` `<form>`, so the footer's submit button submits it and Enter in a field does too, on desktop and in the phone bottom sheet.
  - The submit button is disabled only while the submit is on its way (no double submit), never for a mistake. The org copy disabled it until the form was valid and showed refusals as toasts; both are gone.
- **The org copy's 8 callers moved onto `form`:** `UnitFormDialog`, `MoveUnitDialog`, `DateDialog`, `PositionFormDialog` (the head flag is the kit checkbox now), `PickAndDateDialog` (the directory picker through `CustomField`; "From" is a `DateField`, which T3 listed as still native) in `OrgDialogs.tsx`, and in access the classification level, role (permissions as a `CheckboxGroupField`, at least one) and grant dialogs. The grant dialog keeps its two native selects inside `CustomField` for T6b; its "Where" reads the chosen role with `useSelector(form.store, …)`.
- **`page/FormPage.tsx`:** new `FormPage` (`form`, `onSubmit`, `submitLabel`, `problemMessage`, `actions`, `discard`, `guard`, `className`): a `noValidate` `<form>` with the same submit and refusal handling, the "Not done" alert above `FormActions` (actions, Discard, the submit button) and `UnsavedChangesGuard` while dirty. After a save the form starts again from the saved values (`form.reset(values)`). `FormGrid`, `FormActions`, `UnsavedBanner` and `UnsavedChangesGuard` are unchanged, so the pages that use them alone (Branding, Language, Security settings, Mail settings, New tenant, Tenant, Audit, the declarations register, the workflow definition) still build; they move onto `FormPage` with the sweep (T6b, T6c). `page/problem-details` stays for them.
- **Gallery:** the "Form page" section is a `FormPage` and the "Dialogs" section's Rename unit is a `FormDialog` (Name and Code required; code `TAKEN` is refused on the field, `LOCKED` for the whole form). No new section.
- **Strings:** `form.required`, `form.between`, `form.notDone`, `form.failed`, `form.cancel`, `form.discard`, `patterns.locked`, with Arabic; `patterns.simulate` reworded; `patterns.required` removed.
- **`components/README.md`:** "How to write a form" for the sweep.
- **Bundle** (production build, gzip level 9, the entry script and its modulepreloads in `dist/index.html`): **209.5 KB** (209.9 after T2; budget 250). Only the Dialog's few lines of `dialog-form` are on the first route; `ui/form` (TanStack Form and the field parts, 23.0 KB) loads with the routes that have a form, with the Select, Combobox and DatePicker chunks it imports.
- **Tests changed:** `org.test` finds the head-of-unit box by role (the kit checkbox's hidden input is labelled too); `replies.test`'s anchored refusal pattern starts with the alert's "Not done" title. FormDialog no longer needs a `ToastProvider` unless it is given `saved` (`attendance.test` renders the quorum override dialog without one).
- **Checks:**
  - `pnpm install --frozen-lockfile`, lint (no warnings), typecheck, Prettier, `pnpm i18n` and both builds: clean.
  - Vitest: new `ui/form-dialog.test.tsx` (13): two missing fields ("Required." under each, focus on the first, the button enabled, no alert, the message going as the field is fixed); Enter in a field submits through the footer's button; a server field error under its field with focus and the typed values kept, cleared on change; a refusal in the "Not done" alert (a sentence and a field the form lacks), values kept, axe; a thrown API problem on its field and anything else as "That did not work."; `problemMessage`; `saved`; the old props (children with their own state, a refusal sentence, `secondary`, `large` at 44 px); the phone bottom sheet with the action first; Select, Combobox, date, checkbox, checkbox group and `between` fields with focus on the first and axe; Arabic; `FormPage` (`noValidate`, "Required." and focus, a field refusal, the alert, Discard and the reset after a save). The affected areas (components, org, access, forums, meetings, minutes, resolutions, decisions, actions, patterns: 38 files, 404 tests) on a machine with three other worktrees building: the failures were route-level first renders timing out (a tab, heading or region not found after 5 s, a different set on each run, also with one worker), apart from the two real ones fixed above; CI runs them on a quiet machine.
  - E2E against the e2e build on port 4247 (the API proxied to a closed port: another worktree's backend held 8080 and answered 503, so every visit waited for the network): smoke `patterns` 9/9, including the two new tests (the form page: "Required." twice, focus on the first, the button enabled, the "Not done" alert, axe; the form dialog: "Required." twice and `aria-invalid`, focus, Enter submits, `TAKEN` under the field with focus and no alert, `LOCKED` in the alert with the values kept, success closes with the toast and focus back on the opener), and `primitives` 18/18 (three Kit variants timed out under load and passed alone); `visual` and `pseudo` with `--ignore-snapshots` 101/101. Baselines were not rendered (T7).
  - The journeys that use these dialogs (org, access, the committee and meeting ones) need the local stack. Its lock was held by T6a, whose stack was down but whose backend and dev servers still held ports 8080 and 5173, so they were not run here; CI runs them on its own stack.
  - *The agenda item sheet's "Remove from the pack":* focus did not reach "Papers in the order members see them." When the focused control inside a Base UI modal is removed (the paper's ⋯ button, with its row), Base UI puts focus on the modal's popup, where the native `<dialog>` left it on the body; the page's `focusWhenGone` only takes over when focus is lost, so it left it on the popup. `ui/modal-layer` now has `focusLost()` (the body, a removed element, or an open modal's own popup), used by the agenda's and the declarations' focus helpers. A Dialog whose opener has gone now leaves focus to the page (it gave it to Base UI's fallback, which moved it after the page). Menus also keep focus where an item's handler put it (Base UI's open menu took it back) or where the page put it as the menu closed, give it to the menu's button otherwise, and force nothing when the button has gone; unit tests on the page and inside a dialog.
  - *Minutes approval:* a toast's title was an `h2` (Base UI's), so "The record" matched two headings; it is a `p` now, and no toast renders a heading (unit test).
  - *The workflow builder:* not reproduced against the local stack in four runs (CI's step was "No problems found." after closing a step). Locally the journey failed earlier, in `e2e/picker.ts`: the search field of the picker chosen a moment before can still be leaving when the next picker opens, so the helper now fills the expanded one.
  - *Against the local stack* (`pnpm dev`, the full profile): the three journeys pass (the builder in four runs). The whole smoke suite: 78 passed and 8 failed (action items, authority ×2, the committee cycle, the dashboard, the team inbox, the legacy import, attachment search). The same 8 fail with `master`'s build against the same stack, so they come from that stack's long-lived demo data, not from this branch; CI's fresh stack passed them.

## 2026-11-30 — T6a (sweep: memos and everyday pages)
- **Area:** `features/` memo, inbox, search, dashboard, notifications, me, auth, org, health, home, and their journeys. Following T3's classification (design §5). No page in the area uses a native `<select>`, `type="date"`, a native checkbox, radio or switch, `form-controls`' `Select` or `Checkbox`, or hand-made tabs any more.
- **Selects:**
  - **`SimpleSelect`** for the fixed lists:
    - the dashboard's Period;
    - the team's Status;
    - the Inbox and search Sort;
    - the legacy Detail;
    - "When to send to {name}" per copy row.
  - **`ComboboxSelect`** for the organisation's data, each with a search label and an empty text ("Search units", "No units found." and so on, with Arabic):
    - dashboard Scope and Team;
    - "Send back to";
    - Who may approve's Role;
    - the two compared versions;
    - the legacy New classification;
    - the copy dialog's distribution list (chooses and adds; value stays empty);
    - an attachment's classification;
    - Memo type (the chooser's list form and the edit dialog);
    - Classification;
    - a CHOICE field with more than five choices (`clearable`, "Choose…" as the placeholder);
    - Currency.
  - **Radios** (2–4 choices kept in view) through a small `features/memo/ChoiceRadios.tsx` (a label that names the kit's `RadioGroup`, `inline` for a form row):
    - "Add a" in Who may approve and in distribution lists;
    - "How it relates" (memo links);
    - the route editor's Add, "The group decides when" and "Member is";
    - Email delivery's Encryption.
- **Other controls:**
  - **Dates on `DatePicker`:**
    - share Until;
    - the DATE field;
    - search From and To;
    - the legacy correction's date fields;
    - the assignment dialog's From (left by T3).
  - **Kit checkboxes, radios and the switch:**
    - the inbox row and "Select all shown" checkboxes (`indeterminate`);
    - search facets and the Origin radios;
    - notification preferences;
    - the follow switch and the email radios in Following;
    - MULTI_CHOICE and short CHOICE fields;
    - the memo type cards (`RadioGroup`; the card border follows `data-checked`);
    - "I have saved my recovery codes";
    - "Head of the unit".
  - **Tabs:**
    - The Inbox's tabs are the kit's underline Tabs with `activateOnFocus={false}`: each tab is an address, so the arrows move focus and Enter or Space opens the tab, rather than loading every list they pass.
    - Open tasks' Blocked / Overdue / Open buttons (`aria-pressed`) are segmented Tabs around the table.
  - **Menus and dialogs:**
    - The note's ⋯ menu (a hand-made popup) is `ResponsiveMenu`.
    - The delegation-of-authority preview and the distribution list dialog take `size="list"`.
    - The other dialogs already had their size from T2.
  - **Lists:**
    - Signed-in devices (My security) is a `DataTable` with phone roles. Device is the title, Sign out the actions, and the button is `sm`.
    - The notifications list's "Show older" and the search results' "Load more" now read **"Show more"** (Rules §7; Arabic "عرض المزيد"), as the Inbox already did.
    - Those lists, the Inbox cards and saved searches stay as they are. Their move to `DataTable` is the screen restructure in E04 and E06; their endpoints are cursor lists, so `useShowMore` fits them then.
  - **Heights:**
    - `min-h-11` is gone from the bulk bar's buttons, the Inbox tabs, the team filters, the memo type cards, the choice rows and the health rows.
    - The resolution link in the note sheet (a plain link, not a kit control) is `touch:min-h-11`.
- **Forms (second pass, after T4 merged in #283):**
  - **On `useAppForm` and `FormDialog`:**
    - Save search and Rename (`search/SaveSearchDialog` `NameDialog`; the name's own "Enter a name." is its validator, and the server's refusal shows at the field through `problemMessage`);
    - the two reassign dialogs (Inbox Team, Open tasks), with the directory picker through `CustomField`;
    - Share (its fields carry the API's names, `userId`, `reason` and `expiresAt`, so the server's field errors land under them);
    - the final record's "Make version n";
    - the legacy correction (the date fields are a `DateField`, the text fields a `TextField`; choosing the detail fills in its value through a field listener) and the reclassification (the next level up is chosen once the levels arrive).
  - **Step-up:**
    - It is a `FormDialog` in its own lazy file, `auth/StepUpDialog.tsx`, loaded at the first step-up, so the first route does not carry TanStack Form.
    - `StepUpProvider` now only holds the open state.
    - A wrong code shows "That did not match. Try again." under the field.
    - The Confirm button is no longer disabled while the field is empty; it says "Required.".
  - **`FormDialog` without `form`** (fields in the dialog's own state, as the README allows):
    - **The decision dialog** (`ActionDialog`; it keeps its own field errors and `destructive` for Reject and Discard).
    - **Edit:** `MemoFields` and `MetadataFields` are shared with the create page, a page form for E05.
    - **Write a note:** the note editor is not a form field.
    - In Write a note, "Share and mention" is the dialog's action now, instead of two buttons inside the body; editing the note clears it, so Post comes back. An empty note says "Write the note first." and a long one "The note is longer than 4,000 characters." in the "Not done" alert. Both have Arabic; until now the button was disabled for both.
    - These dialogs still send refusals that are not field errors to the page's `onProblem` toasts, as before; the decision dialogs on the engine are E05's.
  - **Email delivery** is a `FormPage`. Mail server, Port and Sender address are required. The save's refusal is the "Not done" alert; it used to be a toast. The page gains the kit's Discard button and the unsaved-changes guard. Test and "Use the platform's server" are `actions`.
  - The org dialogs came from T4 on `form`; the merge took T4's `OrgDialogs.tsx`, which already had this task's date and checkbox changes (`DateField`, `CheckboxField`).
  - **Left as `Dialog`:**
    - Copy to: a list editor, no fields.
    - The distribution list editor: its destructive "Switch off" sits at the start of the footer, which `FormDialog` has no place for; E07's admin kit.
    - The previews and read-only dialogs.
  - **Page forms left for their screen epics** (E05, E06): the create page, the links form, My security's password, the sign-in pages and the search filters.
- **Kit change (`ui/form.tsx`):** a submit now clears the server's field errors of the last try.
  - TanStack keeps an `onServer` error until the field changes, so a field without validators that the server had refused blocked every later submit. The legacy correction's value is such a field: its second try, with the step-up, never ran.
  - T4's notes already said they clear "on the next submit".
  - New `form-dialog.test` case.
- **Tests:**
  - **Unit tests:** dashboard, inbox, search, notifications, memo (create, access, documents, imported, memo) and org choose by clicking the trigger and then the option, as T3 said.
  - **The checkbox has a hidden input.** Base UI's checkbox renders a hidden `<input>` inside the wrapping label, so `getByLabelText` finds two elements. Tests use `getByRole('checkbox', { name })`, and `aria-disabled` instead of `toBeDisabled()` in jsdom.
  - **E2E helpers and specs:**
    - `e2e/memo-type.ts` opens the Memo type combobox.
    - `dashboard.spec` and `attachments.spec` choose by clicking.
    - `access-and-copies.spec` reads the Select's text with `toContainText`: Base UI's Select icon keeps a "▼" text node, which `toHaveText` sees; it is `aria-hidden`.
    - `auth.spec` and `platform.spec` tick the recovery-codes checkbox by role. `platform.spec` is T6b's file, but the admin enrols on this area's `EnrolMfaPage`.
- **Checks:**
  - lint (no warnings), typecheck, Prettier, `pnpm i18n` and the build: clean.
  - **Vitest:** the area's files pass (136 tests in 20 files). A full run on the loaded machine timed out on first renders in 7 files, and each passes when rerun with two workers.
  - **Journeys against the local stack** (`pnpm dev`, full profile; the e2e build on port 4291), 16 specs, 29 tests: 26 pass. The 8 that failed at first passed when rerun with two workers.
    - The first run at full parallelism lost 7 of them to "second step of user@demo.example failed": workers signed the same demo user in during one TOTP step. The eighth, `memo.spec`, ran out of its 30 s on the loaded machine.
    - Three fail on this stack's data, as the E02 T2 log found on `master` too, so they are left to CI's fresh stack:
      - `dashboard`: the head of credit's Scope offers only "Me";
      - `inbox-team`: no Team tab for the head of credit;
      - `search`: the attachment's words.
  - **`visual` and `pseudo`** with `--ignore-snapshots`: 101 passed.
    - They run against a preview whose `/api` goes nowhere (`MEMO_API_ORIGIN=http://127.0.0.1:9`).
    - With the local backend live behind the preview, every page's `networkidle` waited forever, and 80 failed in the same way on pages this task did not touch.
- **Bundle:** the entry script and its modulepreloads come to 210.0 KB gzip (209.9 after T2; budget 250).
- **Checks after the forms pass:**
  - lint, typecheck, Prettier, `pnpm i18n` and both builds: clean.
  - Vitest: 351 tests in 43 files pass (the area, plus access, imports, minutes, resolutions, forum types, platform, admin and `components`), at three workers.
  - Journeys against the local stack, at two workers (e2e build on port 4293): 26 of 29 pass. The same three fail on the stack's data as before: dashboard, inbox-team's Team tab and the attachment search.
  - `visual` and `pseudo` with `--ignore-snapshots`: 101 passed. Smoke `patterns` and `primitives`: 27 passed; three Kit variants timed out under load and passed when rerun with one worker.
  - **Bundle:** the entry script and its modulepreloads come to **188.7 KB** gzip (209.5 after T4). The step-up dialog (with the form layer it now uses) loads in its own chunk at the first step-up, which accounts for the drop.
- **For T7:**
  - The global search box's suggestion rows (`search/SearchBox`, `min-h-10`) are the shell's (E03).
  - The breadcrumbs on Organisation still come from `ui/misc`.
  - The kit Select's icon keeps Base UI's "▼" text node inside the chevron.
  - Base UI's hidden checkbox input makes `getByLabel` match twice.

## 2026-11-30 — T6b (sweep: administration and the console)

- **Area:** `features/` admin, access, memo-types, workflows (with the builder), imports, platform and terms, and `routes/platform/` (thin route files, nothing to change). No file in the area imports `form-controls` or `ui/misc`, or renders a native `<select>`, a date `<input>`, a native checkbox or radio, or a `min-h-10` / `min-h-11` override.
- **New:** `features/admin/RadioField.tsx`, the kit's RadioGroup with a visible label naming the group (`aria-labelledby`), a hint and an error (`aria-describedby`, `aria-invalid`) and one labelled radio per choice. A `Field` cannot name a group (`<label for>` names one control), so T3's "R" choices go through it. T6a and T6c may have their own; T7 can move one into the kit.
- **Selects** (T3's classification):
  - `SimpleSelect`: Language, Default language and Grammatical gender (Language and terms), Default language (new organisation), Type (memo type fields), Digits and year style (numbering), Level, Sheet and Result (dry run), the builder's Goes to, Levels up, Units above it, Comparison, the SLA unit and the two "Add a step" choices.
  - `ComboboxSelect`, each with a "Search …" field and a "No … found." line: Role, Where and Clearance (user detail), Version, Default classification, Workflow and Financial year starts in (memo types), Code, Time zone, Default classification and "Ours for {value}" (imports), Memo type, Version, Unit and Role (delegation of authority), and the builder's Unit, Role, Queue, Compared with, Attribute, Memo type (simulation, clearable), Sub-workflow, committee type, Leads to, If condition and Otherwise. An empty choice that meant something ("Whole organisation", "Lowest level", "Any memo type") stays an option with the value `''`; one that meant "nothing yet" is the placeholder.
  - `RadioField`: Who must use two-step sign-in, Approvers and Counted from (memo type settings), Start again at 1, Count and Give the number when (numbering), the import's source kind (was native radios), The day is (calendar), the DoA group's and the queue's "Add a", and the builder's Holds when, the yes/no value, the simulation's yes/no (with "Not set"), When it is late, Forwarding and Decided when.
- **Dates → `DatePicker`:** Audit From and To, the calendar's First and Last day (Last takes `min`), DoA Takes effect on (disabled outside a draft, where it was read-only), Substitutions From and Until.
- **Checkboxes** are the kit's (invite as administrator, role permissions, memo type and field settings, the mapping's Confirm, the calendar preview, DoA "Include the units below it", workflow definitions, migration, the builder's action, remark and SLA boxes); the builder's wait setting (`role="switch"` on a checkbox) is the kit's `Switch`. Base UI's controls are not form elements, so a disabled `<fieldset>` no longer disables them: read-only memo type tabs pass `disabled` to each control.
- **Tabs:** memo type, workflow definition and the dry run and mappings steps are on `ui/tabs` (underline); the dry run's and mappings' Radix `dir` workaround went (Base UI reads the direction).
- **Menus and dialogs:** the users' row ⋯ menu is a `ResponsiveMenu` (a bottom sheet on phones; desktop items are still `menuitem`s). The memo type field dialog is a side sheet (`side="end"`); the other dialogs in the area are short forms or confirmations and keep `form` (460 px).
- **Lists:** the dry run's problems and rows are `DataTable`s on `useShowMore` (50 / 25 a batch; they were pages of 100 under "Load more"), and the refused originals a `DataTable` whose Show more appears after "View all". Phone roles on each. `imports.loadMore` is gone.
- **Messages:** 52 new (search labels and empty lines; `builder.sim.unset` "Not set"), with Arabic; ids keep their files' prefixes, so the catalogue parts are unchanged.
- **Tests:**
  - Unit tests choose by clicking the trigger, then the option, and read DatePickers as "9 Nov 2026". New cases: the security radios (sends `admins`), Language and terms (both Selects, the gender Selects in Arabic), a calendar range by typed dates, a DoA rule's memo type, unit, subtree and role, the queue dialog's radios, all with axe.
  - The disabled Approve checkbox in the builder is `aria-disabled` (Base UI), not a disabled input.
  - E2E: `access`, `admin-console` (the audit date typed and shown day first; the security radio group), `builder` (a local `choose` helper; the memo type's Workflow combobox and Approvers radio), `legacy-import`, `memo-types` and `workflow` updated.
- **Bundle:** first route 210.2 KB gzip (209.9 after T2; budget 250); the area's kit pieces load with their routes.
- **Checks:** lint (no warnings), typecheck, Prettier, `pnpm i18n` and build clean. Vitest over the area: 26 files, 129 tests; `workflows.test.tsx`'s first test timed out under load (another builder's stack running) and passes when rerun.
- **Journeys:** the PR's CI run on a fresh stack (`ci` 46296275227): the whole smoke suite 84 passed, 2 skipped, none failed, the area's journeys (access, admin-console, authority, builder, legacy-import, memo-types, platform, templates, workflow) among them. The local stack was held by another builder for the whole first pass, so the local run comes with the forms pass.
- **Forms:** done in the second pass, after T4 (below).
- **Forms pass** (after T4, #283, merged into the branch):
  - **Dialogs on `ui/form-dialog`** with `useAppForm`: the user invitation (email, name, the administrator box; a taken email under its field), the access grant (Role and Where are `ComboboxField`s now, T4 had left them native), the role dialog (a side sheet for its permission list), the new memo type, its starting number, the memo type field (a side sheet; the key follows the label, and its format and uniqueness are the field's own validator), the import batch settings and the import reason, the queue (key format checked before sending), the substitution (both people through `CustomField` around the directory picker, From and Until as `DateField`s), the new workflow, and the workflow decision with its remark (required for Send back). Hand checks became `required` / `between` / a field's own rule; refusals that were toasts are in the dialog, under the field or in "Not done"; the "Required." strings each feature had (`users.required`, `imports.required`, `memoTypes.required`, `workflows.required`, `workflows.queues.required`, `workflows.substitutions.required`) went.
  - **Pages on `FormPage`:** Security settings (the number fields check their range with `between`; the server's refusal still goes under the field), Language and terms (both forms; a refused term still shows beside its name, as the table's cells have no visible labels, with "Check the highlighted fields." in the alert), Branding (the colours; the logo still saves as soon as it is uploaded or removed, outside the form), New organisation (the address is lower-cased as typed and checked on submit; Cancel is an action, no Discard and no unsaved-changes guard, since the page leaves on success) and the organisation's Rename and first administrator.
  - **`RadioFormField`** (`features/admin/RadioField.tsx`) is a `RadioField` as a kit form field; `RadioField`'s box is now a field box (`data-slot="field"`, `data-invalid`), so a form's focus-to-the-first-error lands on its chosen radio; the group no longer carries `aria-invalid` (its error is in its description).
  - **Left as they are, and why:**
    - Audit's filters: they apply as they change, with no submit, so they stay on `FormGrid` as a layout. A FormPage would add an Apply button.
    - The workflow definition page, the business calendar and delegation of authority: versioned editors (the builder with its toolbar; the week grid and special days; the rule editor and simulator) with no single submit. They use only `UnsavedBanner` / `UnsavedChangesGuard`; moving them is E07's versioned-editor shell.
    - The memo type tabs (settings, numbering, fields list): the same editor's tabs, saved by its toolbar.
    - The import start confirmation: a confirmation with no fields that already shows its refusal inside (the journeys use its test ids).
    - The operator sign-in and enrolment (`PlatformLoginPage`, `PlatformEnrolPage`): the sign-in flows, as `LoginPage` (T6a's area); they are `noValidate` with their own steps.
  - **Tests:** new cases for the invitation ("Required." twice, focus, the button enabled), the new organisation (four "Required.", focus, the address lower-cased and refused by format before sending, the server's refusal under the field and in the alert), the security range ("Between 5 and 480." before sending, then the server's message), the new memo type, the starting number, the queue and substitution dialogs, all with axe. The workflow decision's refusal is expected in the dialog now.
  - **Against the local stack** (`pnpm dev`, the full profile; the e2e build on port 4296; one worker, since the demo accounts' TOTP steps and sign-in rate limit were spent by the parallel run first tried): access, admin-console, auth, builder, memo-types, platform, templates and workflow pass, and authority's DoA page test. Authority's two memo journeys and the legacy import fail, as they do with `master`'s build on this stack's long-lived demo data (T2's entry); CI's fresh stack runs them.
    - The builder journey's `choose` helper now waits for one matching option: the list of a choice made a moment before can still be leaving with the same options in it (the same race T2 met in `e2e/picker.ts`).
    - The first, parallel attempt was stopped by sign-ins (TOTP "second step" and 429) after it had given the demo user the Auditor role; that grant was revoked by hand through the page, so the shared stack is as it was.

## 2026-11-30 — T6c (sweep: committees), first pass
- **Scope:** forums, forum-types, meetings (with agenda, attendance, declarations, page, replies), minutes, resolutions, decisions, decision-register, actions (with officer) and analytics, and their journeys. Forms stay hand-rolled until T4's `ui/form-dialog` lands (second pass); `features/forums/FormDialog.tsx` and its callers' imports are untouched.
- **After the sweep, in the area** (outside `FormDialog.tsx`): no `form-controls` import, no native `<select>`, no `type="date"`, no native checkbox or radio, no `ui/misc` Tabs. Every choice follows T3's classification above, with three changes the classification already asked for: the cover sheet's and the add-item dialog's Purpose and the committee type's Late papers are radios now.
- **Choosing:**
  - `SimpleSelect` for the fixed lists (roles, statuses, colours, owners, sort orders, periods, outcomes, states, kinds, digits and year styles, "Add a role…").
  - `ComboboxSelect` for the organisation's lists (committees, committee types, classifications, versions, meetings, sections, items, members, revisions, levels, years, workflows, months, attributes, decisions to ratify). Each has its own search label and empty text (67 new messages with Arabic). "All", "Any", "None" and "As the type says" stay `""` options, so the URL search params and the payloads are unchanged.
  - **The time-zone picker** (`meetings/TimeZonePicker`) is a `ComboboxSelect` with a search of its own (city, zone or long name; the organisation's zone first). Its search field is "Search time zones".
  - Every date field is a `DatePicker` (ISO values). "When was this item taken?" stays `type="time"`: the kit has no time field.
- **Checkboxes and radios:** the kit's. Radio sets are a `RadioGroup` named by their legend (`aria-labelledby`), so a group's role is `radiogroup`; where a fieldset is kept around it (the decision's per-member votes, the committee-type settings), `group` still names it too. Two things to know:
  - A native `<fieldset disabled>` does not disable Base UI's Checkbox or Radio (they are not form elements). The read-only committee-type tabs pass `disabled` to each kit control.
  - A disabled kit control is `aria-disabled="true"`, so `toBeDisabled()` does not see it; tests check the attribute.
  - Focus to the first error (`DecisionForm`, `ActionDialogs`, the officer `Frame`) now finds kit radios and comboboxes and skips Base UI's hidden inputs.
- **Tabs:** the committee, committee-type, meeting and agenda-item tabs are the kit's (underline); the meetings list's Upcoming / Past / Cancelled is segmented.
- **Menus:** the row ⋯ menus are `ResponsiveMenu` (agenda items and sections, agenda papers, the agenda template, a meeting's actions, attendance "More for …", invitations "Actions for …"). Menus with a word on their button (Triage …, Now: item n, the committee page's menu) stay DropdownMenus.
  - **Kit change:** `ResponsiveMenu` takes an `id` for its trigger, because the agenda builder puts focus back on a row's menu by id (`menuId`, `paperMenuId`). It is passed only when given: an explicit `id={undefined}` replaced the id Base UI gives its trigger, and focus no longer went back to ⋯ on Escape (the first CI run's `primitives.spec` overlays; unit test in `dropdown-menu.test`).
- **Dialogs:** `MyDeclarationSheet`'s buttons moved into the footer (action first on phones). The officer action form is a side sheet (`side="end"`); the memo link dialog is `size="list"`. The hand-rolled form dialogs keep their buttons inside the form until the second pass.
- **Lists:** `DataTable` with phone roles for the committee's meetings (Show more from its cursor; "Show earlier meetings" kept), the resolutions tab (Show more from its cursor) and the committee's action tracker (Show more from its cursor, 50 per batch; the totals and the key kept). Left as hand-written tables in `TableScroll`: attendance and invitations (rows are found by their row header, which `DataTable` has no column for), the analytics tables (figures, and the attendance page's own two sorts) and the outcomes editor (a settings grid). The decision register's card results and My actions keep their own Show more.
- **Heights (`min-h-11` and the rest):** Rules §11 keeps 44 px buttons on the meeting, minutes and attendance pages only.
  - `size="room"`: the meeting page and agenda view, the paper viewer and What changed, attendance and quorum, the member's declarations and the chair's rulings on the meeting page (`LateRequests`, `OfficerDeclarations`), replies, the decisions panel and form, the minutes cards, panels and dialogs, the actions shown on the meeting page (`MeetingActions`, the action taken report link), My meetings' Open the meeting, the agenda link.
  - Default size, overrides removed: forums, committee types, the agenda builder, triage, the officer's register and record sheets, invitations, resolutions, the decision register, analytics, the action pages and tracker, the minutes editor.
  - Inputs, selects, tabs, menu items, labels and rows lost theirs (the kit sizes them; `touch:` on phones). Links that need a phone target say `touch:min-h-11`.
  - Kept: Join the meeting (`min-h-12 text-lg`, E01), the reply choices' `BIG` (E01), the "Register of declarations" link (a link has no size), and `forums/FormDialog`'s `large` (T4).
- **E2E:** new helper `e2e/choose.ts` `chooseOption(trigger, option, search?)` (click the trigger, optionally search, click the option; a string is the whole name, `{ containing }` a part). It replaces `selectOption()` in `action-items` (Status), `committee-cycle` and `meeting-analytics` (the register's Committee), `meeting-agenda` (Section ×2) and `declarations` (Member and Item; its `optionLabel` helper went), and the time zone in `cycle.ts`. `action-items` and `committee-actions` find "How is it going?" as a `radiogroup`. Dates are still filled with ISO text (the DatePicker reads it on blur).
- **Kit fix: the DatePicker gives a whole typed day at once** (`ui/date-picker.tsx`). It read the text only on blur or Enter, so a day typed and sent with Enter, or left in the same moment as the next field changed (Playwright's `fill()` does both in one task), reached a form whose handler still held the older state: the meeting sheet said "Fill this in." under a typed Date (the first CI run's `meeting-agenda` and `committee-cycle`). The field still shows the day the organisation's way on blur or Enter, and text that is not a day still gives "". Unit test in `choosing.test` (fails without the fix).
- **Checks:**
  - lint (no warnings), typecheck, Prettier, `pnpm i18n` and the e2e build: clean. First route 209.7 KB gzip (209.9 after T2; budget 250).
  - Vitest: the area's and the kit's 394 tests in 34 files pass (two attendance tests timed out in the loaded full run and passed alone); CI's whole unit run passed.
  - E2E: the first CI run on the real stack had 78 passed and 6 failed: `primitives.spec` overlays ×4 (the `ResponsiveMenu` id) and `meeting-agenda` and `committee-cycle` (the DatePicker), both fixed above. The second run: 83 passed and 1 failed, `meeting-agenda`'s 400 % zoom check, which looked for the meetings table at 320 px; the list is cards there now (T5's phone mode), so it checks the card in the list named "Meetings of …". The local stack was not free during this pass (another builder's lock), so the area's journeys were not run locally.
- **For the second pass and T7:**
  - Forms: the area's hand-rolled forms (the dialogs on `FormDialog` today, the officer `Frame` dialogs, the decision form, the action dialogs, the committee-type tabs) move onto `ui/form-dialog` and `FormPage` after T4.
  - Kit: `ComboboxSelect` takes no ref (the declarations sheet focuses its trigger through a wrapper); `DataTable` has no row-header column (the attendance and invitations tables stay hand-written for it); a Base UI Checkbox or Radio ignores `<fieldset disabled>`, and a disabled one is `aria-disabled`; there is no time field ("When was this item taken?" is still `type="time"`). The DatePicker's Enter also submits the form it is in (as a native field did).

## 2026-11-30 — T6c, second pass (forms)
- **After T4 (#283), T6a (#282) and T6b (#280) merged.** The area's dialogs move onto `ui/form` (`useAppForm`, `form.AppField` and the field parts) in `FormDialog` with `form`, so the hand checks are validators with the same words, a missing field shows under itself with focus on the first one, and the server's field errors go under their fields (the rest in the "Not done" alert):
  - forums: New, Edit, Clone and Dissolve committee; Renew, Change role and End membership; the member sheet (person, position and alternate named as the server names them, so its errors land on them); triage; and the new committee type (`ForumTypesPage`, from a hand-made `Dialog`). `forums/shared.ts` `forumRefusal` maps the server's problems.
  - meetings: the meeting sheet (`ScheduleSheet`, with Save as draft as `secondary`), Edit, Reschedule, Cancel and Add a guest, on one `MeetingFormValues` (`form.ts`; `onMeetingFields` maps `startsAt`, `endsAt`, `timeZone` and `userId` to the form's fields; `MeetingFields`' parts take `{ form }`); the agenda builder's Move to section and position, Section and Add item; the chair's agreement and answer; Publish; paper rename and access.
  - attendance, declarations and replies: Record, Ruling (both kinds) and Withdraw, Declare, the member's withdraw, Quorum override, Entry and Correct, Record a reply, Apologies, Resend. `declarations/fields.tsx` has the room-sized `RadioField`, `NoteField` and `LineField`.
  - minutes, resolutions and decisions: Circulate, On behalf, the reasons, Deadline, Ask (the directory picker and chips in a `CustomField`, items as a `CheckboxGroupField`), Copy for, Decline, Propose, Suggest, the resolution starting number, and the consent items' time.
  - actions: the owner's update, new date, change of date, done and verify; Raise a follow-up memo; the officer's ten dialogs; the action form (on `useAppForm` and `useFormSubmit` in a `Dialog` with `form`, not `FormDialog`, so Enter and the first button still save a draft and Save and send stays the filled button). `officer/Frame`'s `OfficerFrame` is gone; `send.ts` is `useActionSend`.
- **The declarations register is a `FormPage`** (`role="search"`, named "Filters", Discard and the leave guard off). Its filters now apply with a **Search** button, as the decision register's do (a `FormPage` submits), instead of as they change; `forumId` in the address, Show more and export are unchanged. New message `declarations.register.search`, with Arabic.
- **Left hand-written, `noValidate`:** `decisions/DecisionForm` (about a thousand lines inline in the meeting, with conditions, per-person records, the quorum override, the step-up and its own focus to the first error, driven by four journeys); the agenda item sheet's Details and Access tabs and the builder's start chooser; the committee-type tabs (one settings object with Save, review and publish: `FormPage`'s Discard, reset and guard would change that flow); `officer/CloseAgreed` (a form in the page whose button counts the ticks); the filter forms `decision-register/SearchForm` and `analytics/PeriodPicker` (as T6a's search filters); the export dialog (a download). Field-less confirmations stay `FormDialog` without `form`.
- **Radio sets in forms** are four local shapes: `declarations/fields.tsx` `RadioField` (room size), the officer `ChoiceGroup` (with slots before and after), fieldsets with a `RadioGroup` in `form.Field` (minutes) and a `RadioGroup` inside `form.AppField` (forums, meetings). They were written before T6b's `features/admin/RadioField.tsx` `RadioFormField` merged; T7 should fold them into the kit's one radio field part (with a room size).
- **Visible differences** (same words): checks show under their fields, not in the alert; refusals are the kit's "Not done" alert (`officer.test` finds the sentence inside it); the minutes and action dialogs' text fields lose their 16 px text, because `TextField` and `TextareaField` style the field's box, not the control; the record reply's note is the plain textarea; the resend choices stack.
- **Kit gaps for T7:** `ComboboxField` reads `''` as nothing chosen, so an "In general" or "All" option cannot show as chosen ("Which part?" uses `CustomField` with `ComboboxSelect`); `SelectField`, `ComboboxField`, `TextField` and `TextareaField` have no room size; no time field.
- **Checks:**
  - lint (no warnings), typecheck, Prettier, `pnpm i18n` and the e2e build: clean. First route 188.7 KB gzip with T6a and T6b merged (budget 250).
  - Vitest: the slices' tests pass (forums and committee types 42, meetings 13 and agenda 33, attendance, declarations, page and replies with decisions 92, minutes, resolutions, decisions, register and analytics 69, actions 69); new cases for New committee (five "Required.", focus on Type, a code refusal under Code), the resolution number and the minutes suggestion.
  - E2E against the local stack (`pnpm dev`, full profile; e2e build on port 4296): the area's 12 journeys and `primitives`: 34 passed, 2 failed on the stack's long-lived demo data, both on master's list: `action-items` (the tracker has no Rupsha Steel action on this stack) and `committee-cycle` at step 11 (this stack's Chief Financial Officer is held by someone not cleared for the action's level, which the action form now says under "Who"). Every process started for the run was stopped and the lock released.
- **After the PR's CI run on the forms pass** (85 passed, 1 failed): `action-items` ran axe while the Status list was still leaving (its exit transition keeps the page behind it hidden, so axe saw `aria-hidden-focus` on the page and an unnamed listbox). `chooseOption` now returns once the trigger is closed and no list is visible. (A Select keeps its list in the page, hidden, after it closes, so it waits for no visible `listbox`, not for the element to leave; checked on the gallery's Priority.) The journeys name a Combobox's trigger exactly ("Member", "Item", "Committee"), because its popup's search field ("Search members") also matches a part of the name while it is open.

## 2026-11-30 — T7 (close)

- **Removed:**
  - `radix-ui` (1.8.1) from `web/package.json` and the lockfile; nothing under `@radix-ui/*` is left. `docs/dependencies.md` drops its row (the Base UI row says when it went).
  - `ui/form-controls.tsx`: its last 15 importers (auth, me, memo, org, search, the gallery) import `ui/input` and `ui/textarea`; its test case went with it.
  - `ui/misc.tsx`: the Radix Tabs (the gallery's detail tabs, its last user, are the kit's Tabs) and the Skeleton re-export (`page/States` imports `ui/skeleton`). Its `Breadcrumbs` moved to `ui/breadcrumbs.tsx`. E03 T1 (#284, merged into this branch) took the shell's trail away, so its one user is the **Organisation unit path**, which is not dead (the unit's place in the tree, a link per parent unit) and stays. Whether that path keeps the component or becomes the screen's own is for the screen epic that redoes Organisation.
  - `page/problem-details.ts` (`applyFieldErrors`, `isProblemDetails`) and its test: nothing imported them since T4 and the sweep (refusals go through `ui/form`'s `Refusal`).
  - `asChild` on `Button`, `DropdownMenuTrigger` and `DropdownMenuItem`. A codemod (TypeScript's parser, run once) moved the 55 uses in 40 files to Base UI's `render`: `<Button variant="outline" render={<Link to="…" />}>Open</Button>`, `<DropdownMenuTrigger render={<Button … />}>…</DropdownMenuTrigger>`. A `render` element with its own content and no Button children keeps it (`<Button render={open} />`, a unit test).
  - The old toast: already replaced in place by T2 (`ui/toast.tsx` is Base UI's behind `useToast()`); nothing was left to remove.
  - Three local radio parts, folded into the kit (below): `features/admin/RadioField.tsx`, `features/memo/ChoiceRadios.tsx` and `features/actions/officer/Frame.tsx` (`ChoiceGroup`, `Choice`); the `RadioField` in `meetings/declarations/fields.tsx` (its `NoteField` and `LineField` stay).
  - One Arabic string no English message had (`meetings.agendaLater`).
- **The kit's radio field** (`ui/radio-field.tsx` `RadioField`; `field.RadioField` in `ui/form`): a group named by its visible label (`aria-labelledby`) or by `aria-label` when the dialog's title asks the question, a hint and an error describing it, `optionalLabel`, `inline`, `look="boxed"` (the officer's bordered choices), `size="room"`, `before` / `after` slots (the officer's due date opens a date field under its choice), `describedBy`, a `detail` line per choice and class names for the list, items, radios and label. It is a field box (`data-slot="field"`, `data-invalid`); with an error the radios carry `aria-invalid`, and focus to the first error now picks the invalid radio that is the group's Tab stop (`focusFirstError`). In a form `''` is none chosen, unless `''` is an option. Moved onto it:
  - T6b's admin `RadioField` and `RadioFormField` (imports, memo types' numbering and settings, the business calendar, delegation of authority, queues, the builder's conditions, simulation, SLA and step details; Security settings);
  - T6a's `ChoiceRadios` (Who may approve, distribution lists, memo links, the route editor; Email delivery);
  - T6c's room-sized declarations `RadioField` (attendance entries, declare, record, ruling, apologies, record a reply, resend), as `field.RadioField size="room"`;
  - the officer `ChoiceGroup` (the owner's update, the officer's dialogs, the action form's due date and priority);
  - the minutes' two fieldsets (how they agreed, whose copy), now `field.RadioField`s with the same group names;
  - the bare RadioGroups in forms: forums (member dialogs, the member sheet, triage), the meeting's mode and kind, the agenda list's where, what to add and purpose, the chair's agreement (a plain `RadioField` over a boolean) and the new committee type's "Start from" (`''` is now a real option, not a stand-in value).
  - **Left as RadioGroups**, as they are not a label and 2–4 choices: the export dialog (each choice has an icon and its own hint), the officer's owner picker (the radios and the directory picker share one fieldset and one error), the decision form and the agenda item sheet (hand-written forms for E09), the committee-type settings tabs (E09, with E07's editor shell), the memo type cards, CHOICE fields in memo metadata, the search facets, Following and the gallery's raw parts.
- **Kit gaps closed:**
  - **Room size for fields:** `Field size="room"` (and every form part's `size`), or a `FieldSizeContext` of `room`, which a `large` FormDialog provides to everything inside it. The label is 16 px; hint and error 14 px; the kit's controls inside (Input, Select and Combobox triggers, the date and time fields) take 16 px text and 44 px through `group-data-[size=room]/field:` classes; a Textarea takes the text only (its height is its rows). The minutes and action dialogs (`large`) have their 16 px text back. `TextField` and `TextareaField` take `controlClassName` for the control (`className` stays on the field's box).
  - **A time field:** `ui/time-input.tsx` `TimeInput` and `field.TimeField`. The value is `HH:mm` on a 24-hour clock; typing is read as people write times (`14:30`, `9:05`, `9.05`, `0930`, `9`, `2:30 pm`, Arabic digits, ص / م), given at once when whole and shown as `HH:mm` on blur or Enter; other text stays, gives `''` and says "Not a time. Type it like 14:30." It is a text field (`inputmode="numeric"`, `dir="ltr"`), not `type="time"`, whose look differs by browser and which shows a 12-hour clock to some English browsers. Every `type="time"` moved onto it: "When was this item taken?" (the decision form and the consent dialog), the attendance entry's time, the meeting's From and To, the business calendar's periods and special days.
  - **`ComboboxField` and "All":** an `''` option shows as chosen, as `SelectField` already did (`ComboboxSelect` itself already treated `''` as a value). `field.RadioField` does the same.
  - **`ComboboxSelect`** takes a `ref` (the trigger) and `dir` (on the chosen value, the options and the search field; the popup's layout still follows the page). The import's code filter and the meeting's time zone take `dir="auto"`: codes and zone names read left to right on an Arabic page while "Any code" and Arabic zone names keep theirs.
  - **The Select icon** is Base UI's `Select.Icon` around an `aria-hidden` chevron, so the trigger's text is the value only (Base UI's "▼" text node is gone; a unit test).
  - **`DataTable` row headers:** a column with `rowHeader: true` renders its cells as `<th scope="row">` (`ui/table` `TableRowHead`), so screen readers say the row's name with each cell and tests find rows by `rowheader`. Small, so it is in; the attendance and invitations tables, which stayed hand-written for want of it (T6c), move onto `DataTable` with their screens in E09.
- **Contrast** (WCAG 1.4.3, the ADR-0072 tokens; ratios computed from the token values):
  - The destructive button's hover was `bg-destructive/90`: lighter on the light page, 4.30:1 under white. It is a new token, `--destructive-hover` `#b91c1c` (the danger text red), in light and dark: 6.47:1 under white (the fill `#dc2626` is 4.83:1). `primitives.spec` now hovers the red button and runs axe, where T2 moved the pointer away.
  - `ui/table.tsx`'s selected row was `--active` (`#ebebeb`): muted text 4.34:1. It is `--hover` at 60 %, as `DataTable` had: muted text 4.79:1 in light and 6.91:1 in dark (on the dark card); a hovered row's `--hover` is 4.54:1 and 6.63:1.
- **Lint guards** (`eslint.config.js`, `no-restricted-imports` and `no-restricted-syntax`; no exceptions, tests included):
  - no import of `radix-ui`, `@radix-ui/*`, `@/components/ui/base` or `ui/base/*`, `@/components/ui/form-controls`, `@/components/ui/misc` or `@/components/page/problem-details`;
  - no `<select>` element; no `<input>` or `<Input>` of `type` `date`, `datetime-local`, `month` or `week`; no `type="time"` (beyond design §7, now that the kit has a time field);
  - no `<form>` without `noValidate`: four were left (the users' search, the note editor's link field, the global search box, a Button unit test) and have it now;
  - no `asChild` attribute.
  - Each rule was checked against a scratch file with every forbidden form (9 errors), then the file removed.
- **Lazy loading the Dialog and Toast code:** measured and skipped. A source-map attribution of the first route (the production build's entry and modulepreloads, each file's bytes scaled by its gzip ratio) finds no Base UI Dialog on it: the shell, with its navigation sheet, and the step-up dialog (lazy since T6a) load after it. Base UI comes to about 17 KB gzip of the 189, of which the toast is at most about 10 KB (`@base-ui/react/toast` 4.7, `ui/toast` 0.9, and its portal's floating-ui code, about 4–6, shared with any later popup). Loading the toasts later would need a queue in front of `useToast()` and a live region that exists before the first message, or the first confirmation might not be heard; for about 5 % of the first route, with 61 KB of the budget left, it is not worth it. E03 T1 (#284) reworks the shell, so the first route is worth measuring again there.
- **Gallery:** the Kit section's radio group is a `RadioField` with a hint (the same names, so `primitives.spec` and `density.spec` are unchanged); the Choosing section shows the time field ("Starts at", with its value). Three strings, with Arabic. New kit strings `timeInput.placeholder` and `timeInput.notATime`, with Arabic.
- **`components/README.md`** is rewritten for the kit as it is: where components come from (the CLI in a scratch copy, how a shadcn file is adapted), what the lint guards forbid, a table of every `ui/` part with its API notes, the `page/` parts, the forms guide (with the time and radio fields, `size`, `controlClassName`, `dir`) and the testing notes the sweep collected.
- **Bundle** (production build, gzip level 9, the entry script and its modulepreloads in `dist/index.html`): **188.7 KB**, as after T6a–T6c (budget 250). Radix was only under the gallery's and pages' tabs, none of them on the first route, so its removal changes no first-route byte.
- **Checks:**
  - lint (no warnings), typecheck, Prettier, `pnpm i18n` and both builds: clean.
  - Vitest: 736 tests in 89 files pass in one full run at four workers. New `ui/kit-close.test.tsx` (13): the radio field's name, description, `aria-invalid`, arrows and axe; `aria-label`, room and boxed; `field.RadioField` and `field.TimeField` in a FormDialog ("Required." under each, focus to the group, the values sent) and a `large` dialog's room size; the time parser's forms and refusals; the time field's typing, blur, "Not a time…" and axe, and a value from outside; the room size on a Field; the Select icon without text; `ComboboxSelect`'s "All", `ref` and `dir`; `ComboboxField`'s "All"; `DataTable` row headers; the destructive hover class. The radio move needed no change to the existing unit tests.
  - E2E against the e2e build with no backend (port 4297, `/api` to a closed port): `visual` and `pseudo` with `--ignore-snapshots` 101/101 (density included); smoke `primitives` and `patterns` 27/27.
- **Visual baselines:** re-rendered after E03 T1 (#284) merged into the branch, so they show its frame (the sidebar and top bar). The repo's path (`web/e2e/README.md`): the e2e build (built into a scratch folder, previewed with `/api` to a closed port, as the visual specs mock the API) and the Playwright image `mcr.microsoft.com/playwright:v1.64.0-noble` with `--update-snapshots=all`, through a copy of `update-visual-baselines.sh` that writes the images to a separate mount (the script's in-place delete half-fails on the Windows mount). 100 tests passed and all 108 images were rewritten; none was added or removed. Checked by eye: the action page, the gallery's form page in Arabic and the phone decision sheet.
- **Journeys:**
  - **CI** on the PR (#285, run 46322072831, a fresh stack): every job green, the whole smoke suite included.
  - **Against the local stack** (`pnpm dev`, the full profile; the e2e build, two workers, on a machine also rendering baselines and linting): 75 passed and 13 failed. Eight are the stack's long-lived demo data, as on `master` since T2: action items, authority ×2, the committee cycle, the dashboard, the team inbox, the legacy import and the attachment search. The other five were rerun one at a time: the meeting page and two workflow tests passed; the minutes approval and the workflow journey fail with `master`'s build on the same stack too; the final record fails with `master`'s build too once the stack's Tika is unreachable (renditions retry as `UNREACHABLE` in the backend's log); `memo.spec`'s journey ran out of its 30 s twice, each time at a different step while waiting for the backend (a pending approve, a draft page still loading), and passed with `master`'s build in between. CI's fresh stack passed all of them. Every process started for the run was stopped, the stack is down and the lock released.
