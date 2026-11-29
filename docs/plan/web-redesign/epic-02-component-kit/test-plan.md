# E02 The component kit and the sweep — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`. E02 is browser-only: no endpoint, table or permission changes, so the persistence, RLS, authorisation-matrix and contract layers do not apply.

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Component | Each kit component's keyboard and focus behaviour:<br>• Dialog, Sheet and Drawer: focus in and back, Escape.<br>• Select and Combobox: arrows, type-ahead, Enter, Escape.<br>• Directory picker: debounce and cancellation.<br>• InputOTP: paste, autofill attribute.<br>• DatePicker: ISO value, typed date.<br>• Tabs: arrow keys.<br>• FormDialog: field errors, the alert, focus to the first error, submit enabled.<br>• DataTable: Show more and focus, card mode. | T1–T5 | `ci` web |
| End-to-end + CSP | `primitives.spec` covers every kit component on the gallery with the CSP fixture | T1–T5 | `ci` e2e |
| Accessibility | axe with each component open, in light, dark and Arabic; `density.spec` target sizes on the gallery and on one page per area | T1–T6 | `ci` e2e |
| Journeys | The smoke journeys of each swept area, updated for the new controls (role `combobox` / `option` instead of `selectOption`); the full suite at T7 | T6a–c, T7 | `ci` e2e, nightly |
| Visual | Gallery sections during the build; every baseline re-rendered at T7 | T1–T7 | nightly visual |
| i18n | Every new string in English and Arabic; `pnpm i18n` verify; the pseudo-locale run shows no hard-coded text, including Base UI's own labels where we can replace them | T1–T7 | `ci` web, nightly pseudo |
| Static guards | ESLint: no `form-controls`, `radix-ui` or `ui/base` imports, no `<select>`, no `type="date"`, no `<form>` without `noValidate` | T7 | `ci` web |
| Performance | First-route JS ≤ 250 KB gzip (build output; Lighthouse CI nightly) after each task | T1–T7 | `ci` build, nightly |
| Security | The CSP fixture on every e2e visit; licence check and SBOM after Radix is removed | T7 | `ci` |

Seed data: none new. The journeys use the existing demo seed.
