# Web end-to-end tests (Playwright)

The tests run against the **production build** (`vite build --mode e2e` + `vite preview`), with the real security headers and CSP. `/api` is proxied to the backend at `MEMO_API_ORIGIN` (default `http://localhost:8080`, which is what `pnpm dev` starts).

| Project             | What                                                                                                                                                                         | Stage   | Command                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| `smoke`             | The console's Status page, keyboard use of the shell, sign-in, invitation → MFA enrolment → sign-in (Mailpit), admin actions with step-up, security headers, storage hygiene | PR      | `pnpm --filter web e2e` (needs `pnpm dev` or the CI stack)                                             |
| `firefox`, `webkit` | The same specs in other browsers                                                                                                                                             | nightly | `pnpm --filter web e2e:full`                                                                           |
| `pseudo`            | `en-XA` pseudo-locale: fails on any visible text that is not externalised                                                                                                    | nightly | `pnpm --filter web e2e:full`                                                                           |
| `visual`            | Pages in light/dark × LTR/RTL, API mocked                                                                                                                                    | nightly | `pnpm --filter web e2e:visual`                                                                         |
| `budget`            | NFR P5: the first page's script as Lighthouse counts it (gzip as served plus each response's headers) on `/` with no backend, `/login` and Home signed in (mocked)           | PR      | `pnpm --filter web build`, then `E2E_BUDGET=1 pnpm --filter web exec playwright test --project=budget` |

The PR stage runs `smoke` in six CI shards. `ci/e2e-shard.mjs` gives each shard whole spec files, balanced by measured time; a new spec needs no entry. The nightly still uses Playwright's `--shard`.

## Rules

- **One spec file per task.** A task adds its e2e tests in a file of its own, in the area's folder (`smoke/<area>/<task>.spec.ts`), never by appending to a shared spec.
- **Flaky tests** are fixed the same day with a small PR, not rerun around.
- **Lanes:** an epic has at most 3 PRs. A lane's tasks run one after another on one branch and become one PR; each builder leaves a short handoff note for the next in the lane's log (`AGENTS.md` §5, Step 5).

## Fixtures

Every test uses the fixtures in `fixtures.ts`:

- **`app.visit(path)`** navigates, waits for the network to settle and fails on **serious or critical axe violations** (WCAG 2.2 A/AA tags). Call `app.checkA11y()` again after UI state changes (menus, themes, RTL).
- **CSP violations** reported by the browser fail the test automatically.
- **`role`** chooses the storage state from `roles.ts`: `anonymous`, `tenantAdmin` (admin@demo.example) or `user` (user@demo.example). A demo user signs in through the real API, password and TOTP, when a test first needs the role; there is no auth bypass. The password and TOTP secret come from the environment or from the git-ignored `deploy/compose/.env` that `pnpm stack:up` generates. Visual and pseudo runs mock the API and sign nobody in.
- **One session per project, worker slot and role** (`e2e/.auth/<project>/<role>.<parallelIndex>.json`). A step-up moves the session to a new id (ASVS V7.2.4), so tests running at the same time must not share one: the first asked to confirm would sign the others out. Browsers do not share them either: WebKit saves the cookie as SameSite=None without Secure, which Chromium drops. The session is checked before each test and signed in again only if it has gone, and a context saves its session back after a sign-in or step-up call. A second person in a journey opens with `pageAs(browser, role)`, which keeps its session the same way.
- **Step-ups** are asked once a session's last code is older than the organisation's window (5 minutes for administration), so a short run rarely sees one and a long one (nightly, two browsers) does. Give `confirmIfAsked` what the page shows once the action is done: it waits for that or for the "Confirm it is you" dialog, so it never looks too early, and it types the code into the dialog's own field.
- **TOTP codes** are computed like an authenticator app does (`auth.ts`). The server takes only a step later than the person's last, within ±1 step of now, and 5 codes a minute (`OTP_PER_USER`). So a sign-in (`apiSignIn`, and `enterCode` given the person) types that person's codes one worker at a time, each of a later step than the last one typed, under a lock in the git-ignored `e2e/.auth/locks/`. A step-up (`confirmIfAsked`) falls back to the next step's code when the current one was just used, and waits for the following step when both are.

## Against dev

`E2E_BASE_URL` points the journeys at a running deployment instead of a local preview (no web server is started). For the dev VM, with the demo accounts' password and TOTP secret read from its `/opt/memo/dev/.env` into the environment only (never printed or written to disk):

```sh
export E2E_BASE_URL=https://dev.memo-revamp.naziharitsolution.com
eval "$(ssh ubuntu@123.176.58.175 "sudo grep -E '^MEMO_DEMO_(PASSWORD|TOTP_SECRET)=' /opt/memo/dev/.env" | sed 's/^/export /')"
# Every journey: the smoke project without the tests tagged @local-stack, two workers at most.
pnpm --filter web exec playwright test --project=smoke --grep-invert @local-stack --workers=2
# Or one journey:
pnpm --filter web exec playwright test --project=smoke --grep-invert @local-stack e2e/smoke/committee-cycle.spec.ts
```

- **Not while `deploy-dev` runs** (`gh run list --workflow deploy-dev.yml`): the backend restarts under the run.
- **Two workers at most.** Dev is one small VM that people use too, and each worker signs the demo people in.
- **The runner's clock need not match dev's.** The codes are taken on the server's clock, from the `Date` header of its last answer (`e2e/auth.ts`); dev's was 13.5 s behind a runner's on 2026-12-07.
- **"Every journey green on dev"** means the first command above. The tests tagged `@local-stack` cannot run against a deployment; they count as green from CI, where the PR stage runs them in Chromium and the nightly in Firefox and WebKit. List them with `pnpm --filter web exec playwright test --project=smoke --grep @local-stack --list`.

| Tagged `@local-stack`                                                                                                                                                                                                                                                                                                  | Why not against dev                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `patterns.spec`, `primitives.spec`, `list-kit.spec`, `shell/sidebar.spec`, `health.spec` "shell is keyboard operable…", `shell/connection.spec` "the offline bar…", `committee-pages/committee-room.spec`, `finding-account/gallery.spec`, and in `app-sweep.spec` the gallery's look and "a settled toast is checked" | They open the patterns gallery (`/patterns`), which only the e2e build has (`vite build --mode e2e`). A deployment serves no gallery                                                                                                                                                                                                                                                                                                                                                                        |
| `auth.spec` "invite a user, who accepts by email…", `platform/journey.spec` "an operator creates an organisation…", `finding-account/sign-in.spec` "a reset link opens the new password…"                                                                                                                              | They read the mail from Mailpit at `MAILPIT_URL`. Dev's Mailpit listens on the VM's loopback only, and each run would leave a new person or organisation on dev                                                                                                                                                                                                                                                                                                                                             |
| `finding-account/sign-in.spec` "a wrong password gets the same alert…"                                                                                                                                                                                                                                                 | It signs Demo User in through the form after a wrong password. The sign-in limits (ADR-0025: 10 a quarter hour per account, 20 a minute per address) are kept in the database, and on dev every run, worker and person that signs Demo User in shares them, so a refusal cannot be told from the form's fault. In CI each run starts from a fresh database. (A right password clears the failed-attempt count, so that count is not what fails there: it was 0 for every demo person on dev on 2026-12-07.) |

Dev keeps its data between deployments and the demo seeders only fill gaps, so a journey that reads seeded data can find dev older than a fresh seed (the phase logs say what stays partial there). Each run adds its own test memos and meetings (titles and subjects carry a time stamp, most start with `E2E`).

## Visual baselines

Screenshots differ between operating systems, so baselines are always rendered on Linux in the official Playwright image (the same image nightly CI uses):

```sh
pnpm --filter web build:e2e
pnpm --filter web preview --host 0.0.0.0     # keep running
pnpm --filter web e2e:visual:update          # docker: renders into e2e/__screenshots__
```

Review the images before committing them. They are part of the code review.
