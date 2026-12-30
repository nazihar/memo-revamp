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
- What a person may do comes from the server's `allowedActions`. Unknown ones are not offered.

## 2. Waiting for you
Tasks sorted by due time from the server, up to 500, with memos sent back placed among them as on the web: by due time, none last, then by when they came.

## 3. Android
- One activity in Compose. No web view. `allowBackup` off, cleartext off, only the launcher and the return from the browser are exported.
- **Keys:** the device key and the biometric key are P-256 in the Keystore, in StrongBox where there is one. The biometric key needs a strong check for each use and is dropped when the enrolled set changes. Secrets are sealed under a Keystore key that works only while the phone is unlocked.
- **App lock:** after a minute away the app asks for a face, a fingerprint or the phone's own code. The screen is hidden in the list of recent apps at once.
- **PDF:** `PdfRenderer` over a proxy descriptor that decrypts what it asks for. Nothing plain is written.

## 4. From others
- E01: `GET /api/v1/app/device` also answers `savedMemoDays` (asked of lane 1 on 2026-12-30). Until then the core uses 7.
