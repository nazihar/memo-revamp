---
status: accepted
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

### Amendment after the T1 spike (2026-11-29)
The spike (`docs/plan/web-redesign/epic-01-foundations/research.md §R1`, "T1 spike results") confirmed the decision for every modal surface: Dialog, AlertDialog, Sheet and Drawer pass the CSP fixture and axe in light and dark, English and Arabic, with focus contained and returned. Base UI hides the page behind a modal with `aria-hidden` on the containers outside the popup; axe treats that as "needs review" while a modal is open, so there is no `aria-hidden-focus` violation. **No modal needs the native `<dialog>` fallback.** Two shadcn components fail and are replaced, not by `<dialog>`:
- **Input OTP** (`input-otp` 1.5.0) appends a `<style>` element that the CSP blocks. **Fallback:** Base UI's `OTPField` with shadcn's look (`components/ui/base/otp-field.tsx`); `input-otp` is not a dependency.
- **Combobox with its search field on the page** (shadcn's default) fails axe `aria-hidden-focus`: while the list is open, Base UI hides the rest of the page but leaves it tabbable. **Fallback:** the search field inside the popup (shadcn's "Combobox in Popup"), which passes. Revisit when Base UI changes how it hides the page for a typeable combobox.
- Also recorded: Base UI's Tooltip is visual only (no `role="tooltip"`, no `aria-describedby`), so tooltips never carry information the trigger's name lacks; Base UI's focus guards return focus on the next animation frame.

The status stayed **proposed** after the spike, pending these two replacements. **Accepted at E01 T5 (2026-11-29):** the decision itself is settled and proven; the two replacements are E02 tasks (Consequences, follow-ups).

### Consequences
- Good: one primitive library; the CSP unchanged; Select, Combobox, Drawer and Toast from shadcn instead of our own.
- Bad: two primitive libraries side by side during E02; Base UI's modal background behaviour must be proven, not assumed.
- Follow-ups (E02): **InputOTP on Base UI's `OTPField`** with shadcn's look (from `ui/base/otp-field.tsx`), replacing the sign-in, enrolment and step-up code fields; **the Combobox with its search field in the popup** for every searchable picker. E02 also moves `aliases.ui` in `components.json` back to `@/components/ui` as it replaces our own files, and removes Radix with its last use. `web/src/components/README.md` has the modal rule (rewritten at E01 T5).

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
