# Memo & Meetings for iPhone and iPad

The SwiftUI app for people who approve memos away from their desk (Phase 6). iOS 18 and later, iPhone and iPad.

```sh
mobile/ios/test.sh iphone     # unit tests and journeys on an iPhone simulator
mobile/ios/test.sh ipad       # journeys on an iPad simulator
mobile/ios/test.sh release    # the build people get, and the string catalog being up to date
mobile/ios/test.sh strings    # after changing words: adds them to the string catalog
```

The `ios` workflow runs the first three on every pull request that touches this folder. They need Xcode 27.3. To open the
app, open `Memo.xcodeproj` and run the scheme `Memo`. New files join the project by being in the folder.

## Where things are

| Folder | What |
|---|---|
| `Memo/App` | The start, and `AppModel`: what is on the screen and where the person is |
| `Memo/Model` | Memos, `DecisionFlow` (one decision from the first press to the receipt), and `MemoService`, what the screens ask for |
| `Memo/Demo` | `DemoService`: made-up answers |
| `Memo/Look` | Colours (the web's tokens), shared controls, and `Words`: the wording |
| `Memo/Device` | Face ID and Touch ID, the lock, notifications, the camera |
| `Memo/Screens` | The screens, as the boards in `docs/design/mobile` draw them; `TabletView` is the iPad's |

## Rules that are easy to break

- "Done" is shown only for a receipt from the server. A decision that was not confirmed keeps its key and can only be
  sent again (`DecisionFlow`).
- A screen that the boards do not draw goes to the owner first, and both apps use the same words.
- Notifications carry no names or subjects. Nothing about a memo is logged.
- A count goes through the string catalog's plural forms (`WordsTests`).
- `besideMemo`, not the size class, says that the list stands beside the memo on an iPad.

## Trying a situation

Debug builds take launch arguments (scheme, Run, Arguments):

- `-start signedIn | locked | signedOut | biometrics` (without it: the first screen)
- `-scenario normal | empty | offline | lostReply | removed | changed | taken | preparing | broken`
- `-look dark`
- `-biometrics face | touch | none | fails | cancelled` (without it: the device's own)

On the first screen, `memo.example.org` connects; `memo.exmaple.org`, `www.example.org`, `suspended.example.org`,
`old.example.org` and `no.example.org` show what happens when it does not. The demo code is in `DemoService`.
