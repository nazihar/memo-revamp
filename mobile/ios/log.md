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

## Photos
- GitHub's Xcode (27.3, release candidate) showed a photo with a turning note as an empty page: `PDFPage(image:)` drew
  nothing, each time, while this Mac's 27.3 drew it. A phone could do the same, so the app makes the page itself.

## Open
- The Keychain never answers "nothing" on a locked device: the app stops instead. The key of the saved memos moves to
  "when unlocked, this device only" with the notifications work, when the app can run while the device is locked.
- `Update` has no store page to open yet.
- Not tried: the camera, real Face ID with its key bound to the face, real phones, a converted Word document from a real
  server (this one had no ONLYOFFICE), the iPad against a real server.
- The iPhone's own name is hidden from apps, so the app sends "iPhone" or "iPad".
