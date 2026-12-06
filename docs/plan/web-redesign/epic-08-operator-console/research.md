# E08 Operator console — research

> The overview gives E08 no research question (`../overview.md §6`) and no ADR (§7). It gives E08 two API items, NOTES 12 and 13, and its share of X11 and X12 (§5). The rest came up while reading the twelve operator boards (six screens, desktop and phone) and Rules §10 against the code on 2026-12-06. Versions are the repository's unless a source is cited; nothing is taken from memory.

## Versions
- **No package is added.** The console uses:
  - the kit E02 built (`web/src/components/README.md`): `InputOTP`, `DatePicker`, `Combobox`, `RadioField`, `FormDialog`, `AlertDialog`, `ResponsiveMenu`, `DataTable` with Show more;
  - the frame E03 built: the dark operator bar (E03 T7), the page states, the signed-out notice and the offline bar;
  - E05's step-up dialog (`features/auth/StepUpDialog.tsx`, with its `platform` flag);
  - E07's admin kit (`components/admin/`): `AdminList`, `AdminEmpty` and `TabCount`. `VersionedEditor`, `SaveBar` and the section links are not used: the console has no versions, no settings page and no sections;
  - `lib/time-zones` (`timeZoneOptions`, `browserTimeZone`), as Language and terms and the import batch use it.
- **Backend:** no new library. The reads follow the platform module's patterns (`PlatformTenants`, `TenantProvisioning`, `PlatformTransactions`) and `TenancyProperties.publicUrl`.
- No `docs/dependencies.md` row is needed.

## What exists (read for this plan)
- **Web** (`web/src/features/platform/`, 1,400 lines, built in Phase 1a E07, moved onto the kit in redesign E02 and framed in E03 T7):
  - `PlatformFrame.tsx`: the dark bar of Rules §10 (E03 T7), Organisations and Platform audit, the operator's name and email, Sign out, language and theme, the "⋯" sheet on phones. It also holds `PlatformCard`, the card the sign-in and the enrolment link use **inside the dark bar**.
  - `PlatformLoginPage.tsx`: password, then the code, or authenticator setup when the session says `MFA_ENROLMENT_REQUIRED`. Buttons are disabled until the fields are filled.
  - `PlatformEnrolPage.tsx`: the one-time link (token in the fragment, `takeLinkToken`). Its password is set here, then it goes to `/platform/login` for the authenticator.
  - `TenantsPage.tsx`: a search field and the registry table (Name, Address as the slug, Status, Created). No tabs and no Administrator column.
  - `NewTenantPage.tsx`: six fields on a `FormPage`. The time zone is a text field and the language a select. There is no "What happens" and no address preview.
  - `TenantPage.tsx`: the status badge, an inline rename form, Suspend in an `AlertDialog` (no typed address), Resume without confirming, and the first-administrator form. Refusals are toasts.
  - `PlatformAuditPage.tsx`: "Action starts with" only, and Time, Action, Actor, Object as raw type and id.
  - `platform-messages.ts`, 70 messages under `platform.*`, in the `platform` catalogue part (1.9 KiB gzip in Arabic on 2026-12-06).
  - Routes: `routes/platform.tsx` (the catalogue gate and `PlatformFrame` around everything, the console's not-found), `platform/login.tsx`, `platform/enrol.tsx`, `platform/_operator.tsx` (the session guard), `_operator/index.tsx`, `tenants.new.tsx`, `tenants.$tenantId.tsx`, `audit.tsx`.
  - Tests: `platform.test.tsx` (6 cases: the code step, suspend, the new-organisation form, the bar three ways); `e2e/smoke/platform.spec.ts` (the Phase 1a exit journey across the console and a new organisation, and E03 T7's bar check).
- **Backend:**
  - `platform/PlatformTenantsController.kt`: list (`q`, cursor by slug, limit up to 200), create, get (`hasAdmin` only here), rename (If-Match), suspend, resume, first admin.
  - `platform/PlatformAuditController.kt`: `from`, `to` (default the last seven days, at most a year), `action` prefix, cursor; entries carry `actorType`, `actorId`, `objectType`, `objectId` and `after`.
  - `platform/PlatformTenants.kt`: step-up (`OperatorStepUp`, a 5-minute window) on create, suspend, resume and invite, not on rename. Every action goes in the platform chain and names the tenant only.
  - `platform/TenantProvisioning.kt`: the only platform class that may open a tenant transaction (ArchUnit, ADR-0031).
  - `identity/operator/*`: sign-in, TOTP, enrolment links, sessions on `MEMO_OPERATOR`.
  - Tests: `PlatformTenantsIT`, `OperatorAuthIT`, `OperatorPathIT`, `PlatformScopeIT`, `authz/e07-platform.yaml`.
- **Docs:** ADR-0031 (the operator path), the runbook `platform-operators.md`, the ASVS rows V6 and V8 for operators (`docs/security/asvs-checklist.md`).

### What earlier PRs already built
- **E03 T7 (#290), the bar:**
  - the dark `--bar-*` colours in both themes;
  - "Memo & Meetings · Platform administration";
  - the two links with `aria-current`;
  - the operator's name and "Operator · {email}", and Sign out;
  - links in their own row from 640 to 1023 px, and the "⋯" sheet on phones.

  E08 does not change the bar.
- **E03 T5:** the console's not-found page in its own frame, with "Go to Organisations".
- **E03 T6:** the "You were signed out" notice on a dead `MEMO_OPERATOR` cookie (`session-ended`), and the offline bar.
- **E02:** `InputOTP` on the code steps; every control from the kit.
- **E05:** the step-up dialog with `InputOTP` ("That did not match. Try again." under the boxes, "Too many attempts" as an alert), which the console's `StepUpProvider platform` already uses.
- **E07 T1, T11:** `AdminList` (tabs, filter, footer, Show more, the two empty states) and the organisation's Audit filters (From, To, Action starts with, Clear filters, the period checks), which Platform audit should match (Rules §10).
- **Not built:**
  - from the boards:
    - the status tabs and the Administrator column;
    - suspend by typing the address;
    - the rename and resume dialogs, and refusals inside them;
    - the address with Copy;
    - "What happens" and the address shown as it is typed;
    - the time zone combobox;
    - the platform audit's dates, names and links;
    - sign-in and setup in the organisation's frame, with setup on the link's page;
  - in the API: NOTES 12, NOTES 13, X12.

## The reads the boards need (API first, all in T2)
Every value, state and refusal on the twelve boards was checked against `web/src/api/generated/types.gen.ts` and the controllers above.

| # | Board | Need | Today |
|---|---|---|---|
| E08-a (NOTES 12) | `OpTenants` | The Administrator column, and the Active, Suspended and No administrator tabs | `hasAdmin` is only on `GET /platform/tenants/{id}`. Its check runs inside the tenant through `TenantProvisioning`, read-write, and locks the role. The list takes only `q` |
| E08-b (NOTES 13, X11) | `OpAudit` | The organisation's name in the Object column, linked to its page | Entries carry `objectType` `tenant` and the id only |
| E08-c (X12) | `OpAudit` | The operator's name in Who, and an operator's email as the Object of operator entries | `actorId` is the operator's id |
| E08-d (X12) | `OpTenants`, `OpTenant`, `OpNewTenant`, `OpSignIn`, `OpEnrol` | The organisation's full address (and Copy), the address as it is typed on New organisation, the example address under the sign-in card | Only the slug. The server knows the address (`TenancyProperties.publicUrl(slug)`: `https://{slug}.<base domain>` or the install's template); the browser does not |

**Found while reading, a behaviour and not a read:**
- **E08-e.** `OpTenant` says "A new invitation replaces the one sent before."
  - The server re-sends only when the address is the same (`TenantProvisioning.inviteFirstAdmin`: an existing INVITED account gets a fresh link).
  - A different address gets a second account with the tenant administrator role, and the first one's link keeps working until it expires. Two privileged links can be live at once.
  - `log/plan.md` decision 3.
- **E08-f.** "Has an administrator" counts only an ACTIVE account. An organisation whose only administrator is locked for a while after wrong passwords reads "No administrator yet". In that state the server also accepts a platform invitation of another administrator.
  - `log/plan.md` decision 2.

**Checked and present:**
- **Organisations:** `status`, `createdAt`, `statusChangedAt` (null: "Never"), `version` with If-Match on rename, suspend and resume; the slug's problems `FORMAT`, `RESERVED` and `TAKEN` as field problems; 409 when the organisation already has an administrator; 404 for an unknown one; search by name or slug (`q`); cursor paging by slug.
- **Step-up:** the server requires it on create, suspend, resume and invite, and not on rename (the board agrees: "Create, Suspend, Resume and Send invitation").
- **Platform audit:** `from` and `to` (the date filters are designed and the API already takes them), `action` prefix, actor types `PLATFORM_OPERATOR`, `SYSTEM`, `ANONYMOUS` ("Not signed in").
- **Sign-in:**
  - the session states;
  - the operator's `displayName` and `email`;
  - the enrolment link's lookup with the masked email;
  - TOTP enrolment's `qrSvg` and `secret`;
  - logout of a partial session, for "Sign in as someone else";
  - the problems `invalid-credentials` and `rate-limited`;
  - the weak-password refusal on the link.

**Not gaps** (designed as ideas, out of this version, `IMPROVEMENTS.md`):
- 41: the invitation's status;
- 42: a reason when suspending;
- 43: organisation and operator filters, and entries as sentences;
- 44: checking the address while typing;
- 45: a recovery route for operators.

The tabs carry no counts on the board, so no totals are needed.

## Questions answered while planning
- **Q1. Can the console's sign-in go into the organisation's sign-in frame as it is?** No. `features/auth/AuthLayout.tsx` reads the tenant's session (`useSession`) and branding (`getBrandingOptions`) to draw the organisation's name and logo. On the console's host there is no tenant, so it would call tenant endpoints there. The console's pages never touch the tenant API (`routes/platform.tsx`; ADR-0031). The frame needs a seam: the look without the reads, with the brand block passed in (`design.md §3.1`).
- **Q2. Who owns sign-in, E06 or E08?** The overview gives E06 "sign-in (11 screens)", the organisation's `SignIn` board, and E08 "sign-in and enrolment in the organisation's frame", the `OpSignIn` and `OpEnrol` boards. They share the frame.
  - The E06 plan (PR #351) gives the 11 screens and `features/auth/**` to its T6, and `CopyButton` and the new `signIn` catalogue part to its T1.
  - Its defect E06-D17 would have the console keep `PlatformFrame`, against the overview's row, Rules §10 and the boards (decision 7).
  - `design.md §3.2` lists what E08 reuses and what it adds.
- **Q3. Can the list say who has an administrator without entering every tenant?** No.
  - The administrator role and the account's status sit in identity and authz tables. Those have row-level security **enabled and forced** for the owner too, and a `SECURITY DEFINER` function is refused by the RLS meta-test (`tenancy/V1`).
  - Platform scope sees no tenant table by design (`PlatformScopeIT`).
  - So the answer comes from inside each tenant: through `TenantProvisioning`, the one door (decision 1), or from a flag kept on the registry row.
- **Q4. What changes a person's standing as an administrator?**
  - accepting the invitation (INVITED → ACTIVE, `Invitations.accept`);
  - a lockout and its end (`LoginAttempts`), and unlocking (`UserLifecycle`);
  - deactivation (`UserDeactivated`);
  - a grant given or taken (`GrantsChanged`).

  A stored flag would need all five paths, and only two publish an event today. That is the cost of option B in decision 1.
- **Q5. Is the typed address checked by the server?** No. IMPROVEMENTS 40 designs it as "Frontend only". The server's guards are step-up and If-Match (decision 4).
- **Q6. What does the platform chain hold?**
  - Registry fields only: `tenant.created` holds the slug and name; status changes the new status; sign-ins the factor; lockouts the minutes.
  - The first administrator's name and address go to the tenant's own chain only (`PlatformTenantsIT` "keeps the admin's address out of the platform chain").
  - Labels for the Object column can therefore come from the registry and the operator table at read time, without anything from inside a tenant (decision 6).
- **Q7. Today's enrolment.** The link sets the password and goes to `/platform/login`, where the session's `MFA_ENROLMENT_REQUIRED` shows the authenticator step. The board keeps both steps on the link's page, with "Copy the key" (decision 8). The sign-in's own setup step stays for an operator who set a password but left before the authenticator.
- **Q8. Messages and bundle.**
  - Every E08 string goes under `platform.*`, in the `platform` part. It loads on `/platform/**` only, sign-in included, and grows from 1.9 KiB to about 5 KiB in Arabic against the 15 KiB limit.
  - `AdminList`'s words are in `adminKit` (1.6 KiB), whose routes gain `/platform`.
  - No string goes in `core` (Arabic 13.1 KiB of 15).
  - The console's routes are their own chunks, and the first route is unchanged (NFR P5).
- **Q9. Can Platform audit share the organisation's Audit?** In part.
  - Its period helpers (`day`, `instant`, the last-seven-days default, `periodProblem`) are pure functions inside `features/admin/AuditPage.tsx`, and they can move to `lib/audit-period.ts` unchanged.
  - Its messages are `admin.audit.*`, in the 12.7 KiB `admin` part, which the console should not load.
  - So the platform gets its own words in its own part (decision 9).
- **Q10. Test hosts.** The console answers on `admin.<base domain>`. The real-stack journeys run on `admin.localhost`, which WebKit on Linux does not resolve (`platform.spec` skips it there). The visual spec mocks the API on the base host, where the `/platform` routes also render.
