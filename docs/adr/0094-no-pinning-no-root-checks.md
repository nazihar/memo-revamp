---
status: accepted
date: 2026-12-31
deciders: Product owner (2026-12-31, "Leave both out for now"), Claude (agent)
---

# 0094 — The first phone apps neither pin certificates nor look for rooted phones

## Context and problem statement
`MASTER_PLAN.md` (Phase 6) lists certificate pinning and jailbreak or root signals. One app from the store serves every organisation, each with a server, a certificate and a renewal date of its own.

## Considered options
1. Neither, for now
2. Refuse phones that look rooted or jailbroken, no pinning
3. Both

## Decision outcome
Option 1.
- **Pinning:** the app cannot know the certificates of servers it has never met, and a pin that is out of date locks a whole organisation out until it updates the app. Instead: HTTPS only, the phone's own list of authorities (none that a person added), and on Android 16 and later only certificates found in the public logs.
- **Rooted phones:** such a check can be hidden from, and refuses some honest phones. OWASP keeps it in its optional resilience profile and says that leaving it out is no weakness by itself. What a stolen or changed phone could do is limited elsewhere: keys that never leave the secure hardware, tokens bound to them, a fresh confirmation for each decision, removal from the server.
- Attestation by Apple or Google needs their paid or hosted services, so it is left out as well.

### Consequences
- Good: nobody is locked out by a certificate renewal or a wrong guess about their phone.
- Bad: an authority that the phone trusts could be misused, although a public log would show it. MASTG-TEST-0242 stays an accepted exception to L2.
- Bad: on a rooted phone, what is on the screen is only as safe as the phone.
- Another look when an organisation manages its phones: its device management can refuse rooted phones and give the app a pin with the server's address.

### Confirmation
`docs/security/masvs-checklist.md`.

## More information
Accessed 2026-12-31:
- https://mas.owasp.org/MASVS/11-MASVS-RESILIENCE/
- https://developer.android.com/privacy-and-security/security-config
