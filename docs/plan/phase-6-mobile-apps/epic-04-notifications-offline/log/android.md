# E04, Android — log
**Built (2026-12-30):** `Push` in the shared core; on Android the question after connecting, the switch on You, Google's line, and two keys in place of one, so that a locked phone can hear that it was removed.
**Results:** core and Android tests, lint, detekt, the shrunk release build and the iOS compile pass. The test with a real PIN and a locked screen runs on the emulators in CI.
**Deviation:** one sentence that is not in the drawings, for when Android itself refuses notifications.
**For the iPhone app:** `core.push` is ready (`asked`, `answer`, `register`, `turnOff`, `check`). `STORE_KEY` belongs in the Keychain as "when unlocked, this device only", everything else as "after first unlock, this device only". Reading `STORE_KEY` on a locked phone must fail, never return nothing: after nothing the core makes a new key, and the saved memos are lost.
**To check with the Firebase project:** a real notification, its icon and channel, the check on a locked phone.
