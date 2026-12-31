# E05 Security checks and close — tasks

| # | Task | Done when | Status |
|---|---|---|---|
| T1 | Server, shared core and Android against MASTG v2 (L2): review, static analysis, fixes, checklist | Every row has an answer; no high finding open | built 2026-12-31 |
| T2 | The same for the iPhone and iPad app | Its rows are filled in | built 2026-12-31; other companies' keyboards wait for the owner |
| T3 | Journeys on an emulator and a simulator against a real server: connect, read, approve, return, resubmitted round, lost reply, removed phone, offline | They run in CI (Android) and on the Mac (iOS) | built 2026-12-31 |
| T4 | Remote wipe proven: nothing readable after removal, with and without contact | Recorded in the checklist | built 2026-12-31 |
| T5 | TalkBack and VoiceOver, large text, mirroring | Findings fixed | automatic checks built 2026-12-31; a person with TalkBack and VoiceOver comes with T6 |
| T6 | The owner's phones: a short script. Before it: the Firebase project, and the first real message | The owner says it is good; M4a | |

## What T1 changes
- **API:** `phoneScreenshots` in the security settings (`security.app.screenshots`, allowed by default) and `screenshotsAllowed` in `GET /api/v1/app/device`. An address the apps need and `AppReach` lacks answers 403 `not-in-app`: add it there.
- **Core:** `confirming.screenshotsAllowed`, false until the server has said yes.
- **Threats** and what stops them: `docs/security/masvs-checklist.md`; pinning and rooted phones: ADR-0094.
