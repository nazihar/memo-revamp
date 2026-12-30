---
status: accepted
date: 2026-12-30
deciders: Product owner (phase 6 overview approved 2026-12-30), Claude (agent)
---

# 0090 — Confirming with Face ID or a fingerprint (extends ADR-0024, ADR-0036)

## Context and problem statement
Approving needs a fresh confirmation (ADR-0036). On a phone, typing a code from another app is slow, and the owner chose Face ID or a fingerprint with the code as fallback.

## Considered options
1. A second key in the phone's secure hardware, released by a biometric check, signs a server challenge
2. The app tells the server that the check passed
3. Passkeys (WebAuthn)

## Decision outcome
Option 1. Option 2 proves nothing. Option 3 needs the organisation's address tied to the app at build time and a paid Apple account.

- The key can be used only after a biometric check and is dropped when the enrolled faces or fingers change. The passcode does not release it.
- The server gives a challenge for one use within 2 minutes and checks the signature with the public key it holds for that device.
- It is a factor of its own, `BIOMETRIC`, beside `PASSWORD` and `TOTP`. It refreshes a confirmation; it never completes a sign-in. The windows of ADR-0024 and ADR-0036 apply unchanged.
- Adding a key needs a fresh step-up that is not itself biometric.
- An organisation can switch it off (`security.stepup.biometric`); then only the code counts, at once.
- The record of a decision lists the factor, its time and the device.

### Consequences
- Good: one touch per approval, with proof that this phone's hardware did the check.
- Bad: the server cannot verify that the key lives in secure hardware. Attestation (Android key attestation, Apple App Attest) is left for later; App Attest needs the paid account.

### Confirmation
`AppBiometricIT`.
