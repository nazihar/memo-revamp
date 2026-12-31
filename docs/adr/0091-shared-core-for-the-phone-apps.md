---
status: accepted
date: 2026-12-30
deciders: lead, on the owner's go for Phase 6 (2026-12-30)
---

# 0091 — The phone apps' shared core, and a build of their own

## Context and problem statement
The iPhone and iPad app and the Android app are built in parallel. Signing in, renewing tokens, sending a decision exactly
once and keeping memos encrypted are hard to get right and must behave the same on both. The screens should feel native
on each. Where is the line between what they share and what each writes itself, and how is it built?

## Decision drivers
- Security rules are written and tested once.
- Swift code can use the core as if it were written for Swift.
- The backend's build and CI need neither the Android SDK nor Kotlin/Native.
- No young library on the security path.

## Considered options
1. A Kotlin Multiplatform core for everything but screens and hardware; native screens.
2. The same with shared screens (Compose Multiplatform).
3. Two apps that share only the API contract.

## Decision outcome
Chosen option: 1.

- **In the core** (`shared/core`): addresses and connecting, tokens and their proofs, calls and problems, lists, memos and
  their note sheet, the rules of each decision, sending it once, saved memos, notifications, due words' choice.
- **In each app:** screens and words, keys in secure hardware, the face and fingerprint prompt, AES-GCM from the platform,
  the secret store, showing PDF pages, push registration, the app lock.
- **The boundary is four small interfaces** (`DeviceKey`, `BiometricKey`, `Sealer`, `SecretStore`) and a folder. Swift
  implements versions of them that use `Data`.
- **Google's messaging library is in the Android app,** because Android wakes a closed app for nothing else. Parts of it are
  free but not open source (exceptions in `ci/license-exceptions.json`). It stays off until the person asks for
  notifications, its messages carry a count at most (ADR-0093), and the app works without it, also on phones without
  Google. A build gets its details from `mobile/android/google-services.json`, which is not in the repository.
- **Android uses the core's JVM variant** (bytecode 17). There is no Android target, because the core needs nothing of
  Android; its tests run on a plain JVM in seconds.
- **iOS links a static framework, `MemoCore`,** through SKIE 0.10.17: suspend functions become `async throws`, flows
  `AsyncSequence`, enums complete in `switch`. SKIE's analytics are off. One exception type crosses the boundary.
- **A Gradle build of its own** (`./gradlew -p mobile …`) with the repository's version catalogue, build logic and
  lockfiles. The root build's `:shared` stays what the backend uses.
- **Newer servers:** unknown fields are skipped, unknown values become `OTHER`, unknown actions are not offered.

### Consequences
- Good: both apps behave the same where it matters, and the tests of that run anywhere.
- Good: a change to an app cannot break or slow the backend's build.
- Bad: two Gradle builds share one version catalogue, so a Kotlin upgrade concerns both.
- Bad: linking the framework needs a Mac; on Linux the iOS code is only compiled.
- SKIE supports each Kotlin version with a delay, so it can hold back a Kotlin upgrade of the mobile build. If it is ever
  abandoned, Kotlin's own Swift export or plain Objective-C headers replace it without a change to the core's design.

## Other options
- **Shared screens:** less code, but the owner chose native look and controls, and PDF, ink and accessibility are strongest
  in SwiftUI and Jetpack Compose.
- **Only the contract:** the token, retry and encryption rules would be written and reviewed twice.
