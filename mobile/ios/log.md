# Phase 6, lane 3: the iPhone and iPad app — the shell, the screens and the shared core

Built 2026-12-30 on `claude/phase6-ios-app`. The lane may only touch `mobile/ios` and its own workflow, so this log is here;
the lead moves it into the phase's folder.

## What was built
- The Xcode project (`com.memo.app`, iOS 18, Swift 6 with warnings as errors), icon, colours from the web's tokens.
- Every screen of boards 1 to 13, for iPhone and iPad, on made-up data (`DemoService` behind `MemoService`).
- `DecisionFlow`: "done" only with a receipt; an unconfirmed decision keeps its key, also while another memo is decided;
  a second press never makes a second decision; a refused decision keeps its remark.
- The lock after 60 seconds away, the cover in the app switcher, Face ID and Touch ID, the camera for the code, local
  notification permission. English strings in a catalog with plural forms; layouts mirror.
- `test.sh` and the `ios` workflow (three jobs on `xcode-27`).

## Tests and results
On this Mac, Xcode 27.3, simulators on iOS 27.3, all green on the pushed code:
- 58 unit tests of the screens, the core, the device's parts and the notification words: one key through every retry, a
  double and a late second press, a decision that waits while another memo is
  decided, a refusal that keeps the remark, the code, a removed phone, the lock at 59 and 60 seconds, search, connecting,
  plural forms.
- 31 journeys on an iPhone 17 and 32 on an iPad Pro 11-inch, with the system's accessibility check on the main
  screens in light and dark, the largest text, and a mirrored layout. Pictures of each screen were compared with the boards.
- The Release build, and the string catalog against the code.

The journeys found four faults, now fixed: closing the sheet took the "done" page off the screen; "Open next" stayed empty;
a second press after the reply made a new decision; fields of several lines had no name for VoiceOver. The `ios`
workflow passed on the pull request, before the shared core's fixes came in.

## Different from the boards
- The back button is the system's round arrow, without "Memos" beside it.
- Choosing a person is part of the sheet, not a page of its own.
- The iPad's list column is 320 points wide, not 360: iPadOS decides it. "Sent back yesterday" takes a line of its own.
- Words the boards do not have, to settle with the Android app: the "done" pages of the other decisions, the questions
  before Withdraw, Resubmit, Sign out and Erase, "Has it now", "This memo could not be loaded", "The document could not
  be loaded", "That code is not right. Try the one showing now."

## On the shared core
- `CoreService` puts `MemoService` on `MemoCore` (merged from lane 2, not copied). Xcode builds the core first (`core.sh`).
- The iPhone's own parts: Keychain (readable after the first unlock, wiped on a fresh install), the device key and the
  Face ID key in the Secure Enclave, AES-GCM for saved memos (left out of backups), the system's sign-in window.
- Documents are read from the encrypted copy in memory; no plain file and no share button. Made-up data is debug only.
- Wording follows `docs/design/mobile/words.md`; notification words come from the web's catalog while building.
- `test.sh server`: connect, sign in on the web page, Face ID, read an attachment, approve or recommend, notifications, sign
  out, against a server run from lane 1's e2e60844 on this Mac (2 runs approving, 1 recommending), and once more with the core's fixes (521ff80e). It found that a simulator refuses a key bound to a face, so there Face ID
  is asked on its own. The other tests skip it.

- Only an approval shows "What goes on the memo": a recommendation puts no signature on it (unlike board 4; Android too).

## The review before merging
It found 16 faults, all fixed: a question could not be sent (the app closed); a second iPad window stayed uncovered (now
one window only); leaving under a Face ID prompt escaped the lock; an approval could go out without its preview shown; a
memo the person may no longer read stayed on screen; a start before the first unlock could wipe the sign-in; a decision
that may have arrived could be forgotten when a code was asked; and smaller ones about lists, search, notifications and
who is named. In `shared/core` the biometric key's `create()` may now return nothing.

## After the core's own review
- A decision that never left the device keeps its sheet open and says why. "Not sent yet" is only for one that may have arrived.
- Corrected notes are marked as on the web, the code sheet under You says what went wrong, and an app that is too old says so.
- Photos were already turned the way the camera noted; a test holds that now.
- A device without a passcode is refused (the owner's choice), in the words of `docs/design/mobile/words.md`.

## Notifications (E04, the iPhone's part)
- `Notifier` is the person's answer (the shared core), the system's permission and Apple's address. Asked once after Face ID;
  not where the server or the build cannot send; the address goes to the server at every start and return, in hexadecimal.
- Turning them off tells the server first and stays on if that fails. After a no to the system, the switch opens its settings.
- Touching one opens the Notifications tab; they go away once the app is open, unlocked and has
  the server's newest list. No Firebase. No names in any of them.
- "Check" (`AppDelegate`) renews the sign-in, also on a locked device; only the app's own server can make it erase.
- `STORE_KEY` is readable only while the device is unlocked; everything else from the first unlock. A locked read is an error
  in the core and never "nothing", so no new key replaces it. A test locks the Keychain by a switch, because a simulator gives
  everything while locked; it also reads back which protection the system kept. Nobody has the app yet, so no older key
  has to be moved.
- The page that refuses a device without a passcode uses Apple's word, "passcode" (`words.md`).
- Tried on a simulator: the question, the system's question, the count on the icon, a banner, touching it, one that comes
  while the app is open. Not possible there: Apple's address and the silent check (`simctl` refuses a message without
  text and hands the app no background message). Tests cover both from the handler on.

- The review found six faults, all fixed with a test: the silent check could answer the system too late; the switch was gone
  after a start without a connection; one that came while reading threw loaded rows away; the last organisation's answer
  counted for the next; a sign-in that ended during a question was hidden; the count went away behind the lock.

- The lock of the last sign-in no longer asks the next person: a removed phone that started locked asked for Face ID right
  after signing in again.

## Photos
- On iOS 27.2 (GitHub's simulator) a photo with a turning note was an empty page: `PDFPage(image:)` drew nothing, each time.
  On 27.3 (this Mac) it was right. The app makes the page itself.

## The tests on GitHub
- `test.sh` waits for the simulator to have started before it builds. Once, on a slow machine, the test tool lost the app
  while a new simulator was still starting; the system's log shows that the app itself had started each time.
- Tests use `DemoNews`, never the system's own notifications: the simulator took three minutes to answer.

## Open
- Notifications need the paid Apple account: then set `MEMO_PUSH` to `YES`, and check Apple's address, a real count, and
  the silent check on a locked iPhone (see above).
- `Update` has no store page to open yet.
- Not tried: the camera, real Face ID with its key bound to the face, real phones, a converted Word document from a real
  server (this one had no ONLYOFFICE), the iPad against a real server.
- The iPhone's own name is hidden from apps, so the app sends "iPhone" or "iPad".
