# E02 The component kit and the sweep — log

## 2026-11-29 — Plan
- E01 is built (T1–T4 merged in #271, #273 and #274; T5 closing). Per the owner's rule of 2026-11-29, E02's plan rides in its first build PR (T1).
- Counted in `web/src` to size the sweep:

  | What | Files |
  |---|---|
  | Our `<dialog>` surfaces | 58 |
  | `form-controls` | 137 (`<Select` in 81) |
  | `useToast` | 66 |
  | `DataTable` | 29 |
  | `PeoplePicker` | 30 |
  | `FormDialog` (two copies) | 36 |
  | `type="date"` | 22 |
  | Radix DropdownMenu | 13 |
  | Tabs | 12 |
  | TanStack Form `useForm` | 2 |

- No research or ADR of its own: the component decisions are ADR-0071 and ADR-0072, proven by E01's spike. The two replacements the spike named, InputOTP on `OTPField` and the Combobox with its field in the popup, are T3.

## 2026-11-29 — T1 (the kit's base)
- **`components.json`:** `aliases.ui` is `@/components/ui` again, so `shadcn add` writes into the kit. Run it in a scratch copy, not in `web/` (it would overwrite our files of the same name; see "For T2–T5").
- **The live kit** (`web/src/components/ui/`), each file headed with the `shadcn@4.23.1 add …` it came from:

  | File | What | API notes |
  |---|---|---|
  | `button.tsx` | shadcn's Base UI Button merged with ours | Our variants (`default`, `outline`, `ghost`, `destructive`, `link`), sizes (`sm` 28, `default` 32, `lg` 36, `icon` 32, `icon-sm` 28, `room` 44), `touch:` minimums and `ButtonSizeContext`, all unchanged. Base UI's `Button` underneath. Radix `Slot` is gone (below) |
  | `input.tsx`, `textarea.tsx` | shadcn's look at our density | The native elements (below) |
  | `label.tsx`, `field.tsx` | shadcn's Label; `Field` keeps its API (`label`, `hint`, `error`, `required`, `optionalLabel`, the render-prop wiring) and now renders the Label | — |
  | `checkbox.tsx`, `switch.tsx`, `radio-group.tsx` | Base UI's | `checked` / `onCheckedChange(checked)`; `value` / `onValueChange(value)` on the group |
  | `badge.tsx` | `Badge` with the Rules' tones `neutral`, `warn`, `ok`, `danger`, `overdue` (solid red), `muted`; `StatusPill` (the action status pill, icon and word: `red`, `amber`, `green`, `blue`, `grey`, `draft` dashed) | `tone` stays the prop name (62 files pass it); `icon` replaces or (`null`) drops the tone's icon |
  | `card.tsx`, `alert.tsx`, `skeleton.tsx`, `separator.tsx`, `table.tsx` | shadcn's, on our tokens and radii | `Alert` is `role="alert"` unless told otherwise; `CardTitle` is an `h3` (`as` for another level); `Table` sits in `TableScroll` |
  | `tabs.tsx` | Base UI Tabs with `look="underline" \| "segmented" \| "pills"` on `TabsList` | `activateOnFocus` on by default, as the Radix tabs were |
  | `tooltip.tsx`, `scroll-area.tsx` | E01's, moved from `ui/base/` | — |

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
