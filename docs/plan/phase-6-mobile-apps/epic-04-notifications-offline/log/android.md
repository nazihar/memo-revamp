# E04, Android — log
**Built (2026-12-30):** `Push` in the shared core; on Android the question after connecting, the switch on You, Google's line, and two keys in place of one, so that a locked phone can hear that it was removed.
**Results:** core and Android tests, lint, detekt, the shrunk release build and the iOS compile pass. The test with a real PIN and a locked screen runs on the emulators in CI.
**Deviation:** one sentence that is not in the drawings, for when Android itself refuses notifications.
**For the iPhone app:** `core.push` is ready (`asked`, `answer`, `register`, `turnOff`, `check`). `STORE_KEY` belongs in the Keychain as "when unlocked, this device only", everything else as "after first unlock, this device only". Reading `STORE_KEY` on a locked phone must fail, never return nothing: after nothing the core makes a new key, and the saved memos are lost.
**To check with the Firebase project:** a real notification, its icon and channel, the check on a locked phone.

## Saving the first memo after connecting (2027-01-02)

CI's Android 10 emulator failed once (master b64f129e): a memo opened within about a second of connecting was "Not opened yet"
without a connection. The memos show as soon as the phone is signed in, and the organisation's number of days arrives a moment
later; what was opened in between was not saved, and nothing said so. The core, in both apps, now asks for the number before it
saves when it has not heard it (`Shelf.useIfSaving`); the same holds for the waiting list.

- Test: `MemosTest.aMemoOpenedBeforeTheOrganisationSaidForHowLongIsSaved`, which fails on the code before.
- The emulator's log doesn't show the order of the two answers, so this is the explanation that fits, not one seen there.
- A journey that fails half-way no longer leaves the phone signed in for the next one.
