# Step 1, shared rules and sidebar: test plan

| Layer | What |
| --- | --- |
| Unit and component (Vitest, every PR) | The kit parts (`shared-look`, `States`, `button`, `form-dialog`, `close-question`); the guard's Leave and Stay; the remark kept per memo and person; `navigation.test` for each kind of viewer with the property test; the Actions address parameters; every page's own tests with axe, in English and Arabic |
| Guards (Vitest) | `e2e/kit-guards.test.ts` (buttons), `e2e/routes.test.ts` (every route in the app sweep), the message catalogues (no key missing in Arabic) |
| Browser (Playwright smoke, every PR) | `shell/menu.spec` (the four groups by role, the old address), `shell/leave-page.spec` (Leave and Stay), the existing journeys with the new names; axe and the CSP on every visit |
| Permission failures | Existing: an administration page without the permission shows no access (`page-states.spec`), and the menu leaves it out (`administration-sections.spec`) |
| Backend | The sign-in emails' date (`SignInAlerts`); no other change, so the contract, RLS and authorization suites run unchanged |
| Visual (nightly) | Baselines re-rendered for the changed screens |
| Performance | The first page's script budget (`budget` project) |
