# E08 Operator console — design

## 1. Goal
Bring the operator console to the boards on the Operator canvas page (`docs/design/web-ui/canvas/project/Op*.dc.html`, desktop and phone):
- `OpSignIn`: operator sign-in;
- `OpEnrol`: two-step setup from the invitation link;
- `OpTenants`: Organisations;
- `OpNewTenant`: New organisation;
- `OpTenant`: Organisation detail;
- `OpAudit`: Platform audit.

Also Rules §10 (the operator console) and §9 (admin lists, empty states, refusals).

Four things hold for every page:
- **Registry only** (Rules §10). An operator sees an organisation's name, address, status and whether it has an administrator, never what is inside it. The pages say so in plain words and point to the platform audit.
- **The console never calls the tenant API.** That covers its sign-in too, which takes the organisation's frame but not its reads (§3.1).
- **Confirm, then prove it is you.** Create, suspend, resume and invite ask for their own confirmation first, then step-up. Step-up never replaces the confirmation. Suspend asks for the address to be typed.
- **Refusals stay where the action was** (Rules §6): in the dialog's or form's "Not done", or under the field. No console page toasts a refusal; toasts say only that something was done.

**API first** (the owner's rule, 2026-12-05): every backend and contract change is T2 (§5), landed before the screens that read it. No screen task changes `contracts/openapi.json` or the generated client.

## 2. What exists and what replaces it
| Today | After E08 |
|---|---|
| Sign-in and the enrolment link in a card under the dark bar (`PlatformCard`) | The organisation's sign-in frame: language and theme at the top right, the product inside the card, no bar (§4.1) |
| The link sets the password, then `/platform/login` sets up the authenticator | Both steps on the link's page, the QR code beside the key with "Copy the key" (§4.1) |
| Buttons disabled until fields are filled; refusals as one line | `noValidate` forms: "Required." under the field, the button enabled, refusals in "Not done" |
| Organisations: a search field and a table without the Administrator column | `AdminList`: All, Active, Suspended, No administrator; search; Administrator; "{n} shown"; the two empty states (§4.2) |
| New organisation: a form of six fields | A page with "The organisation" and "Its first administrator", the address as it is typed, a time zone combobox, and "What happens" beside it (§4.3) |
| The detail: an inline rename form, Suspend in a plain confirmation, Resume at once, errors as toasts | Rename, Suspend (type the address) and Resume in dialogs with refusals inside, then step-up; the "⋯" sheet on phones; the address with Copy; "Status changed: Never" (§4.4) |
| Platform audit: "Action starts with"; actors and objects as type and id | The organisation Audit's filters (From, To, Action starts with, Clear filters); Who by name; Object named and linked; the time-zone line (§4.5) |
| `hasAdmin` only on the single view; no status filter | `hasAdmin` on every row with `status` and `hasAdmin` filters; the full address; names on platform audit entries (T2, §5) |

The dark bar (E03 T7), the console's not-found page, the signed-out notice and the offline bar stay as they are.

## 3. Shared parts

### 3.1 The sign-in frame without the tenant's reads (T1)
- `features/auth/AuthLayout.tsx` today draws the frame and reads the tenant's session and branding for the organisation's name and logo. It is split into:
  - **`AuthFrame`** (exported): the look only. The header holds language and theme. The card holds a `brand` block passed in as a prop, then the page. Below the card is an optional `footer`. It makes no request.
  - **`AuthLayout`**: unchanged for the organisation's pages. It reads the session and branding and renders `AuthFrame` with the organisation's brand block.
- The console renders `AuthFrame` with its own brand: the "M" tile, "Memo & Meetings", "Platform administration". Its footer reads "For the people who run the platform. Organisations sign in at their own address, such as {example}." The example is the configured address with the placeholder `your-organisation` (T2's `tenantAddress`), never a real organisation's (E08-D1).
- **The split is a seam, not a restyle.** `AuthLayout.tsx` is E06 T6's file (E06 `design.md §11`), and its look is E06's (§3.2).
  - **Asked of E06 T6:** while it restyles the frame, export `AuthFrame` with the props above, and keep it free of reads (`log/plan.md` decision 7).
  - **If E06 T6 has not merged when E08 T1 is ready,** T1 makes the split itself: the smallest change, with no change to what the organisation's pages render, and a unit test that `AuthFrame` makes no request. E06 T6 then restyles `AuthFrame` instead of `AuthLayout`'s body.
  - Either way, one task edits the file at a time, and the second to merge adapts.

### 3.2 Sign-in: what E06 owns, what E08 reuses and what E08 adds
The overview gives E06 "sign-in (11 screens)", the organisation's `SignIn` and `SignInPhone` boards (E06 T6), and E08 "sign-in and enrolment in the organisation's frame", the `OpSignIn` and `OpEnrol` boards (E08 T1). The E06 plan is PR #351 (`epic-06-finding-account-org/`); its `design.md §4.4` and §11 were read for this split.

| | E06 (finding things, account and organisation) | E08 (operator console) |
|---|---|---|
| Boards | `SignIn`, `SignInPhone` (E06 T6): sign in, code, recovery code, reset, sent, new password, done, enrol, recovery codes, invitation, expired link. Also `Status` (E06 T9) | `OpSignIn`, `OpSignInPhone`: sign in, code. `OpEnrol`, `OpEnrolPhone`: new password, enrol, expired |
| Files owned | `features/auth/**` (E06 T6): `AuthLayout` and the frame's look, `AuthHeading`, `FormAlert`, `LoginPage`, `EnrolMfaPage` with its exported `EnrolSteps` (shared with E06 T7), `InvitationPage`, `ResetPasswordPage`, `RecoveryCodeList`, `password-messages`, `link-token`; routes `_auth*`. Kit: `components/ui/copy-button.tsx`, `lib/download-text.ts` (E06 T1). `i18n/catalogue-parts.json`'s new parts (`signIn`, `org`, `status`, `notificationSettings`) and the gate in `_auth.tsx` (E06 T1) | `features/platform/**`; routes `platform.tsx`, `platform/**` |
| **Reused by E08 from E06, as they are** | `AuthFrame` (the frame without reads, §3.1); `AuthHeading` and `FormAlert` (E06 keeps their exports); `link-token.ts` (`takeLinkToken`); `CopyButton` (E06 T1) for "Copy the key" and "Copy the address"; E06 T1's fallback when a catalogue part fails to load, which the console's `platform` gate gets for free | — |
| **Added by E08 for the operator** | — | The console's brand block and footer passed to `AuthFrame`; `TotpSetup` (the operator's QR beside the key, Copy the key, the code; no recovery codes, on the platform API); the sign-in and link pages' steps on `platformLogin`, `verifyPlatformMfa` and the enrolment calls; all words under `platform.*` |
| Not reused, on purpose | — | `EnrolSteps`: it runs on the tenant's enrolment API and ends with recovery codes, which operators do not have (Rules §10). Copying its look in `TotpSetup` is cheaper than making it serve two APIs. If E06 T6 makes a presentational part (QR and key, no calls) by the time E08 T1 starts, `TotpSetup` uses it instead. E08 never edits `EnrolMfaPage` or `EnrolSteps` |
| Catalogue | `login`, `enrol`, `password`, `recoveryCodes` and `invitation` move to `signIn` (`/login`, `/reset-password`, `/invitation`, `/me/security`) | The console reads none of them: its words are `platform.*` in the `platform` part. `stepUp.*` stays in core for both. If `CopyButton`'s words are not in core, T1 adds `/platform` to their part's routes |
| Shared, unchanged by both | `InputOTP` (kit), the step-up dialog (E05) | — |
| Journeys | `auth.spec`, `finding-account.spec`; in `platform.spec`, the first administrator's legs (invitation, sign-in, My security's sessions and step-up: E06 T6 and T7) | In `platform.spec`, the operator's legs (sign-in, create, suspend, resume) and the console blocks |

**One disagreement to settle (decision 7).** The E06 plan's defect E06-D17 reads NOTES "Operator console" ("the platform pages share its `AuthLayout`") as wrong, and would change it to say the console keeps `PlatformFrame`. The overview's E08 row ("sign-in and enrolment in the organisation's frame"), Rules §10 ("the same frame as the organisation sign-in") and the `OpSignIn` and `OpEnrol` boards all draw the console's sign-in in the organisation's frame.
- **Recommended:** E08 builds the boards. NOTES stays as written (T5 sharpens it: "the frame without the organisation's reads"), and E06-D17 is dropped from E06 T10.
- The operator NOTES section and the `Op*` boards are E08 T5's to edit.

If E06 restyles the frame after T1 has merged, the operator's sign-in takes the new look with no E08 change. T5 checks it then. If E06 has not landed by T5, E10 checks it.

### 3.3 Routes (T1)
- `routes/platform.tsx`: the catalogue gate (`platform` part) and the console's not-found page in `PlatformFrame`, as today. It no longer wraps every page in `PlatformFrame`.
- `routes/platform/_operator.tsx`: the session guard (as today) and `PlatformFrame` around the signed-in pages.
- `routes/platform/login.tsx`, `enrol.tsx`: `AuthFrame` with the console's brand and footer. `PlatformCard` goes.
- An operator already signed in who opens `/platform/login` goes to Organisations, as today.

### 3.4 Messages and catalogue parts
- Every new string is `platform.*`, so it lands in the `platform` part, which loads on `/platform/**` only (sign-in included). It is 1.9 KiB gzip in Arabic now and about 5 KiB expected after E08, against the 15 KiB limit. No string goes in `core` (Arabic 13.1 KiB).
- `platform-messages.ts` keeps the bar's and shared words (`platform.console`, `.nav.*`, `.bar.*`, `.signOut`, `.notServed`, `.notFound.home`, `.back`, `.cancel`, `.failed`, `.stale`). Each screen task moves its own block to a file of its own, keeping the ids:
  - T1: `signin-messages.ts` (`platform.login.*`, `.code.*`, `.enrol.*`, `.link.*`, `.signin.*`);
  - T3: `tenants-messages.ts` (`platform.tenants.*`, `.new.*`, `.tenant.*`, `.status.*`, `.col.*`);
  - T4: `platform-audit-messages.ts` (`platform.audit.*`).
- `i18n/catalogue-parts.json`: `adminKit` adds the route `/platform` (T3), for `AdminList`'s words (1.6 KiB).
- Each task records the Arabic `platform` part's size (`node web/scripts/catalogue-size.mjs`) in its log.

## 4. The pages
Rules apply throughout:
- every form is `noValidate` with "Required." under the field and the submit enabled;
- every dialog is a `FormDialog` (or `AlertDialog`) with "Not done" inside;
- phones follow the `*Phone` boards at 44 px targets.

### 4.1 Sign-in and two-step setup (T1; `OpSignIn`, `OpEnrol`)
- **`/platform/login`, step 1:** "Operator sign-in", "Platform operators only. Two-step sign-in is always required.", Email, Password and Sign in.
  - Empty fields show "Required." under the field.
  - Wrong credentials, too many attempts and failures show in "Not done", in today's words. The password is cleared after a refusal.
- **Step 2:** "Enter your code", `InputOTP` and Continue.
  - A wrong code shows "That code is not valid. Try the next one." under the boxes; too many attempts show as an alert.
  - "Sign in as someone else" ends the partial session (`platformLogout`) and goes back to step 1.
  - The note "Lost your authenticator app? Operators have no recovery codes. Ask whoever runs the platform's servers to reset your two-step sign-in." The runbook's `operator-invite` reset is that path.
  - On success Organisations opens, with no message.
- **Setup at sign-in** (`MFA_ENROLMENT_REQUIRED`, an operator who set a password and left before the authenticator): kept, on the same `TotpSetup` part as the link page.
- **`/platform/enrol#{token}`**, one page in three states:
  - **Choose your password:** for whom ("{name}, {masked email}"), "New password (at least 15 characters)", Set password. A weak password shows the server's sentence under the field. The link stays valid until a password is accepted.
    - **Built differently, on purpose (T1, recorded at T5):** the page shows its own translated sentence ("Choose a longer password that is not on a list of breached passwords and does not contain your name."), not the server's. The server writes its password refusals in English only, so in Arabic its sentence would be the one English line on the page. The page's sentence covers all three refusals (too short, breached, contains the name).
  - **Set up two-step sign-in:** the QR code beside the key, grouped in fours and in Geist Mono, with "Copy the key". Code and Continue lead to Organisations. "Cannot scan? Type this key in the app instead."
  - **This link no longer works** (unknown, used or expired): "This link is no longer valid. Ask for a new one to be generated on the server." "A link works once, and only for a short time. Whoever runs the platform's servers can make a new one." Then Go to sign in.
- **`TotpSetup`** (`features/platform/TotpSetup.tsx`): the QR code, the key, Copy, the code and Continue. It is used by both pages. Starting setup happens once per visit, as today, because a second start would replace the secret behind the QR code shown.
- **Copy** is E06 T1's `CopyButton`: the Clipboard API from a click, and "Copied" in a polite live region. Nothing goes in Web Storage. The key is never in the address.

### 4.2 Organisations (T3; `OpTenants`)
- **Header:** "Organisations" and "Each organisation has its own address and data. You see its registry entry only." New organisation is a button link; on phones it reads "New" and is named "New organisation".
- **`AdminList`:**
  - **Tabs:** All, Active, Suspended, No administrator. They are pills on phones and live in `?tab=` (`all` is the default and is not written).
  - **Filter:** "Search by name or address…" sends `q`, deferred.
  - **The table** "Organisations, by address": Name (a link), Address (the host without `https://`, Geist Mono), Status (Active green, Suspended amber), Administrator ("Yes", or "No administrator yet" in the warning text colour), Created (the date).
  - **Phone cards:** the name with the status badge, the host, then "Administrator: …".
  - **Footer:** "{n} shown", and Show more.
- **Server reads:** `status=ACTIVE|SUSPENDED` or `hasAdmin=false` by tab, with `q` (§5 E08-a). A short page from the No administrator scan still offers Show more while there is a cursor.
- **Empty states:**
  - nothing at all: the dashed box "No organisations yet." with "Create the first one. Its administrator gets an invitation by email and sets everything else up." and New organisation;
  - a filter or tab found nothing: "No organisations match." with "Try another name or address, or show all." and Show all, which clears the tab and the search.
- **No row menu.** The board has none; the actions are on the organisation's page.

### 4.3 New organisation (T3; `OpNewTenant`)
- **Layout:** a page, not a dialog ("six fields is more than a dialog should hold"). "Back to Organisations" sits above the title, with the lead "Creates the organisation and emails its first administrator an invitation."
- **The organisation:**
  - Name.
  - Address, lower-cased as typed, with the hint "3 to 63 lower-case letters, digits and hyphens. Becomes the start of the organisation's web address: {host}". The host is built from `tenantAddress` with what is typed (`your-organisation` while empty).
  - Default language: a `RadioField` of English and العربية, each in its own language.
  - Time zone: a `Combobox` of `timeZoneOptions()` with "Search time zones" and "No time zones found.", defaulting to the browser's zone.
- **Its first administrator:** the administrator's name and email.
- **"What happens"**, beside the form from 1024 px and below it on phones:
  1. You confirm it is you with a code from your authenticator app.
  2. The organisation is created at {host}, with its own data. Nobody else can see it.
  3. {email} gets an invitation to set a password.
  4. They set up two-step sign-in, then invite everyone else and set the organisation up.
  5. You see only its registry entry: name, address, status, and whether it has an administrator.

  The host and email are filled in as typed.
- **Create and invite** checks the fields first, then asks for step-up. A cancelled step-up does nothing.
  - On success: the organisation's page, and the toast "Organisation created.".
  - Field problems from the server sit under their field: the address's `FORMAT`, `RESERVED` and `TAKEN` in the server's words, the name, the time zone, the email. Anything else shows in "Not done". Cancel goes back.

### 4.4 Organisation detail (T3; `OpTenant`)
- **Header:** "Back to Organisations" above the title, the name as the heading with its status badge.
- **Actions:** Rename, then Suspend (destructive, last) or Resume. On phones they move to the "⋯" sheet titled by the name.
- **While suspended:** an amber note "Suspended since {date}. Nobody can sign in. Its background work waits until you resume it. Its data stays as it is."
- **Facts** (`dl`):
  - Address: the host, with "Copy the address" (`CopyButton`), which copies the full `address`;
  - Administrator: "Yes", or "No administrator yet";
  - Created;
  - Status changed: the date, or "Never".
- **Invite the first administrator,** only while there is no administrator: "Only possible while the organisation has no administrator. A new invitation replaces the one sent before." (made true by T2, decision 3).
  - The administrator's name and email, and Send invitation, which asks for step-up.
  - On success, the toast "Invitation sent." and a refresh.
  - A 409 shows in "Not done": "The organisation already has an administrator.", with a refresh. Field problems sit under the fields.
- **The registry-only note:** "You see the registry entry only. What happens inside the organisation is for its own administrators; platform actions are in the platform audit." The last words link to `/platform/audit`.
- **Dialogs:**
  - **Rename:** Name, with "The address stays the same.", and Save. No step-up (the server asks none). The toast "Name saved.".
  - **Suspend this organisation?:** "Nobody can sign in, everyone signed in is signed out, and its background work waits until you resume it. Its data stays as it is."
    - The field "Type its address to confirm ({slug})" is compared trimmed and lower-cased. A mismatch shows "Type the address exactly: {slug}." under the field; Suspend stays enabled.
    - Then step-up, then the toast "Organisation suspended.".
  - **Resume this organisation?:** a plain question with what happens, Resume, then step-up and the toast "Organisation resumed.".
  - **Refusals in each dialog:** a 412 or 409 (someone changed this meanwhile: "Someone changed this meanwhile. The page shows the current state.", with a reload); a 404; "That did not work. Try again.".
- **Unknown or another host's id:** the console's not-found state.

### 4.5 Platform audit (T4; `OpAudit`)
- **Header:** "Platform audit" and "What operators and platform jobs did, newest first. Organisations also see actions that concern them."
- **Filters,** a search form named "Filter the entries":
  - From and To (`DatePicker`);
  - Action starts with ("for example tenant.");
  - Clear filters, which goes back to the last seven days.
  - Period checks before asking the server, from `lib/audit-period.ts` (moved out of the organisation's `AuditPage`, decision 9): "Choose a day on or before the To day.", "At most one year at a time.".
- **The table** "Platform audit entries, newest first":
  - Time;
  - Who: `actorName`; "Not signed in" (`ANONYMOUS`) and "System" (`SYSTEM`) in muted italics (E08-D4);
  - Action, in Geist Mono;
  - Object: "Organisation · {name}" linking to its page, "Operator · {email}", or the type and id when there is no label.
  - On phones the action is the card's title.
- **Footer:** "Times are in {zone}. Organisations also see the actions that concern them, in their own audit." and Show more. The zone is the browser's, in which the page formats times (as E07 T11).
- **Empty:** "Nothing in this period." with "Try a longer period, or clear the filters." and Clear filters (E08-D3).
- **No Change column, no Details and no Export.** The board has none and today's page has none.

## 5. API changes (T2), all expand-only
| # | Change | Endpoint / view | Who may call | Audit |
|---|---|---|---|---|
| E08-a (NOTES 12) | The administrator on every row; status and administrator filters | `GET /api/v1/platform/tenants?q=&status=&hasAdmin=&cursor=&limit=`. `PlatformTenant.hasAdmin` is set on every item, list and single view. `status`: `ACTIVE` or `SUSPENDED`. `hasAdmin`: `true` or `false`. **How** (decision 1): `status` and `q` filter in SQL over `tenancy_tenant`; presence comes from `TenantProvisioning.adminPresence(ids)`, one read-only, non-locking tenant transaction per listed tenant, returning a Boolean each. With `hasAdmin`, the server walks the registry in slug order until the page is full or 500 tenants have been checked, and returns the cursor where it stopped (the page may be short). `limit` clamps to 100 | Operators (`operator` rule) | None (a read) |
| E08-b (decision 2) | What counts as an administrator | An account holding the tenant administrator role whose status is ACTIVE or LOCKED. One rule, in `TenantProvisioning`, for the list, the single view and the invitation guard | — | — |
| E08-c (X12) | The full address | `PlatformTenant.address`: `TenancyProperties.publicUrl(slug)`. `PlatformSession.tenantAddress`: the template with `{slug}` (`https://{slug}.<base domain>`, or the install's `publicUrlTemplate`), in every session state | Operators. `tenantAddress` also anonymous on the console's host (it reveals only the base domain the console already answers on) | None |
| E08-d (NOTES 13, X11, X12) | Names on platform audit entries | `PlatformAuditEvent.actorName` and `actorEmail` (for `PLATFORM_OPERATOR` entries whose operator exists). `objectLabel`: the organisation's **current** name for `tenant`, the operator's email for `operator` (decision 6). Two set reads per page: the registry by ids in platform scope, operators by ids. Nothing is read from inside a tenant | Operators | None |
| E08-e (decision 3) | One first-administrator invitation at a time | `POST /platform/tenants/{id}/first-admin` to a different address withdraws, in the same tenant transaction, every pending (INVITED) account holding the tenant administrator role: it is deactivated and its links stop working. The same address is re-sent, as today. No contract change | Operators, with step-up (unchanged) | The withdrawal goes in the tenant's chain, the operator as actor (`identity.user.deactivated` with `reason: FIRST_ADMIN_REPLACED`); the platform chain records `tenant.first_admin.invited` as today, naming no person |

- **No table and no migration.** Tenancy and RLS are unchanged: the presence check runs in each tenant's own context through the one platform class allowed to open it (ArchUnit). The labels read `tenancy_tenant` under `platform_read` and the operator table.
- **Authorisation:** `authz/e07-platform.yaml` gains cases for the new parameters (`status`, `hasAdmin`). A tenant session on the console's host and an operator session on a tenant host stay refused (`OperatorPathIT`).
- **Contract:** regenerated with `./gradlew updateContract` and `pnpm --filter web generate:api`. Every addition is optional or a new query parameter, so old clients are unaffected.
- **ADR-0031** gains an amendment: admin presence on the list through `TenantProvisioning`, what counts as an administrator, and one first-administrator invitation at a time. No new ADR.

## 6. Who may do what
Only a signed-in operator (complete session, `MEMO_OPERATOR`, on the console's host) reaches any console page or endpoint (`@OperatorOnly`, `operator` rule). Within the console:

| Action | Needs | Server's guard | UI's guard |
|---|---|---|---|
| See Organisations, an organisation, Platform audit | An operator session | `operator` | Session guard on `_operator` |
| Create an organisation | Step-up | `OperatorStepUp.require()` | "What happens", then the code |
| Rename | — | If-Match | The dialog |
| Suspend | Step-up | If-Match, `OperatorStepUp.require()` | Type the address, then the code |
| Resume | Step-up | If-Match, `OperatorStepUp.require()` | "Resume this organisation?", then the code |
| Invite the first administrator | Step-up; no administrator (decision 2) | `OperatorStepUp.require()`, the 409 guard | The section only while there is none |

## 7. Performance budget
| What | Budget | Volumes | How |
|---|---|---|---|
| `GET /platform/tenants`, a page of 50, any tab but No administrator | p95 ≤ 250 ms | 500 organisations | Keyset by slug (unique index); `status` and `q` in SQL; 50 read-only presence checks on the role-grant index |
| `GET /platform/tenants?hasAdmin=false` | p95 ≤ 800 ms | 500 organisations, 10 % without an administrator | At most 500 checks per request; the cursor carries on |
| `GET /platform/audit`, a page of 50 | p95 ≤ 200 ms | 100,000 platform entries over a year | The existing chain query; labels from two `IN` reads |
| The console's pages | First route unchanged (NFR P5 ≤ 250 KB gzip). The console's route chunks are recorded at T5. The Arabic `platform` part stays ≤ 15 KiB (about 5 expected) | — | No string in `core`; `adminKit` on `/platform` |

**When to revisit:** past about 1,000 organisations, a stored flag on the registry (decision 1 B) replaces the per-tenant checks.

## 8. Design defects (fixed in the boards or NOTES at the close, T5; recorded in the log)
| # | Where | Problem | Fix |
|---|---|---|---|
| E08-D1 | `OpSignIn`, `OpEnrol` (both) | The footer's example address is a real organisation's from the list (`meghna-leasing`), on a page anyone can open | A placeholder on the configured address (`your-organisation.…`); a sign-in page never names an organisation |
| E08-D2 | `OpTenant` (both) | "A new invitation replaces the one sent before." is not what the server does for a different address | Made true by T2 (decision 3); "active administrator" becomes "administrator" (decision 2) |
| E08-D3 | `OpAudit` (both) | The `empty` tweak "No entries yet" cannot happen: the viewer's own sign-in is an entry and the default period is the last seven days | Only "Nothing in this period."; NOTES says so |
| E08-D4 | `OpAudit`, Rules §10 | No entry for platform jobs; Rules names only "Not signed in" | "System" in muted italics, as on the organisation's Audit (E07 T11); Rules §10 gains it |
| E08-D5 | `OpAudit` (both) | Object words in lower case ("organisation · …") | The organisation Audit's form: "Organisation · Rupsha Cooperative", "Operator · …" |
| E08-D6 | `OpTenants`, `OpTenant`, `OpNewTenant` | The address drawn as `{slug}.memo.[domain]` | The configured address without `https://`; Copy copies the full address; an install's own template shows as configured |
| E08-D7 | `OpTenantsPhone`, `OpTenantPhone`, `OpNewTenantPhone`, `OpAuditPhone` | The two links drawn in a row under the bar at 390 px | The bar E03 T7 built: the row from 640 to 1023 px, the "⋯" sheet on phones |
| E08-D8 | `OpSignIn` (both) | The code screen shows "Sign in as someone else" without saying it ends the half-finished sign-in | Built as drawn (it ends the partial session); NOTES gains one line |

## 9. What the boards leave out, kept
- **Sign-in:**
  - setup at sign-in for an operator who set a password and left before the authenticator;
  - "The platform console is not available at this address." on a host without the console;
  - the rate-limit sentence;
  - the breached-password refusal on the link.
- **The frame:** the signed-out notice, the offline bar, the not-found page with "Go to Organisations" (E03).
- **Organisations:** loading and section-error states; the address's reserved names (`admin`, `www`, `api`, `mail`, `static`) as the server's `RESERVED`.
- **The detail:** a 404 for an unknown organisation; the 412 reload after a stale version; the organisation's own chain recording rename, suspend and resume (the board's footnote).
- **Platform audit:** the period checks of the organisation's Audit and the server's 400 for a period over a year.

## 10. Tests and guards
- **Component:**
  - `signin.test.tsx` (T1): the steps, errors under fields and in "Not done", Sign in as someone else, setup on the link page, the expired link, Copy, no request outside `/api/v1/platform/**`;
  - `tenants.test.tsx` (T3): tabs to query, both empties, phone cards, each dialog's refusals, the typed address, step-up after confirmation, cancelled step-up;
  - `platform-audit.test.tsx` (T4): the filters, the period checks, Who and Object, links;
  - the bar's three cases stay in `platform.test.tsx`;
  - axe on each.
- **Backend:**
  - `PlatformTenantsIT` extended: the filters; presence with an ACTIVE, a LOCKED, an INVITED-only and a DEACTIVATED administrator; `address`; one invitation at a time; no tenant field beyond the registry's.
  - `PlatformAuditIT` (new): labels and names; no tenant user's name or email in any field after create, invite, rename, suspend and resume.
  - `TenantProvisioningIT`: the new rule.
  - `PlatformTenantsPerformanceIT`: 500 organisations.
  - `authz/e07-platform.yaml`, `OpenApiContractTest`; ArchUnit unchanged.
- **E2E:**
  - `platform.spec.ts`: the operator's sign-in in the new frame; create; suspend by typing the address; resume; the tabs; the detail on a phone; the audit's links.
  - At T5, the 390 / 800 / 1280 / 1440 px pass in English and Arabic, light and dark, with the keyboard, axe, the CSP fixture and 400 %.
  - The first administrator's legs are E06's.
- **Visual:** `e2e/visual/platform.spec.ts` (new at T5, mocked API): sign-in at both steps, the link page's setup, Organisations, New organisation, the detail with the Suspend dialog, Platform audit; desktop and phone, light and dark, English and Arabic.

## 11. Files shared between tasks
| File | Tasks | How |
|---|---|---|
| `features/platform/platform-messages.ts` | T1, T3, T4 | Each moves its own block into its own file, ids kept; the bar's and shared words stay (§3.4) |
| `features/platform/platform.test.tsx` | T1 (bar cases kept, sign-in out to `signin.test.tsx`), T3 (`tenants.test.tsx`), T4 (`platform-audit.test.tsx`) | Split by area |
| `routes/platform.tsx`, `routes/platform/_operator.tsx`, `login.tsx`, `enrol.tsx`, `features/platform/PlatformFrame.tsx` (`PlatformCard` removed) | T1 | T3 and T4 do not touch them |
| `routes/platform/_operator/{index,tenants.new,tenants.$tenantId}.tsx` | T3 | — |
| `routes/platform/_operator/audit.tsx` | T4 | — |
| `features/auth/AuthLayout.tsx` | E06 T6 owns; E08 T1 adds the `AuthFrame` seam only if E06 T6 has not merged | The second to merge adapts; no restyle by E08. E08 does not edit any other `features/auth/**` file |
| `components/ui/copy-button.tsx` (E06 T1) | T1, T3 use | Used as it is; a change goes to E06 |
| `i18n/catalogue-parts.json` | E06 T1 adds its parts; E08 T3 adds `/platform` to `adminKit` (and T1 to `CopyButton`'s part if that is not core) | One-line route additions; no part is added or renamed by E08 |
| `features/admin/AuditPage.tsx` (E07's) | T4: imports only, the helpers moved to `lib/audit-period.ts` | No behaviour change; `audit.test.tsx` stays green |
| `i18n/messages/en.json`, `ar.json` (and the pseudo-locales) | T1, T3, T4 | `pnpm --filter web i18n` after merging; `ar.json` by unioning keys |
| `contracts/openapi.json`, `web/src/api/generated/**` | **T2 only** | Never hand-merged: after merging `master`, regenerate |
| `backend/src/test/resources/authz/e07-platform.yaml`, `docs/adr/0031-platform-operator-path.md` | T2 | — |
| `e2e/smoke/platform.spec.ts` | T1 (sign-in steps, a `signInOperator` helper), T3 (suspend leg, the pages), T4 (the audit block), E06 (the first administrator's legs) | Each edits its own legs and appends its blocks; whichever of T3 and T4 merges after T1 uses its helper |
| `e2e/visual/platform.spec.ts` (new), the baselines, `docs/design/web-ui/**`, `docs/runbooks/platform-operators.md` | T5 only | — |
| This folder's `log/` | all | One file per task (`log/TNN.md`) |
