---
status: accepted
date: 2026-12-30
deciders: Product owner (phase 6 overview approved 2026-12-30), Claude (agent)
---

# 0089 — Phone sign-in: opaque tokens bound to a device key, issued by the backend (amends ADR-0023)

## Context and problem statement
The iPhone and Android apps need a sign-in that lasts weeks, ends at once when a phone is lost, and is worth nothing when copied. The web's session cookies do not fit an app. Organisations host the server themselves, so the app knows no address when it is built.

## Decision drivers
- Removal must work at the next request
- A stolen token must be useless on another device
- One sign-in page, with the organisation's two-step rule
- No paid store account needed; no second server to run

## Considered options
1. Spring Security's authorization server inside the backend, with opaque tokens in PostgreSQL bound to a device key (DPoP)
2. The same with signed JWT access tokens
3. The web's session cookie inside the app
4. A separate identity server (Keycloak)

## Decision outcome
Option 1.
- **Flow:** authorization code with PKCE in the system browser. Our own page `/connect-app` asks the person, always, with a fresh step-up; the library's token address does the exchange and the renewal.
- **Redirect:** a private-use scheme. Claimed HTTPS links need the address at build time and a paid Apple account.
- **Binding:** the code, the access token and the refresh token all belong to a P-256 key that never leaves the phone (RFC 9449).
- **Tokens:** 256 random bits, only hashes stored, looked up on every request inside the host's organisation. Access 10 minutes; refresh rotates on use, 30 days unused, 90 days in all. A refresh token that comes back later than 60 seconds after its use ends the device; within them it is a lost answer and works.
- **Reach:** an app token opens a listed part of the API. Administration and account security stay on the web.
- **One rule for ending:** whatever signs a person out everywhere ends their phones.

### Consequences
- Good: removal is immediate, with no key rollover, token list or cache to keep in step.
- Good: every existing permission, step-up and audit rule applies, because a phone's request carries the same principal as a session.
- Bad: one indexed read per app request.
- Bad: proofs replayed on another node within the clock window are not caught; that needs TLS traffic in clear.
- Follow-up: an organisation's own identity provider (Phase 1b) signs in on the same page; nothing in the app changes.

### Confirmation
`AppSignInIT`, `AppDeviceEndingIT`; threat model of phase 6 E01.
