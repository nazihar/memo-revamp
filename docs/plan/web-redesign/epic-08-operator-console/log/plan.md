## 2026-12-06 — Plan

- **Where things stood:**
  - E01–E03 and E05 were built.
  - E04, E07 and E09 were being built in other worktrees: E07 T1–T11 merged; E04's close #344 and E09's T3, T5, T7, T11 and T12 open.
  - E06's plan was being written at the same time (PR #351).
  - The gate is delegated (`../../overview.md §11` Q2), so the plan goes straight to build.
  - Under the owner's rules of 2026-12-05, the plan is its own docs PR, the API comes first in T2, and the PRs are fewer and bigger. STATUS gains one line here; the rest is the close task's.
- **Read for the plan:**
  - the overview's E08 row, §1, §3, §4, §5 (NOTES 12–13, X11, X12), §8, §10 and §11;
  - Rules §6, §9 and §10;
  - the twelve operator boards (six screens, desktop and phone) and their logic;
  - NOTES "Operator console" and items 12–13, IMPROVEMENTS 39–45;
  - `web/src/features/platform` (1,400 lines), its seven routes, `features/auth/AuthLayout.tsx`, the admin kit (`components/admin/`), the organisation's `AuditPage`;
  - the platform module and `identity/operator`, `TenantProvisioning`, `Invitations`, the tenancy migrations, ADR-0031, the runbook `platform-operators.md`, the ASVS rows;
  - `platform.spec` and `PlatformTenantsIT`;
  - E09's plan as the model, E07's plan and logs (T11 Audit), E03's log (T7, the bar), E05's close log;
  - the E06 plan (#351): `tasks.md` and `design.md` §3, §4.4 and §11.
- **API.** Four reads (E08-a to E08-d: NOTES 12, NOTES 13 with X11, and X12 twice) and one behaviour found while reading (E08-e: the invitation the board says "replaces the one sent before" does not), all in T2 (`research.md`). Earlier PRs built none of the API items. E03 T7 built the bar, E05 the step-up dialog and E07 the admin list and the Audit filters that E08 reuses.
- **Tasks** (`tasks.md`): five.
  - T1: sign-in and setup in the organisation's frame.
  - T2: the API.
  - T3: Organisations, New organisation and the detail.
  - T4: Platform audit.
  - T5: the close.
  - T1, T2, T3 and T4 start at once; T1, T3 and T4 merge after T2 (and T1 and T3 after E06 T1's `CopyButton`).
  - The critical path is T2 → T3 → T5.
- **Sign-in split with E06** (`design.md §3.2`):
  - E06 T6 owns the organisation's eleven screens, `features/auth/**` and the frame's look; E06 T1 owns `CopyButton` and the new catalogue parts.
  - E08 reuses `AuthFrame`, `AuthHeading`, `FormAlert`, `link-token` and `CopyButton`, and adds only the console's brand, footer and `TotpSetup` in `features/platform/`.
  - E08 does not use `EnrolSteps`, which is on the tenant API and ends with recovery codes.
  - One disagreement: decision 7.
- **Catalogue:**
  - every E08 string is `platform.*` in the `platform` part (1.9 KiB Arabic now, about 5 expected);
  - `adminKit` gains `/platform`;
  - nothing in core.
- **Design defects** E08-D1 to E08-D8 (`design.md §8`) are fixed in the boards, NOTES or Rules at T5.
- **Kept although the boards leave it out:** `design.md §9`.

## 2026-12-06 — Decisions on the plan's open questions

Each with the options and the recommendation. Under the owner's delegation they are taken as recommended unless the coordinator says otherwise; the builders follow them.

1. **The Administrator column and the No administrator tab (NOTES 12).** Whether a tenant has an administrator can only be seen from inside it: the role and status tables have forced RLS, platform scope sees no tenant table, and a `SECURITY DEFINER` function is refused by the RLS meta-test.
   - **A (recommended):** check each listed tenant through `TenantProvisioning` (the one door, ArchUnit), read-only and without a lock, one Boolean each. `status` and `q` filter in SQL. The No administrator filter walks the registry in slug order, at most 500 per request, and returns a cursor. Always true, with no migration and no event. About 50 small transactions per page, which is within 250 ms at 500 organisations. Installs have one to a few organisations; the SaaS has tens. Revisit past about 1,000.
   - B: a stored `has_admin` flag on `tenancy_tenant`, kept by the five paths that change an administrator's standing (invitation accepted, lockout and its end, unlock, deactivation, grants changed; only two publish events today) plus a daily reconcile. Set-based reads, but five write paths to hook and a flag that can drift.
   - C: a cross-tenant definer function. Against the RLS meta-test and ADR-0031; rejected.
2. **What counts as "has an administrator".** Today only an ACTIVE account counts, so an organisation whose only administrator is locked for a while after wrong passwords reads "No administrator yet". The platform may then invite another administrator into it.
   - **A (recommended):** an account with the tenant administrator role that is ACTIVE or LOCKED, one rule in `TenantProvisioning` for the list, the single view and the invitation guard. Board wording "active administrator" becomes "administrator".
   - B: keep ACTIVE only.
3. **"A new invitation replaces the one sent before" (E08-e).** The server re-sends only to the same address. A different address gets a second account with the administrator role, while the first link stays live.
   - **A (recommended):** in T2, an invitation to a different address deactivates every pending holder of the role in the same tenant transaction (their links stop working), recorded in the tenant's chain with the operator as actor. One privileged link at a time, and the board's sentence becomes true.
   - B: correct the board to what the server does ("A different address gets its own invitation; the earlier link stays valid until it expires").
4. **Suspend by typing the address (IMPROVEMENTS 40).**
   - **A (recommended):** frontend only, as designed. The comparison is trimmed and lower-cased, a mismatch is a field error, and the button stays enabled. The server's guards stay step-up and If-Match.
   - B: also send the typed address and have the server check it (an optional body field), which is defence in depth against a scripted call that already holds a fresh step-up.
5. **The organisation's full address (X12).**
   - **A (recommended):** `PlatformTenant.address` from `TenancyProperties.publicUrl(slug)`, and `PlatformSession.tenantAddress` (the template with `{slug}`) in every session state. New organisation shows the address as typed, and the sign-in footer an example with a placeholder. It follows an install's `publicUrlTemplate`.
   - B: derive it in the browser from the console's own host (strip `admin.`). This breaks with a custom template or console host.
6. **Names on platform audit entries (NOTES 13, X12).**
   - **A (recommended):** resolve them at read time: the organisation's current name from the registry, and the operator's name and email from the operator table. These are two set reads per page; the hash-chained entries do not change, and old entries get names too.
   - B: store names in each entry when it is written. That changes the entries' canonical form, leaves old entries unnamed, and shows a renamed organisation under its old name.
7. **The console's sign-in frame and the split with E06.** The overview's E08 row, Rules §10 and the boards put the operator's sign-in and setup in the organisation's sign-in frame. The E06 plan (#351) owns that frame (its T6) and lists a defect, E06-D17, that would change NOTES to say the console keeps `PlatformFrame`.
   - **A (recommended):**
     - E08 follows the boards. The frame gets a seam, `AuthFrame` (the look, no reads, brand and footer as props), which E06 T6 exports while restyling. If E06 T6 has not merged when E08 T1 is ready, E08 T1 makes the smallest split and E06 T6 restyles `AuthFrame`.
     - E06-D17 is dropped from E06 T10, and the operator NOTES section stays E08 T5's.
     - E08 reuses `AuthFrame`, `AuthHeading`, `FormAlert`, `link-token` and `CopyButton`, and never edits another `features/auth/**` file.
   - B: E06-D17 stands. The console keeps its own card under the dark bar (`PlatformCard`), restyled to look like the frame, and the boards, Rules §10 and NOTES are corrected instead. There is no cross-epic seam, but two sign-in frames to keep alike, and the bar on a page where the operator is not yet signed in.
   - C: E08 waits for E06 T6 before T1 starts. One file history, but E08's T1 is blocked behind E06's Group B.
8. **Two-step setup from the link.**
   - **A (recommended):** the password, then the authenticator, on the link's page (`/platform/enrol`) as the board draws, with `TotpSetup` shared with sign-in's own setup step.
   - B: keep today's hop to `/platform/login` for the authenticator.
9. **Platform audit and the organisation's Audit.**
   - **A (recommended):** move the Audit's pure period helpers to `lib/audit-period.ts` and use them in both. The platform keeps its own words under `platform.audit.*` in the `platform` part.
   - B: reuse the `admin.audit.*` words, which would load the 12.7 KiB `admin` part on the console.
   - C: copy the helpers.
10. **Organisations on the admin kit.**
    - **A (recommended):** `AdminList` with its tabs (pills on phones), filter, footer ("{n} shown", Show more) and its two empty states, as Rules §9 and the board draw. `adminKit` gains `/platform`.
    - B: the console's own table. No new part on the console, but a second list pattern.
11. **IMPROVEMENTS 41–45** (invitation status, a reason when suspending, audit filters by organisation and operator with sentences, address check while typing, operator recovery).
    - **Recommended:** stay Ideas, out of E08. They need new API or behaviour beyond the designed version (overview §1, "Board ideas still marked Idea stay out").
    - The alternative is to build 42 (a reason when suspending) now: a small field in T2 and T3, valuable for the next operator, but not designed on a board.
