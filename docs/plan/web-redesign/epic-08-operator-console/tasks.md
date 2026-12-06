# E08 Operator console — tasks

Each task is one PR.
- **Sizes:** S up to 2 days, M up to a week, L up to two weeks.
- **Paths:** main files are under `web/src/` or `backend/src/main/kotlin/com/memo/` unless the path says otherwise; tests sit beside them.
- **Shared files:** the files several tasks touch, and how to merge them, are in `design.md §11`.

**API first** (the owner's rule, 2026-12-05): E08's backend and contract changes are all in **T2**, landed as one PR before the screens that read them. No screen task changes `contracts/openapi.json` or `web/src/api/generated/**`. A screen that finds it needs one more field asks the T2 owner (or, after T2 has merged, a follow-up backend PR) instead of adding it.

**The plan is its own docs PR** (this one). Every E08 worktree branches from `master` after it has merged.

| # | Task | Size | Group | Depends | Main files |
|---|---|---|---|---|---|
| T1 | **Sign-in and two-step setup in the organisation's frame** (design §3.1–§3.3, §4.1).<br>• `AuthFrame` from E06 T6, or the seam itself if E06 T6 has not merged (design §3.1).<br>• Routes: the sign-in and the link page leave the dark bar.<br>• Operator sign-in: password, then the code, "Sign in as someone else", the lost-authenticator note, the footer's example address.<br>• The link page: password, then `TotpSetup` (QR beside the key, Copy the key) on the same page, the expired state.<br>• `noValidate` forms with "Not done" | M | A | T2 before its PR merges (`tenantAddress` for the footer); E06 T1 before its PR merges (`CopyButton`, small, Group A there) | `features/auth/AuthLayout.tsx` (the seam only), `routes/platform.tsx`, `routes/platform/{_operator,login,enrol}.tsx`, `features/platform/{PlatformFrame,PlatformLoginPage,PlatformEnrolPage}.tsx`, new `features/platform/{TotpSetup.tsx,signin-messages.ts,signin.test.tsx}`, `features/platform/platform-messages.ts` (its block out), `platform.test.tsx` (the sign-in case out); e2e `platform.spec.ts` (the operator's sign-in steps and a `signInOperator` helper) |
| T2 | **All of E08's API** (backend; design §5, E08-a to E08-e).<br>• `hasAdmin` on every row; `status` and `hasAdmin` filters; presence through `TenantProvisioning`; the scan cap and `limit` clamp.<br>• One rule for an administrator: ACTIVE or LOCKED (list, single view, guard).<br>• `PlatformTenant.address`, `PlatformSession.tenantAddress`.<br>• `actorName`, `actorEmail`, `objectLabel` on platform audit entries.<br>• One first-administrator invitation at a time.<br>• ADR-0031 amended; matrix; contract and client regenerated | M | A | — | `platform/{PlatformTenantsController,PlatformTenants,TenantProvisioning,PlatformAuditController}.kt`, `tenancy/TenantRegistry.kt` (filters), `identity/operator/*` (the session view's `tenantAddress`; names by ids), `identity/Invitations.kt` or `UserLifecycle.kt` (withdraw pending ones); tests `PlatformTenantsIT`, new `PlatformAuditIT`, `TenantProvisioningIT`, new `PlatformTenantsPerformanceIT`, `test/resources/authz/e07-platform.yaml`, `OpenApiContractTest`; `docs/adr/0031-platform-operator-path.md`; `contracts/openapi.json`, `web/src/api/generated/**` |
| T3 | **Organisations, New organisation and Organisation detail** (design §4.2–§4.4).<br>• Organisations on `AdminList`: tabs in `?tab=`, search, Administrator, "{n} shown", Show more, both empty states, phone cards.<br>• New organisation: two groups, the address as typed, language radios, the time zone combobox, "What happens", step-up.<br>• The detail: Rename, Suspend (type the address) and Resume dialogs then step-up, the "⋯" sheet on phones, Copy the address, "Never", the suspended note, the invitation section, the registry-only note.<br>• Refusals inside, toasts for success only | M | A | T2 before its PR merges (`hasAdmin` per row, filters, `address`, `tenantAddress`); E06 T1 (`CopyButton`) | `features/platform/{TenantsPage,NewTenantPage,TenantPage}.tsx`, new `features/platform/{TenantDialogs.tsx,tenants-messages.ts,tenants.test.tsx}`, `features/platform/platform-messages.ts` (its block out), `platform.test.tsx` (its cases out), routes `platform/_operator/{index,tenants.new,tenants.$tenantId}.tsx`, `i18n/catalogue-parts.json` (`adminKit` + `/platform`); e2e `platform.spec.ts` (create and suspend legs; a block for the tabs and the detail on a phone) |
| T4 | **Platform audit** (design §4.5).<br>• The organisation Audit's filters: From, To, Action starts with, Clear filters, the period checks from `lib/audit-period.ts` (moved, behaviour unchanged).<br>• Who by name; "Not signed in" and "System" in muted italics; Object named and linked; the time-zone line; Show more; the empty state; phone cards | S | A | T2 before its PR merges (names and labels) | `features/platform/PlatformAuditPage.tsx`, new `features/platform/{platform-audit-messages.ts,platform-audit.test.tsx}`, new `lib/audit-period.ts` (+ `audit-period.test.ts`), `features/admin/AuditPage.tsx` (imports only), route `platform/_operator/audit.tsx`; e2e `platform.spec.ts` (an audit block) |
| T5 | **Close.**<br>• Visual baselines re-rendered (mode `all`) with the new `e2e/visual/platform.spec.ts`; the full e2e suite green in CI and against dev; the bundle within P5; the `platform` part's Arabic size.<br>• The console at 390, 800, 1280 and 1440 px in English and Arabic, light and dark: the keyboard, axe and 400 % reflow pass over every console page and dialog, and the sign-in on E06's frame if it has landed.<br>• E08-D1 to E08-D8 in the boards, NOTES and Rules; NOTES 12–13 Built; IMPROVEMENTS 39–40 Built; unused messages removed; the runbook `platform-operators.md`; ASVS rows; the log, STATUS.<br>• After the merge: `load`, the nightly, `deploy-dev` and the e2e suite against dev, by hand | M | D | T1–T4 | `web/e2e/__screenshots__/`, new `web/e2e/visual/platform.spec.ts`, `e2e/smoke/platform.spec.ts`, `docs/design/web-ui/canvas/project/{Op*,Rules}.dc.html`, `docs/design/web-ui/{NOTES,IMPROVEMENTS}.md`, `docs/runbooks/platform-operators.md`, `docs/security/asvs-checklist.md`, `docs/plan/STATUS.md` |

## Parallel
- **Group A, as soon as this plan has merged, each in its own worktree:** T1, T2, T3 and T4.
  - T2 is the API and lands first.
  - T1, T3 and T4 build against `master` and **merge after T2**, pulling the regenerated client in. Until then they read the new fields as optional (`hasAdmin` on the list is already in the type, as optional).
  - T1, T3 and T4 own separate pages and message files (`design.md §11`). They meet only in `platform-messages.ts` (each moves its own block out), `platform.test.tsx` (each moves its own cases out), `en.json` / `ar.json` and `platform.spec.ts` (each edits its own legs).
- **With 2–3 builders:** builder 1 T2, then T4; builder 2 T3; builder 3 T1. With two builders, T1 goes after T4.
  - The critical path is T2 → T3 → T5, about 1½–2 weeks.
- **Group D:** T5 after all of them.
- **The local stack.** Only one worktree runs the local Compose stack at a time (overview §2), with the lock at `/e/tmp/memo-stack.lock`. T2 runs on Testcontainers and needs the stack only for the journey. `platform.spec` needs the console's host (`admin.localhost`), so the screen tasks take the stack for their journeys only.
- **Cross-epic:**
  - **E06** (plan #351) owns the organisation's sign-in, `features/auth/**`, the frame's look (E06 T6), `CopyButton` and the new catalogue parts (E06 T1) (`design.md §3.2`).
    - E08 reuses `AuthFrame`, `AuthHeading`, `FormAlert`, `link-token` and `CopyButton` as they are.
    - E08 adds the console's brand, footer and `TotpSetup` in `features/platform/`.
    - T1 adds the `AuthFrame` seam only if E06 T6 has not merged; it never edits another `features/auth/**` file.
    - T1 and T3 merge after E06 T1 (`CopyButton`).
    - E06-D17 is dropped in favour of the boards (decision 7).
    - In `platform.spec`, E06 T6 and T7 edit the first administrator's legs and E08 the operator's.
    - E06 T2 and E08 T2 both regenerate the contract: whichever merges second merges `master` and regenerates; their endpoints do not overlap.
  - **E07:** T3 uses `AdminList`, `AdminEmpty` and `TabCount` as they are. A kit change T3 needs goes in with a kit test, after E07's open branches. T4 moves `AuditPage`'s pure period helpers to `lib/audit-period.ts`, a no-behaviour change; if E07 T12 is open on `AuditPage.tsx` then, T4 merges after it.
  - **E03:** the bar is unchanged. E08-D7 corrects the phone boards to it.
  - **E10:** the moderated walkthrough does not include the console. E10 re-checks the operator's sign-in on E06's frame if E06 lands after T5.
  - **Phase 1b** later adds break-glass (E07), export and offboarding (E08) and the admin console's completion (E09) to this console, in the kit and patterns E08 leaves.

## Acceptance criteria
- **T1:**
  - **Given** the console's sign-in, **then** it shows the organisation's sign-in frame (language and theme at the top right, "Memo & Meetings · Platform administration" in the card, no dark bar), and the page requests nothing outside `/api/v1/platform/**` and `/api/v1/health`.
  - **Given** Sign in pressed with empty fields, **then** "Required." is under each and the button stays enabled; **given** a wrong password, **then** "Not done" says so and the password is cleared.
  - **Given** the code step, **when** "Sign in as someone else" is pressed, **then** the partial session ends and the first step shows.
  - **Given** a fresh invitation link, **when** a 15-character password is set, **then** the same page shows the QR code beside the key with "Copy the key", and a right code opens Organisations.
  - **Given** a used or expired link, **then** "This link no longer works" with Go to sign in.
  - **Given** the footer, **then** its example is `your-organisation` on the configured address.
  - The organisation's sign-in pages render exactly as before (the seam only).
- **T2:**
  - **Given** organisations with an active, a locked, an invited-only and a deactivated administrator, one with none and one suspended, **then**:
    - `hasAdmin` is true for the active and the locked, and false for the rest;
    - `status=SUSPENDED` lists only the suspended;
    - `hasAdmin=false` lists the invited-only, the deactivated and the one with none.
  - **Given** 500 organisations, **then** a page of 50 is within 250 ms p95 and the No administrator filter within 800 ms p95.
  - **Given** a list response, **then** each item has exactly the registry's fields, `hasAdmin` and `address`.
  - **Given** a platform session in any state, **then** `tenantAddress` holds `{slug}` on the configured address.
  - **Given** an operator who created, invited, renamed, suspended and resumed an organisation, **then** its platform audit entries carry the operator's name and email and the organisation's current name, and no field holds the first administrator's name or email.
  - **Given** a pending invitation to `a@x`, **when** the operator invites `b@x`, **then** `a@x`'s link no longer works, its account is deactivated in the tenant's chain with the operator as actor, and `b@x` gets the invitation; **given** `a@x` again, **then** it is re-sent as today.
  - **Given** a locked administrator, **when** the operator invites, **then** 409.
  - The contract drift check passes; old clients are unaffected.
- **T3:**
  - **Given** the No administrator tab, **then** only organisations without one are listed, and the address says `?tab=no-admin`.
  - **Given** a search that finds nothing, **then** "No organisations match." with Show all, which clears the tab and the search.
  - **Given** New organisation, **when** an address is typed, **then** the hint and "What happens" show the full address; **when** a taken address is sent, **then** "Another organisation uses this address." is under Address.
  - **Given** Suspend, **when** a wrong address is typed and Suspend pressed, **then** "Type the address exactly: {slug}." is under the field and no request is sent; **when** the right address is typed, **then** step-up asks for a code, and after it the organisation is suspended.
  - **Given** a stale version, **when** Rename, Suspend or Resume is confirmed, **then** "Someone changed this meanwhile…" is inside the dialog and the page reloads.
  - **Given** a phone, **then** Rename and Suspend are in the "⋯" sheet titled by the name, and Organisations are cards.
  - **Given** an organisation without an administrator, **when** Send invitation succeeds after step-up, **then** "Invitation sent." and the page refreshes.
- **T4:**
  - **Given** an entry about an organisation, **then** Object reads "Organisation · {name}" and links to its page.
  - **Given** an operator's entry, **then** Who shows the operator's name; **given** a failed sign-in by an unknown address, **then** "Not signed in" in muted italics.
  - **Given** To before From, **then** "Choose a day on or before the To day." under From and no request is sent; Clear filters returns to the last seven days.
  - The organisation's Audit behaves as before (its tests unchanged).
- **T5:** the overview's §8 exit criteria for E08:
  - every console page matches its boards at the four widths, in light, dark and Arabic;
  - axe clean, and the CSP fixture clean;
  - the visual baselines re-rendered;
  - the bundle within P5;
  - `platform.spec` green in CI and against dev.
