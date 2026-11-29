# Building screens

Every screen is built from these parts; the patterns gallery (`/patterns`, development and e2e builds only) shows each one
with synthetic data. The look is the web redesign's (`docs/design/web-ui`, the Rules board): shadcn/ui on Base UI
(ADR-0071), the neutral tokens, Geist and compact density (ADR-0072).

## Where components come from

- **shadcn on Base UI.** Add a component with the shadcn CLI, run by hand in `web/` (`shadcn@4.23.1 add <name>`; never
  `init`, which rewrites `index.css` and `lib/utils.ts`). It is not a build step. `components.json` sets style
  `base-nova`, Base UI, neutral, CSS variables and `rtl`. The file is ours once added: keep its first-line comment
  naming the command, review it like code, and give it the `touch:` sizes below.
- **`ui/base/` for now.** `aliases.ui` points at `@/components/ui/base` until E02, so new files land there and no current
  screen changes. E02 replaces our own `ui/` files one by one, then moves `aliases.ui` back to `@/components/ui`.
- **Our own, until E02 replaces their uses:** `ui/dialog` (`Dialog`, `AlertDialog`, `Sheet` on the native `<dialog>`,
  ADR-0021), `ui/form-controls` (native `Input`, `Textarea`, `Select`, `Checkbox`), `ui/toast`, `ui/badge`, `ui/field`,
  and the Radix-based tabs (`ui/misc`), `ui/dropdown-menu` and `Button`'s `Slot`. Radix goes with its last use in E02.
- **Not allowed:** `input-otp` (it appends a `<style>`): use Base UI's OTP field (`ui/base/otp-field`). A Combobox with
  its search field on the page (fails axe `aria-hidden-focus`): put the field in the popup. Radix modal primitives,
  vaul, Sonner or anything else that injects `<style>`. A new package needs an exact pin and a row in
  `docs/dependencies.md`.

## The CSP

The CSP is `style-src 'self'` with no nonce (ADR-0021). The app root renders `<CSPProvider disableStyleElements>`
(`main.tsx`), so Base UI renders no `<style>`; the rules it would inject are at the end of `styles/index.css`. Base UI
locks scrolling through the element's style object, which the CSP allows. Every e2e test fails on a CSP violation, and
the gallery's Primitives section opens every Base UI surface under it (`e2e/smoke/primitives.spec.ts`).

## Building blocks

- **Frame:** routes render inside `AppShell`. Add a screen to the menu in `src/app/navigation.ts` (`enabled: true` when its
  epic ships) and give its route a breadcrumb with `staticData: { crumb: messages.x }`.
- **Page header:** `page/PageHeader` (one h1, description, actions).
- **Lists:** `page/DataTable` with `DataTableColumn<T>` columns, server-side sorting, optional selection (`rowLabel`),
  cursor pagination (`paging`) and the `state` prop for loading and errors. A hand-written `<table>` goes in
  `page/TableScroll`, so a wide table scrolls inside it at 320 px (WCAG 1.4.10; a unit test checks).
- **Forms:** TanStack Form + `ui/field` (`Field` wires label, hint and error); `page/FormPage` for `FormGrid`,
  `FormActions`, `UnsavedBanner` and `UnsavedChangesGuard`; map server Problem Details with `page/problem-details`.
- **Trees:** `page/TreePanel` (WAI-ARIA tree keyboard pattern).
- **Modals and popups:** Base UI hides the page behind a modal, traps focus and returns it. Its tooltips are visual only:
  never put information in one that the trigger's name lacks. `Sheet`'s `side` is physical, so pass `left` in
  right-to-left.
- **Feedback:** `useToast()` for short confirmations; errors belong on the fields or in `ErrorState`.

## Tokens, fonts and density (ADR-0072)

- **Colours** only through the tokens in `styles/tokens.css` (the shadcn names plus `--hover`, `--chip`, `--text-1..3`,
  `--info-*`, `--series-*`), never a hex value in a component. `text-destructive` is the status red for text,
  `bg-destructive` the fill. Status is always text + icon (`Badge`). A tenant colour replaces `--primary` only at 4.5:1
  with its text (`lib/contrast`, `BrandingApplier`).
- **Fonts:** Geist for Latin, Geist Mono (`font-mono`) for references, hashes and codes, IBM Plex Sans Arabic under
  `:lang(ar)`; all served from the app's origin.
- **Sizes:** `Button` `default` 32 px, `sm` 28 (tables, footers, row menus), `lg` 36 (Approve/Return/Reject, dialogs),
  `icon` 32, `icon-sm` 28, `room` 44 with 16 px text (the main actions on the meeting, minutes and attendance pages).
  A Button with no `size` takes its surface's (`ButtonSizeContext`, `ui/button-size`): a `Dialog` footer gives `lg`.
  Inputs, selects and textareas 32 px; tabs 36; menu items 32; a checkbox is a 16 px box inside a label or 24 px of space.
- **Phones and touch screens:** the `touch:` variant (`index.css`: below 640 px or a coarse pointer) makes every button,
  tab and menu item at least 44 × 44 px and inputs 40 px with 16 px text. A new tappable element says `touch:min-h-11`
  in its own classes; `e2e/visual/density.spec.ts` checks the gallery at 390 px. Don't set heights on a page
  (`min-h-10`, `min-h-11`): pick the size.

## Rules

- Every string through react-intl, with Arabic in `ar.json` (`pnpm i18n`; the `pseudo` e2e project fails on any text that
  is not externalised).
- Logical CSS properties only (`ms-`, `pe-`, `start-`, `text-start`), so right-to-left works.
- Every e2e visit runs axe (WCAG 2.2 AA) in light and dark; component tests check focus for anything modal.
