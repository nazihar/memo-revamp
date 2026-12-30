# The phone apps' shared core

What the iPhone, iPad and Android apps have in common: connecting and signing in, the calls to the server, the lists and
memos, decisions, saved copies and notifications (ADR-0091, ADR-0092). Screens, keys, face and fingerprint prompts and
showing PDF pages belong to each app.

```sh
./gradlew -p mobile :core:jvmTest                          # tests
./gradlew -p mobile :core:compileKotlinIosSimulatorArm64   # iOS code compiles on Linux too; linking needs a Mac
./gradlew -p mobile resolveAll --write-locks               # after a dependency change
```

`-p mobile` builds need the Android SDK (`ANDROID_HOME`), because Gradle configures the Android app beside the core.

## Using it

An app makes one `MemoCore(app, parts)` and keeps it. `parts` is what only the platform can do: `DeviceKey`,
`BiometricKey`, `Sealer`, `SecretStore` and the folder for saved memos. Each interface says what it must hold to.

| Part | For |
|---|---|
| `connection` | `state`, `find(address)`, `begin(server)`, `finish(callback)`, `signOut()` |
| `confirming` | Turning face or fingerprint on and off, `withCode(code)` |
| `lists` | Waiting, Ongoing, Ended, search |
| `memos` | A memo's page, people to ask |
| `decisions` | `signingPreview`, `send`, `sendConfirmed`, `notConfirmed` |
| `documents` | `open` and `openRecord` give a file to read piece by piece |
| `notifications` | The tab, the count, the settings |

Call `tidy()` at every start and return to the app, and `checkIn()` when there is a connection.

Every call can throw one exception, `AppException`. Its `problem` tells the screen what to do; its `detail` is the
server's own sentence.

## From Swift

The framework is `MemoCore` (static), with SKIE: suspend functions are `async throws`, flows are `AsyncSequence`, and
enums can be switched over completely. In Xcode, a build phase runs from the repository's root:

```sh
./gradlew -p mobile :core:embedAndSignAppleFrameworkForXcode
```

Swift implements `AppleDeviceKey`, `AppleBiometricKey`, `AppleSealer` and `AppleSecrets`, which use `Data`, and passes
them to `appleParts(...)`. Give signatures as they come from the Secure Enclave (DER); public keys as
`SecKeyCopyExternalRepresentation` gives them (65 bytes). The sealed form is the ciphertext followed by the 16-byte tag,
without the nonce. For a PDF, `VaultFile.data(offset:count:)` serves a direct-access `CGDataProvider`.
