# E01 Foundations — log

## 2026-11-29 — Plan
- The redesign plan was approved (`../overview.md §11`). The gate is delegated, so this plan goes straight to build.
- Research R1–R4: Radix's scroll lock injects `<style>` (blocked by our CSP); Base UI's does not. Base UI's only `<style>` elements are turned off by `CSPProvider`. shadcn has defaulted to Base UI since July 2026, and its Base UI Drawer and Toast need neither vaul nor Sonner. Geist has no Arabic glyphs, so IBM Plex Sans Arabic is kept.
- ADR-0071 (shadcn on Base UI under the strict CSP) and ADR-0072 (tokens, Geist, density) are proposed. T1 confirms ADR-0071; T5 accepts ADR-0072.
- Open until T1: how Base UI's modal marks the page behind it, checked against axe's `aria-hidden-focus`.
