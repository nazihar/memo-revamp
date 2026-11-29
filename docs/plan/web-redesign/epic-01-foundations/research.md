# E01 Foundations — research

> Answers R1–R4 of the redesign overview (`../overview.md §6`). Versions come from the npm registry and the projects' own pages, accessed 2026-11-29. Nothing here is taken from memory.

## R1 — shadcn under `style-src 'self'`

### The problem is Radix, not shadcn
Our CSP (`web/security-headers.json`) is `style-src 'self'`: no `<style>` element and no `style="…"` attribute in markup. Changing an element's style object from script (CSSOM) is allowed.

- **Radix Select** (`@radix-ui/react-select`, the copy in our lockfile) wraps its content in `RemoveScroll` from `react-remove-scroll` every time it opens (`dist/index.mjs`, the `SelectContent.RemoveScroll` slot). `react-remove-scroll-bar` injects a `<style>` element for the scroll lock, so the CSP blocks it and the e2e CSP fixture fails.
- **Radix Popover** does the same only when `modal` is set; our menus are non-modal (Phase 0, ADR-0021).
- **Radix Dialog**, and so shadcn's Radix Dialog, Sheet and AlertDialog, and vaul's Drawer on top of it: the same `RemoveScroll`, plus `aria-hidden` on the app root, which axe reported as `aria-hidden-focus`. These are the two reasons for ADR-0021.

### Base UI
`@base-ui/react` 1.9.0 (MIT, released 2026-10-09) and its `@base-ui/utils` 0.5.0. Read in the package source:

- **Scroll lock** (`@base-ui/utils/useScrollLock`) sets `overflow` and `scrollbar-gutter` through `element.style`. That is CSSOM, which `style-src 'self'` allows. No `<style>` element.
- **Two components render a `<style>` element:** Select (`SelectPopup`, `SelectList`) and ScrollArea (`ScrollAreaRoot`, `ScrollAreaViewport`). Each renders one rule that hides native scrollbars (`utils/styles.mjs`, class `base-ui-disable-scrollbar`).
- **`CSPProvider`** (`@base-ui/react/csp-provider`) takes `nonce` or `disableStyleElements`. With `disableStyleElements`, Base UI renders no `<style>` elements, and the components use the class; we put the class's two rules in our own stylesheet.
- **Background of a modal:** Base UI marks the outside of a modal popup through `floating-ui-react/utils/markOthers` (with `aria-hidden` or `inert`). Whether axe reports `aria-hidden-focus` on it is not known from reading; **the T1 spike checks it**.

### shadcn on Base UI
- **Base UI has been shadcn's default since July 2026** ("July 2026 — Base UI as the Default", `ui.shadcn.com/docs/changelog`). `shadcn init` chooses Base UI; `-b radix` keeps Radix. Radix is not deprecated, both libraries are updated, and a project can mix them while it moves.
- **Drawer on Base UI** is built on Base UI's own drawer, not vaul ("The drawer component now uses Base UI instead of Vaul", `docs/components/base/drawer`). vaul's last release is 1.1.2 (2024-12-14).
- **Toast on Base UI** is Base UI Toast, not Sonner (`docs/components/base/toast`). Sonner 2.0.8 is not needed.
- **Other components on the boards:**
  - Combobox and Command: Base UI has Combobox and Autocomplete; cmdk 1.1.1 is shadcn's Command.
  - Input OTP: Base UI has `otp-field`; input-otp 1.5.0 is shadcn's Radix-era component.
  - Calendar and Date Picker: react-day-picker 10.0.2.

  The spike records which of these the Base UI registry installs.
- **CLI:** `shadcn` 4.23.1 (MIT, 2026-11-25).
  - `components.json` keys: `style`, `tailwind.css`, `tailwind.baseColor` (`neutral`), `tailwind.cssVariables`, `aliases.*`, `rsc`, `tsx`.
  - `tailwind.config` stays empty for Tailwind 4, which we run (4.3.3).
  - `style` and `baseColor` cannot change after `init`.

### Options for the component library
1. **shadcn on Base UI with `CSPProvider disableStyleElements`.** One library for every component, modals included, and the CSP unchanged. Open: the modal background against axe (spike).
2. **shadcn on Radix for non-modal parts, our `<dialog>` surfaces for modals, and a Popover listbox for Select.** Proven today, but we keep three to five components of our own and Select has to be hand-built, which the Rules forbid ("never hand-build on Radix or Base UI when shadcn has it").
3. **A style nonce.** Rejected by ADR-0021: nonce plumbing in nginx, Vite and customer proxies.

**Chosen by the owner (overview §11 Q3): option 1**, with option 2's `<dialog>` surface as the fallback for any modal component that fails the spike.

### T1 spike results (2026-11-29)
Measured on the e2e build (`vite build --mode e2e`, with the real CSP from `security-headers.json`) in Chromium (Playwright 1.64) with axe-core 4.14 and the WCAG 2.2 AA tags, and in jsdom for the component tests. The spec is `web/e2e/smoke/primitives.spec.ts`; the components are in `web/src/components/ui/base/`; the component tests are `base-ui.test.tsx` there.

**What the CLI installed.** `pnpm dlx shadcn@4.23.1 add dialog alert-dialog sheet drawer select combobox popover dropdown-menu tooltip toast input-otp calendar scroll-area` (style `base-nova`) wrote those files plus `button`, `input`, `textarea` and `input-group` (their dependencies), and added to `package.json`:

| Package | Version (pinned) | Licence | Kept? |
|---|---|---|---|
| `@base-ui/react` | 1.9.0 | MIT | Yes. Brings `@base-ui/utils` 0.5.0 and `reselect` 5.3.0 (MIT); `@floating-ui/*` and `use-sync-external-store` were already in the lockfile through Radix |
| `react-day-picker` | 10.0.2 | MIT | Yes (Calendar). Brings `@date-fns/tz` 1.5.0 (MIT) |
| `date-fns` | 4.4.0 | MIT | Yes (Calendar's peer; its locales give the Arabic calendar) |
| `input-otp` | 1.5.0 | MIT | **No: fails the CSP** (below) |
| `cn` | 0.5.2 | MIT | **No:** the CLI imports `cn` from this new pre-1.0 package (`init` also rewrites `lib/utils.ts` to re-export it). The files import our own `cn` from `@/lib/utils` (clsx + tailwind-merge) instead |

Neither cmdk, vaul, Sonner nor any Radix package came in: Base UI's Combobox, Drawer and Toast replace them.

**Results per surface** (each opened and closed in turn, in light and dark, English and Arabic):

| Surface | CSP | axe (serious or critical) | Keyboard and focus |
|---|---|---|---|
| Dialog | No violation | None | Focus moves in; Tab and Shift+Tab stay inside; Escape closes; focus returns to the trigger |
| AlertDialog (destructive) | No violation | None | As Dialog; starts on Cancel (first in the DOM), never on the action |
| Sheet | No violation | None | As Dialog |
| Drawer | No violation | None | As Dialog; on a 390 px phone it sits on the bottom edge |
| Popover | No violation | None | Escape closes, focus returns |
| DropdownMenu | No violation | None | Arrow keys, Escape, focus returns |
| Tooltip | No violation | None | Opens on keyboard focus and on hover. **Visual only:** Base UI gives the popup no `role="tooltip"` and the trigger no `aria-describedby`, so a tooltip must never carry information that the trigger's name lacks |
| Toast | No violation | None | Announced through the viewport, `role="region"` with `aria-live="polite"` (named from our catalogue; Base UI's own name is English). Each toast is `role="dialog"` (`alertdialog` at high priority, with a `role="alert"` copy) and its title is an `<h2>`. The close button is `aria-hidden` until the toasts are expanded or it has focus |
| Select | No violation with `CSPProvider disableStyleElements` (its `<style>` is the scrollbar rule, now in `index.css`) | None | Arrow keys, type-ahead, Enter chooses, Escape closes without choosing, focus returns |
| Combobox, search field in the popup (shadcn's "Combobox in Popup") | No violation | None | Typing filters, arrow keys, Enter chooses, Escape closes, focus returns to the trigger |
| Combobox, search field on the page (shadcn's default) | No violation | **Fails: `aria-hidden-focus`** | While the list is open, Base UI puts `aria-hidden` on everything outside the field's path (`FloatingFocusManager`, "untrapped typeable combobox"), and that content stays tabbable. No prop turns it off in 1.9.0 |
| Input OTP (shadcn's, on `input-otp` 1.5.0) | **Fails:** appends `<style id="input-otp-style">` to `<head>` and inserts rules into it; `style-src-elem` blocks it | — | — |
| OTP field (Base UI `OTPField`, out of preview since 1.6.0) | No violation | None | One input per character, roving focus; the first takes the field's label (`aria-labelledby` must be passed to it as well), the others are "Character n of 6" |
| Calendar (react-day-picker in a Popover) | No violation | None | Grid; Arabic month and day names with `date-fns`'s `ar`, `dir="rtl"` |
| ScrollArea | No violation with `disableStyleElements` | None | Its viewport takes `tabindex="0"` when it overflows |

Base UI's other inline styles go through React's `style` prop (CSSOM), which `style-src 'self'` allows: the dialog's `--nested-dialogs`, the drawer's swipe variables, the toast's offsets, the body's `overflow: hidden` scroll lock. None was reported.

**The page behind a modal (the second reason for ADR-0021).** Base UI does not mark `#root` itself. `FloatingFocusManager` walks from `<body>` towards the elements it keeps (the popup's portal and the trigger's path) and puts `aria-hidden="true"` on every sibling along the way: here the shell's container (66 focusable elements) and our closed native `<dialog>`s. It also adds a `data-base-ui-inert` marker to `#root` and the other portals (not the `inert` attribute). Chromium's accessibility tree then shows only the dialog's own controls. axe reports `aria-hidden-focus` on those containers as **incomplete** ("needs review", check `focusable-modal-open`), not as a violation, because it detects an open modal. So **no `aria-hidden-focus` violation** for Dialog, AlertDialog, Sheet or Drawer, and the fixture (serious and critical violations only) passes. The same downgrade applies while a toast (a `role="dialog"`) is on screen, which could hide a real finding: worth knowing when reading axe results with a toast open.

**Focus containment is asynchronous.** Base UI's focus guards send focus back inside on the next animation frame (`enqueueFocus`). Two Tab presses within one frame, which only automation produces, can pass a guard and reach the page; 16 ms apart, focus never left in the probe runs (8 presses on each of the four modals, both themes). The e2e spec waits for focus to settle after each key. The native `<dialog>` has no such window.

**Fallbacks.** No modal surface needs our native `<dialog>` fallback. Two components need a decision instead:
- **Input OTP:** Base UI's `OTPField` with shadcn's look (`components/ui/base/otp-field.tsx`), not shadcn's `input-otp` component.
- **Combobox:** the search field in the popup, not on the page, until Base UI stops hiding the page for an untrapped typeable combobox. The Rules' "Combobox for long or growing lists" is unaffected; the field moves into the list's popup (on phones it is in the Drawer anyway).

**Other findings for E02.**
- `components.json` has `"rtl": true`, so the CLI writes logical classes with `rtl:` fixes. Sheet's `side` is physical (`left`/`right`): a sheet at the inline end takes `side={rtl ? 'left' : 'right'}`.
- Base UI reads the direction from `DirectionProvider`, not from `<html dir>`; `LocaleProvider` now provides it.
- Base UI has an English string we cannot replace: the Combobox's visually hidden "Dismiss" button (screen readers only). The toast region's "Notifications" can be replaced, and is.
- The CLI's Base UI files also need what `shadcn/tailwind.css` defines: the `data-horizontal`/`data-vertical` variants and the `no-scrollbar` utility, copied to the end of `index.css` so the CLI package is not a dependency. Tailwind's own `data-open`, `data-closed` and `data-disabled` variants already match Base UI's attributes.
- `SelectValue` shows an item's label only when `Select` gets `items`; the trigger's text also holds Base UI's hidden "▼" inside the aria-hidden chevron.

## R2 — Fonts
- **Geist and Geist Mono** are under the SIL Open Font License 1.1. Self-hosting packages:
  - `@fontsource-variable/geist` 5.3.0 and `@fontsource-variable/geist-mono` 5.3.0 (OFL-1.1, 2026-07-19);
  - Vercel's own `geist` 1.9.2 is meant for Next.js.
- **Geist has no Arabic.** The package's subsets are Latin, Latin Extended, Cyrillic, Cyrillic Extended and Vietnamese.
- **Arabic pairing:** keep `@fontsource/ibm-plex-sans-arabic` 5.3.0, already self-hosted, tested in the e2e Arabic runs and designed as a sans-serif companion. Noto Sans Arabic would add a new font with no gain.
- **One variable file per subset** replaces three static Plex weights. With `unicode-range`, only the subsets the page uses are downloaded.
- The CSP's `font-src 'self'` is met because the files are bundled.

## R3 — shadcn CLI with Tailwind 4 and React 19
- The CLI writes components into `aliases.ui` (`@/components/ui`) and the theme into `tailwind.css`. Our `src/styles/tokens.css` and `index.css` keep the tokens; T1 checks that `init` can be pointed at them without overwriting them, or else runs in a scratch copy and the result is merged by hand.
- Files we own today (`button.tsx`, `badge.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `field.tsx`, `form-controls.tsx`, `misc.tsx`, `toast.tsx`) are replaced component by component in E02. A file the CLI writes is ours to edit afterwards (shadcn's model), and it carries a one-line comment naming its source.
- **T1 (2026-11-29):** `init` (`-b base -p nova --rtl`) would have rewritten `index.css` (shadcn's own neutral `:root` and `.dark` blocks, `@import "shadcn/tailwind.css"`, which makes the CLI a runtime dependency, and Geist) and `lib/utils.ts` (to re-export the `cn` package). It ran in a scratch copy only, and `web/components.json` was written by hand from its output: style `base-nova`, `baseColor` neutral, `cssVariables`, `rtl`, `iconLibrary` lucide. The CLI needs `compilerOptions.paths` in the root `tsconfig.json` (it does not follow project references), now added. `add` writes no CSS and leaves `lib/utils.ts` alone, so it ran in `web/` directly. `aliases.ui` is `@/components/ui/base` for now, so the CLI's `button`, `input` and `textarea` do not overwrite ours; E02 points it back at `@/components/ui` as it replaces each of our files. The generated files are reformatted by Prettier, take `cn` from `@/lib/utils`, have their English strings moved to the catalogue (close buttons, the toast region, the Combobox's icon buttons) and carry a first-line comment naming the CLI command. ESLint's fast-refresh rule is off for that folder, because shadcn exports variants and hooks beside the components.

## R4 — The bundle
- **NFR P5:** first-route JS ≤ 250 KB gzip. Lighthouse counted about 242 KB after #144, and #266 brought the build to about 199 KB measured without a backend.
- **Base UI against Radix:** Base UI is tree-shaken per component. Radix stays until E02's sweep removes its last use, so the two sit side by side for a while.
- **T1 measures the first route** with the spike's components and the fonts, and records the figure here. The admin and committee kits load with their routes (code-split), as today.
- **After T2 and T3** (2026-11-29, measured as gzip of the entry script and its modulepreloads in `dist/index.html`): 168.8 KB, unchanged from before (tokens and fonts are CSS). The main stylesheet went from 12.19 to 11.50 KB gzip, and the build ships 17 font files instead of 60.
- **After T1** (2026-11-29, `pnpm --filter web build` on `master` with T2 and T3, and on the T1 branch merged with it):
  - Entry script and its modulepreloads in `dist/index.html`, gzip level 9: **168.8 KB before, 169.1 KB after**.
  - Everything the first route (`/`) downloads in Chromium against `vite preview` with no backend (the #266 method): **198.4 KB before, 199.4 KB after**, within the 250 KB budget. The extra kilobyte is `CSPProvider` and `DirectionProvider` at the root; no Base UI component loads on the first route.
  - The patterns gallery's chunk (development and e2e builds only), which loads all thirteen surfaces, grows from 18.0 to 143.6 KB gzip; by source size it is mostly `@base-ui/react` (with floating-ui), then react-day-picker and date-fns. E02 measures per component as pages take them: Select and Combobox will be on most routes and should land in a shared chunk; Calendar only where a date is picked.
- **At T5** (2026-11-29, `pnpm --filter web build` with T1–T5): entry script and modulepreloads **169.3 KB** gzip (level 9), within the 250 KB budget; the main stylesheet 20.7 KB gzip (11.7 at T4; T1's merge brought the `ui/base` files' Tailwind classes and Base UI's rules). Nightly Lighthouse re-checks it on `master`.
