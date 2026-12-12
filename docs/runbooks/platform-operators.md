# Runbook — platform operators and the operator console

For the people who run a memo installation: creating organisations, suspending them, and managing operator accounts. Background: ADR-0031 (operator path, with its 2026-12-06 amendment), ADR-0033 (audit export), `docs/plan/phase-1a-minimum-core/epic-07-tenant-admin/design.md`, and the redesigned console: `docs/plan/web-redesign/epic-08-operator-console/design.md`.

## Where the console is
| Setting | Default | Notes |
|---|---|---|
| `MEMO_PLATFORM_HOST` | `admin.<MEMO_TENANCY_BASE_DOMAIN>` in multi-tenant mode; none in single-tenant mode | DNS and TLS must cover it. No organisation may use the slug `admin` (also refused: `www`, `api`, `mail`, `static`) |
| `MEMO_PLATFORM_ENABLED` | `true` | `false` removes the console everywhere |
| `MEMO_PLATFORM_PUBLIC_URL` | `https://<host>` | Only for the enrolment link the bootstrap command prints |

The console lives at `https://<host>/platform`. Its API (`/api/v1/platform/**`) answers only on that host; organisation pages and APIs answer 404 there, and the console answers 404 on organisation hosts.

Proxies: forward the `Host` header unchanged (our nginx and Caddy do). Kubernetes: set `platform.host` in the Helm values; the ingress gets a rule for it. Caddy (dev): the edge serves `admin.<dev host>` next to the dev host.

## The first operator (and resetting one)
Operators are not organisation users. The first one is created on the server with the backend image's command mode:

```sh
# Compose (on-prem or dev VM), from the install directory:
docker compose run --rm backend operator-invite owner@example.com "Owner Name"
# Kubernetes:
kubectl run memo-operator-invite --rm -it --restart=Never --image=<backend image> --env-from=... -- operator-invite owner@example.com "Owner Name"
```

The command prints a one-time link (24 hours) to its own output, never to the log. Open it: the same page asks for a password (at least 15 characters, not on a list of breached passwords, not containing the name), then shows the QR code beside the key ("Copy the key" copies it) and asks for a code from the authenticator app; Organisations opens after it. Two-step sign-in is always required for operators. A used or expired link says "This link no longer works". Scan the QR code into two apps (for example a phone and a password manager), so losing one device does not need a reset.

Running the command again for an existing operator **resets** them: password and authenticator are cleared, their sessions end, and a new link is printed. This is also the recovery path for a lost authenticator (operators have no recovery codes in Phase 1a).

Non-production installs seed a demo operator `operator@demo.example` with the demo password and TOTP secret from `.env`.

## Sign-in rules
- The sign-in at `https://<host>/platform/login` looks like an organisation's sign-in (language and theme at the top, "Platform administration" in the card) but reads only the platform API. Its footer gives an example organisation address, `your-organisation` on the configured address; it never names a real organisation.
- Password, then a TOTP code. "Sign in as someone else" on the code step ends the half-finished sign-in. An operator who set a password but left before the authenticator is asked to set it up at the next sign-in.
- Five wrong passwords in a row lock the operator for 30 minutes. Rate limits: 10 sign-ins per email address in 15 minutes, 20 per network address per minute, and 5 codes per operator per minute.
- Sessions end after 15 minutes without activity and 8 hours at most. The cookie `MEMO_OPERATOR` is sent only to the console's host.
- Creating an organisation, suspending, resuming and inviting a first administrator ask for a fresh code (valid 5 minutes).

## Organisations
- **Organisations** lists every organisation with its address, status and whether it has an administrator. The tabs All, Active, Suspended and No administrator ask the server (the address keeps the tab, e.g. `?tab=no-admin`); the search matches the name or address.
- **Addresses** are shown without `https://`, built from the install's tenant address (`https://{slug}.<MEMO_TENANCY_BASE_DOMAIN>`, or its `publicUrlTemplate`). "Copy the address" copies the full address.
- **Create:** name, address (slug), default language, time zone, and the first administrator's name and email; "What happens" beside the form says what follows. Create and invite asks for a code. The administrator gets an invitation email (the platform relay sends it; configure `MEMO_SMTP_*`).
- **What counts as an administrator:** an account holding the organisation's administrator role that is active or locked (a lockout after wrong passwords ends on its own). An invited account that never accepted, or a deactivated one, does not count.
- **Invite the first administrator again:** possible only while the organisation has no administrator (for example the invitation expired after 7 days). A new invitation replaces the one sent before: inviting a different address withdraws the pending invitation (its account is deactivated and its link stops working, recorded in the organisation's own audit with the operator as actor and the reason `FIRST_ADMIN_REPLACED`); inviting the same address sends it again. Once someone has accepted, the platform can no longer place accounts in the organisation.
- **Suspend:** type the organisation's address to confirm, then a code. Every request to the organisation's host answers 403 and shows "This organisation is suspended"; everyone is signed out at once; its background work (mail, scans) waits and resumes on its own an hour after **Resume**, at the latest.
- **Resume:** confirm, then a code.
- **Rename:** changes the display name only, with no code. The address cannot change.
- If someone else changed the organisation meanwhile, the dialog says so and the page shows the current state; try again.

What operators see: the registry entry (name, address, status, dates, whether an administrator exists). Operators cannot read organisation data; the database refuses it (row-level security in platform scope). Whether an organisation has an administrator is checked inside each listed organisation, read-only, through the one platform class allowed to open it.

## Audit
- Every operator action is in the **platform audit** (console → Platform audit), newest first, by default the last seven days. Filter by From and To (at most one year at a time) and "Action starts with" (for example `tenant.`); Clear filters returns to the last seven days. Times are in the browser's time zone.
- **Who** is the operator's name, looked up when the page is read; "Not signed in" (a failed sign-in) and "System" (platform jobs, the bootstrap command) in italics; "An operator no longer here" when the operator was removed. **Object** names the organisation by its current name (linked to its page) or the operator by email; other objects show their type and id.
- Actions that concern an organisation (created, renamed, suspended, resumed, first administrator invited) are also in that organisation's own audit, with the actor `Platform operator`.
- Organisations export their audit as a verifiable ZIP (Administration → Audit → Export). The file contains `VERIFY.md` with the steps; anchors live in the `records` bucket under `audit-anchors/<tenant id>/`.

## Status
- **Status** (console → Status, `/platform/status`) shows every service of the platform (database, object storage, document server, malware scanner, mail) as working, not working or not set up on this server, with what users cannot do while one is down. It checks again every 15 seconds and on **Check again**; answers are at most a few seconds old.
- Only operators see it (ADR-0016 amendment 2026-12-12). Users and organisation administrators have no status page; where a service they need is down, the screen refuses with its own words (for example an upload while the malware scanner is down).
- The public `GET /api/v1/health` says only the overall state (UP, DEGRADED, or DOWN with 503); the deploy script and monitoring can poll it. The management port (8081) keeps the liveness and readiness probes.

## Troubleshooting
| Symptom | Cause | Fix |
|---|---|---|
| Console shows "not available at this address" | Host is not `MEMO_PLATFORM_HOST`, or the console is off | Check the variable and DNS; restart the backend after changing it |
| Enrolment link says it is no longer valid | Used, older than 24 hours, or a newer link was printed | Run `operator-invite` again |
| Operator locked | Five wrong passwords | Wait 30 minutes, or reset with `operator-invite` |
| Invitation mail never arrives | No platform relay | Set `MEMO_SMTP_*`; check the organisation's Administration → Email (`/admin/email`), Recent emails (Failed tab), once it has an administrator |
| "No administrator yet" although someone accepted | Their account was deactivated, or a different address was invited since (which withdraws the earlier invitation) | Ask the organisation; if nobody can sign in as administrator, invite one again |
| The No administrator tab is slow, or shows Show more with few rows | Each listed organisation is checked inside it, up to 500 per request | Expected beyond a few hundred organisations; press Show more. Past about 1,000 organisations, see the E08 design's "When to revisit" |
| Organisation still reachable right after suspension | Another node cached the host for up to a minute while the database notification was delayed | Wait a minute; check the backend log for the cache listener |
