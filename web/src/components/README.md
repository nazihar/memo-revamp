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
  text + icon (`Badge`); controls 40 px, icon buttons 44 px.
