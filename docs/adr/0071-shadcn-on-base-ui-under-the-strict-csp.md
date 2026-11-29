---
status: proposed
date: 2026-11-29
deciders: product owner (chose Base UI, 2026-11-29), agent
---

# 0071 — shadcn/ui on Base UI under the strict CSP

## Context and problem statement
The web redesign (`docs/design/web-ui`, `docs/plan/web-redesign/overview.md`) builds every control from shadcn/ui. Our CSP is `style-src 'self'` (ADR-0021). The Radix primitives shadcn used until mid-2026 lock scrolling by injecting a `<style>` element (Select always; Dialog, Sheet, AlertDialog and vaul's Drawer when open), which the CSP blocks, and Radix modals put `aria-hidden` on the app root. ADR-0021 therefore built our modals on the native `<dialog>`. Base UI is now shadcn's default library. Research: `docs/plan/web-redesign/epic-01-foundations/research.md §R1`.

## Decision drivers
- One static CSP for every install (ADR-0021).
- The design rules: use the shadcn component, never hand-build a control on Radix or Base UI.
- Accessible modals: focus contained and returned, Escape, an inert background, no `aria-hidden-focus`.
- Few moving parts for on-prem.

## Considered options
1. shadcn on Base UI, with `CSPProvider disableStyleElements`
2. shadcn on Radix for non-modal parts, our `<dialog>` surfaces for modals, a hand-built Select
3. A per-request style nonce

## Decision outcome
Chosen option: **1**, chosen by the owner on 2026-11-29. Base UI locks scrolling through the element's style object (CSSOM, allowed by `style-src`). Its only `<style>` elements, one scrollbar rule each in Select and ScrollArea, are turned off by `CSPProvider disableStyleElements`, and that rule goes in our stylesheet. shadcn's Base UI components, Drawer and Toast included, need neither vaul nor Sonner.

- The app root is wrapped in `<CSPProvider disableStyleElements>`.
- Components come from the shadcn CLI (`components.json`, Base UI) into `src/components/ui`; a generated file is ours to adjust.
- **Fallback:** a modal surface that fails the confirmation below stays on our native `<dialog>` with shadcn's look and props. ADR-0021 still applies to it.
- Radix stays only until E02's sweep removes its last use.

### Consequences
- Good: one primitive library; the CSP unchanged; Select, Combobox, Drawer and Toast from shadcn instead of our own.
- Bad: two primitive libraries side by side during E02; Base UI's modal background behaviour must be proven, not assumed.
- Follow-ups: the T1 spike's results amend this ADR, and the status moves to accepted. `web/src/components/README.md` changes its modal rule.

### Confirmation
- The e2e CSP-violation fixture is green on a patterns page that opens every Base UI surface: dialog, alert dialog, sheet, drawer, select, combobox, popover, menu, tooltip, toast and OTP field.
- axe shows zero serious or critical violations with each surface open, including `aria-hidden-focus`, in light and dark, LTR and RTL.
- Component tests: focus moves in and back, Escape closes, and the background cannot be reached by Tab.

## Pros and cons of the options
### 1. Base UI
- Good: no injected styles once `disableStyleElements` is set; it is shadcn's default, so new components arrive for it first.
- Bad: newer than Radix (1.x since 2025); the modal background must be checked.
### 2. Radix with our `<dialog>`
- Good: proven in the app since Phase 1a.
- Bad: keeps three to five components of our own; Select hand-built, against the design rules.
### 3. Nonce
- Bad: nonce plumbing in nginx, Vite and every customer's proxy (rejected in ADR-0021).

## More information
- Base UI CSP provider: https://base-ui.com/react/utils/csp-provider (accessed 2026-11-29)
- shadcn changelog, "July 2026 — Base UI as the Default": https://ui.shadcn.com/docs/changelog (accessed 2026-11-29)
- shadcn Base UI Drawer and Toast: https://ui.shadcn.com/docs/components/base/drawer, https://ui.shadcn.com/docs/components/base/toast (accessed 2026-11-29)
- Package source read: `@base-ui/react` 1.9.0, `@base-ui/utils` 0.5.0 (npm, 2026-11-29)
- Amends ADR-0021.
