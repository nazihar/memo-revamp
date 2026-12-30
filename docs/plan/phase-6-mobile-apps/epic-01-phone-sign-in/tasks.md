# E01 Phone sign-in and devices — tasks and tests

One lane, one branch, one PR.

| Task | What | Tests |
|---|---|---|
| T1 | Tables, connecting, tokens, renewal, `AppReach`, evidence, live streams | Whole flow over HTTP; every refusal in the threat model; reuse; lost answer; other organisation; expiry with a moved clock; audit |
| T2 | Biometric key and step-up; the setting | A real P-256 key signs; wrong key, reused and expired challenge, other device, setting off, stale enrolment |
| T3 | Lists and removal, for the person and the administrator; every "sign out everywhere" ends phones | One test per way of ending; matrix rows |
| T4 | Web pages | Component tests; one e2e: connect, see it listed, remove it |
| T5 | Security review, ASVS rows, STATUS, PR | |

## Acceptance
- **Connect:** given a signed-in person with a fresh step-up, when they press Connect, the app gets a code that works once, only with its own key.
- **Decide:** given a connected phone with a confirmation inside the approval window, an approval succeeds and its record names the device; outside it, 401 `step-up-required`.
- **Remove:** given a removed phone, its next call is 401 and its next renewal `invalid_grant`.
