# E02 App foundations — tasks

Lane 2, one branch, one PR with the Android parts of E03 and E04. The iPhone and iPad app has its own lane.

| Task | What | Done when |
|---|---|---|
| T1 | The `mobile/` build, the core, ADR-0091 and ADR-0092 | The core's tests pass; its iOS code compiles; the framework links on the Mac |
| T2 | Android: keys, secrets, sealer, app lock | Tests on Robolectric and, for the Keystore, on an emulator |
| T3 | Android: connecting, scanning, signing in, turning on fingerprint | Boards 1 and 10 |
| T4 | CI: core and Android jobs, `ci/changes.sh`, licences | A change under `mobile/` runs them, one elsewhere does not |

## Acceptance
- Given an address that is not Memo & Meetings, when it is entered, then the screen says so and keeps what was typed.
- Given a phone that was removed, when the app next calls the server, then everything saved is erased and the screen says it was signed out.
- Given the app was left for more than a minute, when it is opened, then it asks for a face, a fingerprint or the phone's code first.
