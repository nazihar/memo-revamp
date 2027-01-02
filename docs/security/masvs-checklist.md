# OWASP MASVS checklist: the phone apps

> Target: **L2** of OWASP MASTG v2.0.0, its profile for apps with sensitive data, plus the privacy profile (P). The resilience profile (R) is optional and not a target (ADR-0094). Numbers are MASTG tests, without the prefix `MASTG-TEST-`; tests that OWASP has only announced ("placeholder") are named where they already have an answer.
>
> Status: `met`, `accepted` (a known exception, with its reason), `partial`, `planned`, `n/a (reason)`. The server's own rows are in `asvs-checklist.md`.
>
> **Review of 2026-12-31 (Phase 6 E05):** the server's side, the shared core and Android, by reading the code against each test and by a static analysis of the release build with MobSF 4.7.2. No high finding is open. The iPhone and iPad app was read the same day.

## Android

| Group | Tests | Status | Evidence |
|---|---|---|---|
| Storage: nothing outside the app's own folder | 0200, 0201, 0202 | met | No storage permission (`ci/android-manifest-check.mjs`), no use of shared storage |
| Storage: nothing readable at rest | 0207, 0287, 0304–0306 | met | Tokens and saved memos are sealed with AES-256-GCM under Keystore keys (ADR-0089, ADR-0092): `VaultTest`, `KeystoreTest`. No preferences file, DataStore or database |
| Storage: no logs | 0203, 0231 | met | No log call in our code; the core has no HTTP logging |
| Storage: no backup | 0216, 0262 | met | `allowBackup` off (checked in CI), every domain excluded, and files live in the no-backup folder |
| Crypto: random numbers | 0204, 0205 | met | `SecureRandom` for keys, nonces, PKCE and `state`; other uses are in libraries' animations and similar |
| Crypto: algorithms, modes, key sizes | 0208, 0221, 0232, 0350 | met | AES-256-GCM, P-256 with SHA-256. The analysis reports AES-CBC in `androidx.biometric`; memo never calls that part |
| Crypto: keys | 0212, 0307–0310, 0312 | met | No key in the code. Each key has one purpose and never leaves the Keystore; a new key and a counter per saved file, so no nonce repeats (`VaultTest`). The provider named is only the Android Keystore |
| Sign-in: biometrics | 0326–0330 | met | A decision needs a signature by a key that only a strong biometric unlocks, for each use, and that a new finger or face makes invalid (ADR-0090, `AppBiometricIT`). The way around it is the six-digit code, checked by the server. The lock after a minute away also takes the phone's PIN: it guards the screen, not decisions |
| Sign-in: the phone has a screen lock | 0247, 0249 | met | Without one no memo is shown (`ConnectTest`) |
| Network: TLS only | 0217, 0218, 0233–0235, 0237–0239 | met | Cleartext off in the network configuration; the only `http` addresses in the code are for debug builds on a developer's own computer. Protocols are the platform's |
| Network: certificates | 0282, 0283, 0285, 0286 | met | No trust manager or host name check of our own; only the system's authorities. Android 16 and later also want the certificate in the public logs |
| Network: pinning | 0242, 0243 | accepted | ADR-0094: one app for many organisations, each with its own certificate |
| Network: Google's security provider | 0295 | accepted | Not used, so that TLS does not depend on Google Play services. The oldest supported version, Android 10, has TLS 1.3 in the system |
| Platform: other apps' windows over ours | 0340 | met | Hidden from Android 12 on; on 10 and 11 a press through one does not count, also in sheets and questions (`OnlyDirectTouches`) |
| Platform: screenshots and the list of open apps | 0289, 0291, 0292–0294 | met | The list never shows a memo. Screenshots are the organisation's choice and off until its server has said yes; before Android 13 always off (`GuardTest`, `AppBiometricIT`). Sheets take over the page's rule |
| Platform: the keyboard | 0258 | met | Every field asks the keyboard not to learn (`GuardTest`); the code's field is a number field without suggestions |
| Platform: secrets in fields | 0316 | accepted | The six-digit code is shown while it is typed. It works once, for a short time; passwords are only typed in the browser |
| Platform: notifications | 0315 | met | Only a count (ADR-0093, `PushIT`, `PushTest`) |
| Platform: doors to other apps | 0339, 0355–0357, 0364–0366, 0372, 0374, 0375, 0381 | met | One activity is open; two receivers of libraries are open only to the system and to Google's services; no content provider is open. All checked in CI (`ci/android-manifest-check.mjs`). No secret travels in an intent |
| Platform: links into the app | 0393, 0394 | met | The one address the app answers is its sign-in return: taken only with the `state` of a sign-in this phone began, and worthless without its PKCE secret (RFC 8252; `ConnectTest`: another app's answer). App links need a fixed domain, which an app for many servers does not have |
| Platform: web views | 0250–0253, 0284, 0320, 0334, 0398–0400 | n/a (none) | Signing in happens in the browser; documents are drawn as pictures |
| Code: dependencies | 0272, 0274 | met | SBOM of the released app, licences and Trivy on every pull request |
| Code: updates | 0245, 0382, 0392 | met | The server names the oldest version it takes; an older app stops and points to the store (`ConnectTest`). Oldest system: Android 10 |
| Code: untrusted data | 0337 | met | Only JSON into fixed types; no Java deserialization |
| Code: native libraries | 0222, 0223 | met | All from libraries, with PIE, canaries and full RELRO (MobSF) |
| Privacy | 0206, 0254–0257, 0318, 0319 | met | Camera (connect code) and notifications are asked for when needed; no trackers (MobSF: 0); Firebase only for notifications, its measuring off. New permissions fail the build |

## Shared core and server

| Requirement | Status | Evidence |
|---|---|---|
| A phone's token opens only what the app does | met | `AppReach`, narrowed to the addresses the screens use (`AppSignInIT`: reaches what is listed and nothing else) |
| A stolen token is worthless without its phone | met | Bound to a key in secure hardware (DPoP), short-lived, replaced at every renewal; reuse ends the phone (`AppSignInIT`) |
| A removed phone erases itself | partial | Keys, tokens and saved memos go at the next contact, one failing step does not keep the others (`ConnectionTest`; on Android 10 and 16 with real keys: `JourneyTest`). Without contact, saved memos can no longer be read after the organisation's number of days, and their files go at the app's next start. To do: the same on an iPhone and on real phones |

**Accepted:** saved memos past their time are not erased by a timer while the app stays closed. They are sealed under a key that only the unlocked phone gives to the app.

**Accepted:** a device key that refuses for good without the phone saying why looks like no connection: the app cannot tell it from a refusal that passes, and ending the sign-in would erase the saved memos for nothing. It lasts until the person signs out and in again. A key that is missing, or that the phone says is lost, ends the sign-in at the next call. On an iPhone or iPad, "corrupted" while signing counts as a refusal too, because developers report that code after a lock or a restart; "corrupted" when the stored key is opened means that it is lost.

## iPhone and iPad

Read on 2026-12-31 with the iPhone's notifications (PR 436). A removed iPhone or iPad keeps no file and no secret: `ServerTests` looks at the app's folder and the Keychain from outside the app.

| Group | Tests | Status | Evidence |
|---|---|---|---|
| Storage: nothing readable at rest | 0299–0302 | met | Tokens are in the Keychain, for this device only; saved memos are sealed with AES-256-GCM under a key that only the unlocked device gives (`PartsTests`). The settings file holds three yes-or-no marks. Documents are opened in memory |
| Storage: nothing shared | 0303, 0388 | met | No file sharing, no app group, no Photos |
| Storage: no logs | 0296, 0297 | met | No log call in our code; the core has no HTTP logging. The network session keeps no cache, cookies or passwords (`platformEngine`) |
| Storage: no backup | 0215, 0298 | met | The folder is marked, and its key never leaves the device. A new installation erases what the Keychain kept of an old one |
| Crypto: random numbers | 0311, 0349 | met | `SecRandomCopyBytes`; the Secure Enclave and CryptoKit make their own |
| Crypto: algorithms, modes, key sizes, keys | 0209–0211, 0213, 0214, 0317 | met | AES-256-GCM, P-256 with SHA-256, all from CryptoKit. No key in the code; the two signing keys are made in the Secure Enclave and cannot leave it |
| Sign-in: biometrics | 0266–0271 | met | A decision needs a signature by a key bound to the present faces or fingers (`biometryCurrentSet`, ADR-0090); the way around it is the six-digit code, checked by the server. The lock after a minute away also takes the device's passcode: it guards the screen, not decisions. A real Face ID: E05 T6 |
| Sign-in: the device has a passcode | 0246, 0248 | met | Without one no memo is shown |
| Network: TLS only | 0321–0323, 0342–0345, 0348 | met | No exception to App Transport Security, and only the system's `URLSession`; `http` only in debug builds |
| Network: certificates | 0396 | met | No check of our own replaces the system's |
| Network: pinning | 0385 | accepted | ADR-0094 |
| Platform: the list of open apps | 0290 | met | A window over everything, sheets too, covers the app when it is not in front. To see on a real phone: E05 T6 |
| Platform: screenshots | none | accepted | iOS does not let an app forbid them |
| Platform: the clipboard | 0276–0280 | met | Our code never uses it. A document’s text cannot be selected, so it is not copied, shared or searched for (`ReadingTests`); VoiceOver still reads it |
| Platform: the keyboard learns | 0313, 0314 | accepted | Off in every field but the remark: on iOS that would also take away spelling correction where people write reasons. What is learned stays in the system's own keyboard |
| Platform: other companies' keyboards | 0389 | met | Refused in the whole app (the owner's choice, 2027-01-01): `AppDelegateTests`. Tried on a simulator with a second keyboard as the chosen one: memo shows Apple's. The sign-in page opens in the system's own window, where memo does not decide |
| Platform: secrets in fields | 0346, 0347 | accepted | As on Android: the six-digit code is shown while it is typed |
| Platform: links into the app | 0370, 0371, 0395 | met | None is registered: the sign-in's answer comes back only to the system's sign-in window that this app opened, and is taken only with its `state` |
| Platform: web views | 0331–0333, 0335, 0336, 0376–0380, 0397 | n/a (none) | |
| Code: dependencies | 0273, 0275 | met | No Swift package. The shared core's libraries have the same versions as Android's, which are scanned; only Ktor's Darwin part is extra, from the same release |
| Code: updates | 0383, 0384 | met | The server names the oldest version it takes |
| Code: untrusted data | 0386 | met | Only JSON into fixed types |
| Code: native protections | 0228–0230 | met | Reference counting is on. The release build for devices has position independence (`otool -hv`: PIE) and canaries (`otool -Iv`: `___stack_chk_fail`, `_objc_release`), read on 2026-12-31 |
| Privacy | 0281, 0360–0363, 0390 | met | No trackers; the camera and Face ID say why; the only entitlement is notifications, and only in builds that use them. `PrivacyInfo.xcprivacy` names what Apple asks about: settings (CA92.1) and file times (C617.1); the build calls nothing for the system’s start time |
