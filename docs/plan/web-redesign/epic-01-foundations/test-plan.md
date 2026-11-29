# E01 Foundations — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`. E01 is browser-only, so the backend layers (persistence/RLS, authorisation matrix, contract) do not apply: no endpoint or table changes.

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Unit | `lib/contrast` brand rule: below 4.5:1 keeps the neutral primary, at or above applies the brand; both themes | T2 | `ci` web |
| Component | For Dialog, AlertDialog, Sheet and Drawer (Base UI): focus moves in, Tab stays inside, Escape closes, focus returns to the trigger, and the destructive AlertDialog does not focus its action first. For Select and Combobox: open, arrow keys, type-ahead, Enter chooses, Escape closes. For Toast: the message is announced (`role="status"`) | T1 | `ci` web |
| End-to-end + CSP | `patterns.spec` opens every Primitives surface with the CSP fixture; `cspViolations` must be empty | T1 | `ci` e2e (smoke) |
| Accessibility | axe with each surface open, light and dark, English and Arabic (pseudo-locale run included); target sizes of at least 44 px at 390 px | T1, T4 | `ci` e2e |
| Visual | Gallery sections, light and dark, LTR and RTL; then every baseline re-rendered on the new tokens and fonts | T2–T5 | `ci` e2e visual |
| i18n | `app.name` in English and Arabic; `pnpm i18n` verify | T5 | `ci` web |
| Performance | First-route JS ≤ 250 KB gzip (build output and Lighthouse CI); LCP ≤ 2.5 s | T1, T3, T5 | `ci` build, nightly Lighthouse |
| Security | Licence check and SBOM with the new packages; no third-party request in the gallery run | T1, T3 | `ci` |
| Regression | The full e2e suite (58 specs) green after T5 | T5 | `ci`, nightly |

Seed data: none (the gallery uses synthetic data).
