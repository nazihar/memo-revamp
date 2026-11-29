# Building screens (Phase 1a E01)

Every screen is built from these parts; the patterns gallery (`/patterns`, development and e2e builds only) shows each one
with synthetic data. Design: `docs/plan/phase-1a-minimum-core/epic-01-app-frame/design.md`.

- **Frame:** routes render inside `AppShell`. Add a screen to the menu in `src/app/navigation.ts` (`enabled: true` when its
  epic ships) and give its route a breadcrumb with `staticData: { crumb: messages.x }`.
- **Page header:** `page/PageHeader` (one h1, description, actions).
- **Lists:** `page/DataTable` with `DataTableColumn<T>` columns, server-side sorting (`sorting` / `onSortingChange`), optional
  selection (`rowLabel`), cursor pagination (`paging`: Previous/Next only) and the `state` prop for loading and errors.
  A hand-written `<table>` goes in `page/TableScroll` (a positioned scroll box): a wide table scrolls inside it, and an
  `sr-only` caption or header stays inside it instead of widening the page at 320 px (WCAG 1.4.10; a unit test checks).
- **Forms:** TanStack Form + `ui/field` (`Field` wires label, hint and error); `page/FormPage` for `FormGrid`, `FormActions`,
  `UnsavedBanner` and `UnsavedChangesGuard`; map server Problem Details with `page/problem-details` `applyFieldErrors`.
- **Trees:** `page/TreePanel` (WAI-ARIA tree keyboard pattern).
- **Modals and popups:** the redesign's components are shadcn on Base UI (ADR-0071), from the shadcn CLI
  (`web/components.json`) into `ui/base/` until E02 moves them into `ui/`. The app root renders
  `<CSPProvider disableStyleElements>`, so Base UI renders no `<style>`; the rules it would inject are at the end of
  `styles/index.css`. Base UI hides the page behind a modal and traps focus; its tooltips are visual only (never put
  information in one that the trigger's name lacks). Use Base UI's OTP field (`ui/base/otp-field`), not shadcn's
  `input-otp`, and a Combobox with its search field in the popup: both others fail the CSP or axe (ADR-0071).
  Never use Radix modal primitives or anything that injects `<style>`: the CSP blocks it and the e2e CSP fixture fails.
  Until E02 replaces them, screens still use `ui/dialog` (`Dialog`, `AlertDialog`, `Sheet`) on the native
  `<dialog>` element (ADR-0021). The patterns gallery's Primitives section opens every Base UI surface (e2e
  `primitives.spec`).
- **Feedback:** `useToast()` for short confirmations; errors belong on the fields or in `ErrorState`.
- **Rules:** every string through react-intl (with Arabic in `ar.json`); logical CSS properties only (RTL); status always as
  text + icon (`Badge`).
- **Density (ADR-0072, Rules §4):** `Button` sizes `default` 32 px, `sm` 28 px (tables, footers, row menus), `lg` 36 px
  (Approve/Return/Reject and dialog buttons; a `Dialog` footer gives its buttons `lg`), `icon` 32 px, `icon-sm` 28 px,
  `room` 44 px with 16 px text (the main actions on the meeting, minutes and attendance pages, Rules §11). Inputs,
  selects and textareas 32 px; tabs 36 px; checkboxes a 16 px box inside a label or 24 px of space. On phones and touch
  screens the `touch:` variant (index.css: below 640 px or a coarse pointer) makes every button, tab and menu item at
  least 44 × 44 px and inputs 40 px with 16 px text; a new tappable element says `touch:min-h-11` in its own classes.
  Don't set heights on a page (`min-h-10`, `min-h-11`): pick the size.
