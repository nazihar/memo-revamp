# E08 Operator console — test plan

Template and layers: `docs/plan/TESTING_STRATEGY.md`.

E08 adds:
- reads on two endpoints and two views, and one behaviour on the first-administrator invitation (T2);
- the rebuilt console pages (T1, T3, T4);
- no table, no migration and no new permission.

So the authorisation, contract, persistence (cross-tenant) and performance layers apply to T2; T1, T3 and T4 are browser work. The authorisation tests come from `design.md §6`. The state tests come from each page's states (empty, no match, loading, failed, refused, stale, suspended, no administrator) and each dialog's (confirm, field error, step-up, step-up cancelled, too many codes, refused).

| Layer | Tests | Task | CI stage |
|---|---|---|---|
| Unit (backend) | The presence rule (ACTIVE or LOCKED counts; INVITED and DEACTIVATED do not); the scan cap and the cursor where it stops; the label resolution (organisation's current name, operator's email, none for an unknown id) | T2 | `ci` backend |
| Integration | `PlatformTenantsIT` extended: `status` and `hasAdmin` filters with `q` and the cursor; `hasAdmin` on every item; `address` from the configured template; a list item has exactly the registry's fields; one first-administrator invitation at a time (the earlier link refused, the account deactivated in the tenant's chain with the operator as actor, the same address re-sent); 409 with a locked administrator. `PlatformAuditIT` (new): `actorName`, `actorEmail` and `objectLabel` after create, invite, rename, suspend and resume, and no field holding the first administrator's name or email. `TenantProvisioningIT`: the new rule on the guard. `OperatorAuthIT`: `tenantAddress` in every session state | T2 | `ci` backend |
| Persistence / RLS | Presence opens each tenant only through `TenantProvisioning` (ArchUnit, unchanged); the platform audit's labels read `tenancy_tenant` under `platform_read` and nothing else; `PlatformScopeIT` and `RlsMetaTest` unchanged and green | T2 | `ci` backend |
| Authorisation matrix | `authz/e07-platform.yaml`: the list with `status` and `hasAdmin` for an operator 200; a partial operator session 401; a tenant session on the console's host 401; an operator session on a tenant host refused (unchanged rules, new parameters) | T2 | `ci` backend |
| Contract | The OpenAPI drift check; the regenerated client compiles; every change is additive (new optional fields and query parameters) | T2 | `ci` |
| Performance | `PlatformTenantsPerformanceIT`: 500 organisations, a page of 50 p95 ≤ 250 ms, `hasAdmin=false` p95 ≤ 800 ms; the platform audit with labels p95 ≤ 200 ms over 100,000 entries | T2 | `ci` backend (the volume run weekly in `load` if it passes 2 minutes) |
| Component | `signin.test.tsx`: the password step (Required. under fields, the button enabled, wrong credentials and rate limit in "Not done", the password cleared); the code step (wrong code under the boxes, too many as an alert, Sign in as someone else); setup at sign-in; the link page in its three states, setup on the same page, Copy the key; the footer's placeholder; `AuthFrame` makes no request; axe | T1 | `ci` web |
| Component | `tenants.test.tsx`: tabs to `status` and `hasAdmin`, `?tab=`, the search, both empties, Show all, phone cards; New organisation (the address as typed in the hint and "What happens", the language radios, the time zone combobox, server field problems under the fields, step-up after the field check, cancelled step-up); the detail (facts, Never, the suspended note, Copy, the invitation section only without an administrator); Rename, Suspend (typed address: mismatch is a field error with no request, then step-up) and Resume dialogs with 412, 409 and failures inside; the "⋯" sheet on phones; no toast for a refusal; axe | T3 | `ci` web |
| Component | `platform-audit.test.tsx`: From, To and Action to the query; the period checks with no request; Clear filters back to seven days; Who by name, "Not signed in" and "System"; Object named and linked; the type and id with no label; the empty state; phone cards; axe. `audit-period.test.ts` for the moved helpers; the organisation's `audit.test.tsx` unchanged and green | T4 | `ci` web |
| End-to-end + CSP | `platform.spec.ts` (on `admin.localhost`; WebKit skipped as today): the operator's sign-in in the organisation's frame with no tenant request; create with step-up; the tabs (the new organisation under No administrator); suspend by typing the address, then resume; the detail on a phone; the audit's link from an entry to the organisation. Axe and the CSP fixture on every visit | T1, T3, T4 | `ci` e2e, and against dev at T5 |
| Accessibility | Axe with every dialog and sheet open; tabs by arrow keys; 44 px targets on phones (`density.spec` rules); the status and "No administrator yet" never by colour alone (words); the keyboard, axe and 400 % reflow pass at 390, 800, 1280 and 1440 px in English and Arabic, light and dark (`e2e/focus.ts`, E04 T14) at T5 | T1–T5 | `ci` e2e, nightly visual |
| Visual | New `e2e/visual/platform.spec.ts` (mocked API): sign-in at both steps, the link page's setup, Organisations (All and No administrator, and empty), New organisation, the detail with the Suspend dialog, Platform audit; desktop and phone, light and dark, English and Arabic; rendered at T5 (mode `all`) | T5 | nightly visual |
| i18n | Every new string with Arabic; `pnpm i18n` verify; the Arabic `platform` part's size recorded by each task and at T5 (≤ 15 KiB); no key added to core; the pseudo-locale run on the console's pages | T1, T3, T4, T5 | `ci` web, nightly pseudo |
| Bundle | First route within P5; the console's route chunks recorded at T5 | T5 | `ci` web, nightly Lighthouse |
| Security | The typed confirmation and step-up order; no refusal as a toast; one first-administrator link at a time; no tenant user's data in the platform audit; no tenant API request from the console; no new Web Storage key; the CSP fixture on every visit | T1–T4 | `ci` |

## Seed data
- **The demo:** the demo operator (`operator@demo.example`, TOTP from `MEMO_DEMO_TOTP_SECRET`) and the demo organisations. No seed change is needed.
- **The journeys** create their own organisations (`e2e-<run>`), which have no administrator until the invitation is accepted, and suspend and resume their own. They never suspend a demo organisation.
- **T2's tests** build their organisations with the test builders: an active, a locked, an invited-only and a deactivated administrator, none, suspended; and 500 for the performance test. Nothing goes in the demo seed.
- **On dev, T5 checks:**
  - that the console answers on dev's console host;
  - that the demo operator signs in;
  - that `platform.spec` passes.

  The journey's organisations accumulate on dev as they do in CI (they are `e2e-` prefixed).
