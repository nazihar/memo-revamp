# Phase 6 — Mobile apps: overview

> Level-1 plan (`AGENTS.md §5`): Phase 6a, the approver app (M4a), in detail; Phase 6b, the director features (M4b), in outline. Each epic gets its own plan just before it starts.
>
> **Status:** written 2026-12-30 on the owner's go to plan ("you can start planning now"). **Approved 2026-12-30 (§10); building started with E01.** Boards: `docs/design/mobile/boards.mjs`.

---

## 1. Goal

One app for iPhone, iPad and Android in which approvers read memos and decide on them securely. Phase 6b adds the director features to the same app: board books, marking, votes and signing.

**The owner's decisions so far (2026-12-30)**
- Android and iOS are built in parallel. This replaces "iPad/iPhone first" in `MASTER_PLAN.md` Phase 6a.
- Work runs in the cloud and on the owner's devices: the Mac by default, the Windows PC when the Mac is offline. The owner's own phones are used at the end.
- There is no paid Apple account and no Google Play account yet, and the build does not wait for them (§6).
- The phone sign-in of Phase 1b E03 comes forward with 6a. The rest of 1b stays with Phase 7.

### What exists
- **API:** the inbox, memo, note sheet, attachment, decision, signature and notification endpoints the web uses. Task decisions already take an `Idempotency-Key`.
- **Documents:** a PDF rendition of each document version, streamed by the backend.
- **Step-up:** a fresh factor before approving, within a tenant's window, per memo type (ADR-0036). Returning and rejecting ask for none. The app follows the same rule.
- **Notifications:** `PUSH` is a reserved channel with a content-free payload (ADR-0030).
- **Shared code:** `/shared` holds a Kotlin Multiplatform stub with a JVM target only; `/mobile/ios` and `/mobile/android` hold a README each.
- **Missing:** a token issuer, bearer tokens on the API, a device registry, push sending and both app projects.

### Not in 6a
- Writing memos, editing documents, building routes and administration stay on the web. An author can follow a memo, withdraw it, and resubmit a returned one; changing the document itself is done on the web.
- Meetings, board books, marking, votes and actions: 6b. Until then the app links to the web for them.
- Single sign-on and passkeys: Phase 7. The app signs in through the web sign-in page, so it gets them without app changes.
- Arabic text stays a proof, as on the web: strings are externalised and layouts mirror.

---

## 2. Epics of 6a

| # | Epic | Purpose | Size | Depends on |
|---|---|---|---|---|
| E01 | **Phone sign-in and devices** | Token issuer, device-bound tokens, bearer tokens on the API, step-up with the phone's biometrics, "Your phones and tablets" on the web, removal by the person or an administrator | L | — |
| E02 | **App foundations** | Shared core (API client, token handling, encrypted store), both app projects, the common look, connecting and signing in, builds and tests in CI | L | E01's contract, not its finished code |
| E03 | **Memos in the app** | Lists, the memo, the document and attachments, the note sheet, every decision an approver has on the web, withdraw and resubmit, tablet layout | L | E02 |
| E04 | **Notifications and offline reading** | Push sending and settings, the notifications tab, saved memos, erasing on removal | M | E02, E03 |
| E05 | **Security checks and close** | MASVS checklist and MASTG tests, accessibility, the journeys on both platforms, the owner's test on their phones, M4a | M | E01–E04 |

```mermaid
flowchart LR
  E01[E01 Phone sign-in<br/>cloud] --> E02c[E02 Shared core<br/>cloud]
  E02c --> A[E02 + E03 Android<br/>cloud, Mac emulator]
  E02c --> I[E02 + E03 iPhone and iPad<br/>Mac]
  E01 --> P[E04 Push and removal, server side<br/>cloud]
  A --> E4[E04 in both apps]
  I --> E4
  P --> E4
  E4 --> E05[E05 Checks and<br/>the owner's phones]
```

### Lanes (one PR each; at most three at a time)

| Lane | Work | Where |
|---|---|---|
| 1 | E01, then the server side of E04 | Cloud |
| 2 | E02's shared core, then the Android app (E02, E03, E04) | Cloud; emulator runs on CI and the Mac |
| 3 | The iPhone and iPad app (E02, E03, E04) | Mac only |
| 4 | E05 | Cloud and Mac |

- Lane 2 starts against E01's agreed contract and a test issuer. Lane 3 starts when the shared core signs in on an iOS simulator, so the two apps never each invent their own core.
- **Parity rule:** a screen is done when both apps have it. The boards, the wording and the acceptance criteria are shared; the controls are each platform's own.
- **If the Mac is offline,** lane 3 stops and lanes 1 and 2 go on. The Windows PC can run the Android emulator, not iOS.

---

## 3. Epic scope

### E01 — Phone sign-in and devices
- Authorization code with PKCE in the system browser, one issuer per tenant host, public native client. The web sign-in page is reused, two-step code included.
- **Redirect by private-use scheme,** not claimed HTTPS links: a self-hosted organisation's address cannot be known when the app is built, and Apple's associated domains need the paid account (R2).
- Short access tokens; refresh tokens rotated on use with reuse detection, and bound to a key that never leaves the device (DPoP, RFC 9449).
- `/api/v1/**` accepts a bearer token or a session, never both. CSRF stays on the cookie path. Operator and administration endpoints refuse app tokens.
- **Biometric step-up:** a second device key, usable only after a biometric check, signs a server challenge. The server records it as a factor of its own kind, so ADR-0036's rule applies unchanged. A changed set of fingerprints or faces invalidates the key. The six-digit code is the fallback. A tenant setting turns biometric step-up off.
- Device registry: name, platform, connected, last used. The person removes a device on My security; an administrator removes one on the person's page. Deactivation, a two-step reset and tenant suspension end every device's tokens.
- Audit: device connected, removed, signed in, step-up by biometrics; every decision records that it came from the app and which device.
- Web: "Connect a phone or tablet" (a code that holds only the address) and "Your phones and tablets".

### E02 — App foundations
- **Shared core:** Ktor client, DPoP proofs, token refresh with one refresh at a time, typed errors from Problem Details, sync state, the store and domain rules. Platform code holds keys, biometrics, PDF display and all screens.
- **Projects:** SwiftUI and Jetpack Compose. iOS 18 and Android 10 as the oldest versions, confirmed in E02's research.
- **Look:** the web's words and colour meanings (green approves, amber warns, red is overdue) with platform fonts and controls; dark mode; text scaling.
- **App lock:** biometrics or the device passcode after a short time away; the app switcher shows a blank card; screenshots blocked on Android where the tenant asks for it.
- **CI:** shared tests on JVM, Android unit and emulator tests on Linux; iOS build and simulator tests on a macOS runner when `shared/`, `mobile/ios/` or the contract changes.
- Compatibility: the app tells the server its version, and the server can ask for an update. API changes keep old apps working (`TESTING_STRATEGY.md §4`).

### E03 — Memos in the app
- Waiting for you, Ongoing and Ended, with search, in the web's order and words.
- The memo: state, due date, document, attachments, note sheet by round, who approves.
- Decisions: approve or recommend with the signature preview, return, reject, give an opinion, answer, ask, forward, send back and step aside, wherever the server offers them for that task. The app shows what the server allows and never works it out itself.
- **Decisions need a connection.** Each carries one idempotency key from the first press, so a retry after a lost reply cannot decide twice. The app says "done" only when the server confirms.
- Tablet: list and memo side by side.

### E04 — Notifications and offline reading
- Push through APNs and FCM with only "You have n new items" (ADR-0030). Tapping opens the app, which then fetches. A tenant can switch push off; a person chooses it per category beside email.
- **Saved memos:** those opened in the last 7 days can be read offline (tenant setting, 0 turns it off). Encrypted store and files, keys in the Secure Enclave or Android Keystore, no backup to iCloud or Google.
- **Removal:** a removed device erases its keys and store at its next contact, or by itself once the saved period ends without one.

### E05 — Security checks and close
- `docs/security/masvs-checklist.md`: MASVS controls against MASTG v2 tests, at the profile for apps with sensitive data (L2).
- Journeys on both platforms: connect, read, approve, return, resubmitted round; a lost reply; a removed device; offline.
- Accessibility with VoiceOver and TalkBack, large text and Arabic mirroring.
- The owner installs both apps on their own phones and walks a short script. Then M4a.

---

## 4. Phase 6b in outline
Starts after M4a, on the owner's go, with its own boards and overview update.
- Meetings, board books saved for offline reading, marking with a finger, Pencil or stylus on the web's annotation records (ADR-0081), votes, sign-offs, actions, Simple view.
- Votes and signatures need a connection, like decisions. Only marks and notes sync later.
- Android PDF marking needs an ADR: `androidx.pdf` has no stable release yet.
- Carried from Phase 5: the rule on fetching a whole book needs a version for apps, because an app sends no browser fetch headers.

---

## 5. Exit criteria → epics

| Exit criterion (`MASTER_PLAN.md`, 6a) | Delivered by | Evidence |
|---|---|---|
| An approver completes approve, return and a resubmitted round on mobile | E03, E05 | The same journey on an Android emulator and an iOS simulator against the demo tenant; the owner's walk on their phones |
| MASVS-aligned report, no open high findings | E05 | Checklist with a result per control; static analysis of both builds |
| Remote wipe proven on a lost device | E01, E04 | A test that removes a device and finds no readable data on it, online and after the saved period offline |

---

## 6. What the missing accounts hold back

| Needs | Holds back | Until then |
|---|---|---|
| **Paid Apple account** | Real notifications on an iPhone; giving the app to anyone else (TestFlight, App Store, private distribution) | Simulator, simulated notifications, and the owner's own iPhone with a free account (reinstalled every 7 days, up to 3 devices) |
| **Google Play account** | Publishing in the Play Store only | The app installs directly on the owner's phone |
| **Free Firebase project** (a Google account, no payment) | Real notifications on Android | Asked for when E04 starts |
| **Google developer registration** | Installing outside Play on other people's phones as the 2027 checks reach each country | Development installs by cable are not affected |

M4a can be declared with real iPhone notifications recorded as carried. The code is finished and tested against a stand-in server.

**A later decision, not needed now: who publishes the app.** Notifications can be sent only with the publisher's own keys. For self-hosted clients that means either one published app with a small relay run by the publisher, or a build published by each client with its own keys. The server's sender is written to work both ways.

---

## 7. Research (2026-12-30) and ADRs

| # | Finding | Consequence |
|---|---|---|
| R1 | Spring Security 7.1.3 (the version in use) contains the authorization server. Its default generator gives **no refresh token to a public client** after an authorization code, though refresh already checks a public client's DPoP key ([source](https://github.com/spring-projects/spring-security/blob/7.1.3/oauth2/oauth2-authorization-server/src/main/java/org/springframework/security/oauth2/server/authorization/token/OAuth2RefreshTokenGenerator.java)) | A small generator of our own issues one only with a valid DPoP proof. Spike it first in E01 |
| R2 | Apple's [capability table](https://developer.apple.com/help/account/reference/supported-capabilities-ios/): a free account has Keychain sharing, app groups and data protection; not push, associated domains or App Attest | Everything but push can be built and tested without paying |
| R3 | A free account's builds [expire after 7 days, on up to 3 devices](https://developer.apple.com/support/compare-memberships/) | The owner's test is planned as one short period |
| R4 | [Swift export is Beta](https://kotlinlang.org/docs/native-swift-export.html) and needs Kotlin 2.5; the repo is on 2.4.21. [SKIE](https://github.com/touchlab/SKIE/releases) names 2.4.21 in 0.10.16 | Keep Objective-C export with SKIE (`AGENTS.md §2`) |
| R5 | No first-party encrypted database for KMP on iOS was found; working setups link SQLCipher by hand | Spike in E02: SQLDelight with SQLCipher linked by us, or encrypted files with a small index. No young driver on the security path |
| R6 | [`androidx.pdf`](https://developer.android.com/jetpack/androidx/releases/pdf) is at 1.0.0-beta01 (26 August 2026) and its Compose viewer is marked experimental | 6a needs display only: the platform's `PdfRenderer` in our own viewer, or the library if stable by then |
| R7 | Jetpack `security-crypto` is [deprecated](https://developer.android.com/reference/androidx/security/crypto/package-summary) | Android Keystore directly |
| R8 | [Android developer verification](https://developer.android.com/developer-verification/guides) reaches all certified devices from 2027 | Registration before a client installs outside Play |
| R9 | [MASTG v2.0.0](https://github.com/OWASP/mastg/releases) is stable; L1, L2 and R are now test profiles | E05 uses v2 |
| R10 | The Mac has Xcode 27.3 with iOS 27 simulators, Android Studio, the SDK and one virtual phone; the SDK's command-line tools are missing | Install them when lane 2 needs scripted emulators. Nothing for the owner to do |

**ADRs** (numbers reserved by the lead when each epic starts): mobile token issuer and device binding (E01); biometric step-up (E01); shared core boundary and iOS interop (E02); encrypted store (E02); decisions online only and saved memos (E03, E04); push sending and who holds the keys (E04).

**Still to research in the epics:** certificate pinning when each organisation has its own certificate (pinning one key does not fit; compare trust on first connection, managed configuration and none); root and jailbreak signals; managed app configuration.

---

## 8. Risks

| Risk | Answer |
|---|---|
| The two apps drift apart | Shared core, shared acceptance criteria, the parity rule |
| iOS depends on one Mac | iOS also builds on a macOS runner in CI; work is pushed daily |
| The token issuer opens a new way into the API | First lane, own threat model, security review before merge, app tokens limited to what the app uses |
| Encrypted storage on iOS takes longer than expected | Spike first; the fallback is encrypted files |
| Web feedback changes a shared endpoint | Contract check in CI; additive changes only |

---

## 9. Questions for the owner

**Assumptions** (say so if any is wrong): one app that grows, not two; English only; no reading of memos offline beyond those already opened; the demo organisation stands in for a client.

1. **Q1 — The plan and the drawings.** Approve both? Recommendation: yes, and keep the delegation: each epic's plan is written and built without waiting. New screens not on these boards come back to the owner first.
2. **Q2 — The way of working.** Does Phase 5's way still apply (one pull request per lane, speed first, up to three threads)? Recommendation: yes.
3. **Q3 — Confirming an approval on the phone.** Face ID or fingerprint each time, or the six-digit code as on the web? Recommendation: Face ID or fingerprint, with the code as fallback and a setting for organisations that want only the code.
4. **Q4 — Without a connection.** Read only, or also decide and send later? Recommendation: read only. A memo can be withdrawn, returned or decided by someone else meanwhile, and a decision waiting on a phone looks made when it is not.

## 10. Approval

| Item | By | Date | Notes |
|---|---|---|---|
| Overview and boards | Product owner | 2026-12-30 | "Approve all and start building", with the four recommendations. |

| Q | Date | Answer |
|---|---|---|
| Q1 | 2026-12-30 | Approved. Delegation kept; a screen not on the boards goes to the owner first. |
| Q2 | 2026-12-30 | Yes: Phase 5's way of working applies. |
| Q3 | 2026-12-30 | Face ID or fingerprint per approval, the six-digit code as fallback, and a tenant setting for code only. |
| Q4 | 2026-12-30 | Read only; decisions need a connection. |
