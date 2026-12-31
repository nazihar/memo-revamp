# E02 App foundations — design

> The core and both apps' frames. The server's side is E01's design; how the core is used is in `shared/core/README.md`. Decisions: ADR-0091 (the core), ADR-0092 (saved memos).

## 1. The core
| Package | Holds |
|---|---|
| `platform` | The interfaces each app implements; base64url, DER to raw, the calendar day |
| `api` | Requests, time limits, problems, one renewal and one repeat when a token ended |
| `connect` | Addresses, connecting, tokens, proofs, the server's clock, confirming |
| `memos` | Lists, a memo's page, the note sheet, decisions, documents, due words |
| `saved` | The encrypted files and what they are |
| `notifications` | The tab, the count, the settings |

**Rules that matter**
- One renewal at a time. It runs to its end when the screen that asked is gone, because a renewal token works once.
- The server's `Date` corrects the phone's clock, for proofs and for due words.
- A lost connection, a suspended organisation or a wrong clock erase nothing. Only `invalid_grant`, signing out or a lost key does.
- A server's answer cannot send the person to another address: only paths on the same address and the app's own scheme count.
- A decision is written to the phone before it is sent, with its key. It is removed when the server has answered.
- Nothing is saved once the person has signed out: an answer that was on its way is refused, and anything half written is erased.
- Opening a memo does not fetch its document. The server records who opened a file, so the app asks for one only when the person does. A document can therefore be read offline only if it was opened.
- Nothing is saved before the organisation has said for how many days; each answer about the device says it again.
- Saving is a help: when the phone cannot save, what the server answered is shown. Only a decision is not sent when it cannot be kept first (`NOT_SAVED`).
- After `OFFLINE` or `SERVER`, `mayHaveArrived` says whether the decision left the phone. Only then is it "not confirmed".
- The server's time replaces the latest time this phone has seen, also when that was later.
- What a person may do comes from the server's `allowedActions`. Unknown ones are not offered.

## 2. Waiting for you
Tasks sorted by due time from the server, up to 500, with memos sent back placed among them as on the web: by due time, none last, then by when they came.

## 3. Android
- One activity in Compose. No web view. `allowBackup` off, cleartext off, only the launcher and the return from the browser are exported.
- **Keys:** the device key and the biometric key are P-256 in the Keystore, in StrongBox where there is one. The biometric key needs a strong check for each use and is dropped when the enrolled set changes. The key to the saved memos is sealed under a Keystore key that works only while the phone is unlocked. The device key and the sign-in work while it is locked too, so that a removed phone can erase itself (E04).
- **A device key that is gone** ends the sign-in like a removal: "This phone was signed out", and what was saved is erased (both apps). It counts as gone only when the phone has none, or says that the key itself is lost (`DeviceKeyGone`). Every other refusal counts as no connection for now: the saved memos stay, and the next call tries again. A key that refuses for good without saying why therefore keeps saying "No connection" until the person signs out.
- **App lock:** after a minute away the app asks for a face, a fingerprint or the phone's own code. The screen is hidden in the list of recent apps at once.
- **No screen lock:** the app does not connect a phone without one, because the Keystore cannot protect the keys there (the owner chose this on 2026-12-30).
- **Trust:** only the system's certificate authorities. An organisation with a private authority must give the phone a certificate that the system trusts, or use a public one.
- **PDF:** `PdfRenderer` over a proxy descriptor that decrypts what it asks for. Nothing plain is written.

## 4. Checks in CI
- `ci/changes.sh` prints `mobile=`: true for `mobile/` (not `mobile/ios/`), `shared/core/`, the version catalog, build logic, detekt's rules, the web's English catalogue and the backend's list of notifications. A change of the apps alone skips e2e and images.
- Four jobs: the core; the Android app with lint, the shrunk release build, licences and vulnerabilities; the emulator on Android 10 and 16; and `mobile`, the one check to require in branch protection.
- `ci/android-sdk.sh` installs the platform named in the version catalog.

## 5. From others
- E01: `GET /api/v1/app/device` also answers `savedMemoDays`. Until it does, the core uses 7.
