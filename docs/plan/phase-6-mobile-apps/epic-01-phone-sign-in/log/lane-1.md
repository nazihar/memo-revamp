# E01 phone sign-in: what was built (2026-12-30)

## Built
- **Server (T1 to T3):** connecting, tokens bound to the phone's key, renewal, `AppReach`, Face ID or fingerprint as a fresh confirmation, the lists and removal, and every "sign out everywhere". Migration `identity/V8`. Decisions of memos, minutes and signatures record the device.
- **Web (T4):** `/connect-app`; "Connect a phone or tablet" and "Your phones and tablets" on My security; the same list on a person's page in Administration; two security settings (Face ID or fingerprint; days a memo stays readable without a connection, 0 to 30, 7 by default).
- `GET /app/device` carries `savedMemoDays` (asked by lane 2).

## Different from the plan
- iOS tells an app only the model, so the connect page names it: "Farhana's iPhone". Android's own name stays.
- The connect page keeps an "Open the app" button after Connect, in case the browser holds the way back.
- `AppDeviceEndings` was split from `AppDevices` (at most 11 functions a class).

## Tests
- `AppSignInIT`, `AppBiometricIT`, `AppDeviceEndingIT`; matrix file `p6-e01-app-devices.yaml`; the identity, live, signature and memo review suites.
- Web: `connect-app.test.tsx`, My security, the person's page, the settings. Browser: `phone-connect.spec.ts` connects a phone, reads with it, removes it.

## Security review
Read against `threat-model.md`, with the races between renewing, connecting and ending. One thing found and fixed: the note sheet, the timeline and the printed records said "password and authenticator" for a decision confirmed with a face; they now say so, and only when the face is the latest confirmation (`AuthenticationContextTest`). Known and accepted: a proof could be replayed once on another node within the clock window (S5); a person who sets up two-step sign-in by choice keeps a phone that signed in with the password alone, as the web's own rule is.

## For the next task
- E04 adds push and the removal message. A new address for the apps is opened in `AppReach`.
- `TestPhone` (backend) and `e2e/phone.ts` (browser tests) act as a phone.

## Found on the first real phone (2027-01-02)
- The web container told the backend `http` behind a TLS edge, so the proof of every phone was refused at the token address ("Signing in was not finished"). The tests talk to the backend without TLS. Now nginx passes the edge's scheme on, and `ci/image-smoke.sh` checks it for each API route.
