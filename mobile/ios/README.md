# Memo & Meetings for iPhone and iPad

The SwiftUI app for people who approve memos away from their desk (Phase 6). iOS 18 and later, iPhone and iPad.

```sh
mobile/ios/test.sh iphone     # unit tests and journeys on an iPhone simulator
mobile/ios/test.sh ipad       # journeys on an iPad simulator
mobile/ios/test.sh server     # the journeys on both, against a real server on this computer (see below)
mobile/ios/test.sh release    # the build people get, and the string catalog being up to date
mobile/ios/test.sh strings    # after changing words: adds them to the string catalog
```

The `ios` workflow runs `iphone`, `ipad` and `release` on every pull request that touches this folder or the shared core.
They need Xcode 27.3, Java and the Android SDK (`~/Library/Android/sdk`), because Xcode builds the shared core
(`shared/core`) with Gradle first: `core.sh`. To open the app, open `Memo.xcodeproj` and run the scheme `Memo`. New files
join the project by being in the folder.

`server` needs `ci/e2e-stack.sh start` (after `./gradlew :backend:bootJar`; it runs with Java 25) and the web page: `pnpm build:e2e`
and `pnpm preview` in `web/`. The journeys sign in on the web page, turn Face ID on, read, return, approve and sign out, lose the
connection, and are removed. They make their own memos. With `E2E_DOCUMENTS=1` for both scripts the server also has its Word
converter, and one more journey reads a Word document and the signed copy of the approved memo.

## Where things are

| Folder | What |
|---|---|
| `Memo/App` | The start, and `AppModel`: what is on the screen and where the person is |
| `Memo/Model` | Memos, `DecisionFlow` (one decision from the first press to the receipt), and `MemoService`, what the screens ask for |
| `Memo/Core` | `CoreService`: `MemoService` over the shared core, and `FromCore`: the core's memos as the screens show them |
| `Memo/Demo` | `DemoService`: made-up answers, in debug builds only |
| `Memo/Look` | Colours (the web's tokens), shared controls, and `Words`: the wording |
| `Memo/Device` | The Keychain, the Secure Enclave keys, encryption, Face ID and Touch ID, the lock, the sign-in window, notifications, the camera |
| `Memo/Screens` | The screens, as the boards in `docs/design/mobile` draw them; `TabletView` is the iPad's |

## Notifications

The app asks Apple for this device's address only when the server says that it can send (`pushAvailable`) and the build has
`MEMO_PUSH = YES` in the project's settings. It is `NO` until there is a paid Apple account: a free one cannot sign an app
that may receive notifications. A message is a count, or a silent "check" (`docs/plan/phase-6-mobile-apps/epic-04-notifications-offline/design.md`).
To see one on a simulator, build with `MEMO_PUSH=YES`, start with `-scenario normal -news real`, turn notifications on, and use
`xcrun simctl push booted com.memo.app news.apns`.

## Rules that are easy to break

- "Done" is shown only for a receipt from the server. A decision that was not confirmed keeps its key and can only be
  sent again (`DecisionFlow`).
- A screen that the boards do not draw goes to the owner first, and both apps use the same words.
- Notifications carry no names or subjects. Nothing about a memo is logged.
- A count goes through the string catalog's plural forms (`WordsTests`).
- A simulator cannot bind a key to a face, so there Face ID is asked on its own (`BiometricKey`). Only a phone shows the real
  thing.
- `besideMemo`, not the size class, says that the list stands beside the memo on an iPad.

## Trying a situation

Debug builds take launch arguments (scheme, Run, Arguments). Made-up data is shown only with `-scenario`:

- `-start signedIn | locked | signedOut | biometrics` (without it: the first screen)
- `-scenario normal | empty | offline | lostReply | removed | changed | taken | preparing | noSignature | broken`
- `-look dark`
- `-news real`: the system's own notifications in place of made-up answers
- `-biometrics face | touch | none | fails | cancelled` (without it: the device's own)

On the first screen, `memo.example.org` connects; `memo.exmaple.org`, `www.example.org`, `suspended.example.org`,
`old.example.org` and `no.example.org` show what happens when it does not. The demo code is in `DemoService`.
