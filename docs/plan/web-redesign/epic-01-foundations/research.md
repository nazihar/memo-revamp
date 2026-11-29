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

## R4 — The bundle
- **NFR P5:** first-route JS ≤ 250 KB gzip. Lighthouse counted about 242 KB after #144, and #266 brought the build to about 199 KB measured without a backend.
- **Base UI against Radix:** Base UI is tree-shaken per component. Radix stays until E02's sweep removes its last use, so the two sit side by side for a while.
- **T1 measures the first route** with the spike's components and the fonts, and records the figure here. The admin and committee kits load with their routes (code-split), as today.
- **After T2 and T3** (2026-11-29, measured as gzip of the entry script and its modulepreloads in `dist/index.html`): 168.8 KB, unchanged from before (tokens and fonts are CSS). The main stylesheet went from 12.19 to 11.50 KB gzip, and the build ships 17 font files instead of 60.
