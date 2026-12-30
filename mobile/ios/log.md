# Phase 6, lane 3: the iPhone and iPad app — the shell and the screens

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
- 21 unit tests: one key through every retry, a double and a late second press, a decision that waits while another memo is
  decided, a refusal that keeps the remark, the code, a removed phone, the lock at 59 and 60 seconds, search, connecting,
  plural forms.
- 27 journeys on an iPhone 17 and the same 27 on an iPad Pro 11-inch, with the system's accessibility check on the main
  screens in light and dark, the largest text, and a mirrored layout. Pictures of each screen were compared with the boards.
- The Release build, and the string catalog against the code.

The journeys found four faults, now fixed: closing the sheet took the "done" page off the screen; "Open next" stayed empty;
a second press after the reply made a new decision; fields of several lines had no name for VoiceOver. The `ios` workflow
itself has not run yet: it runs on a pull request.

## Different from the boards
- The back button is the system's round arrow, without "Memos" beside it.
- Choosing a person is part of the sheet, not a page of its own.
- The iPad's list column is 320 points wide, not 360: iPadOS decides it. "Sent back yesterday" takes a line of its own.
- Words the boards do not have, to settle with the Android app: the "done" pages of the other decisions, the questions
  before Withdraw, Resubmit, Sign out and Erase, "Has it now", "This memo could not be loaded", "The document could not
  be loaded", "That code is not right. Try the one showing now."

## Open
- `Update` has no store page to open yet.
- A phone without a passcode opens without a check (E05 decides).
- Attachments are shown by the system's viewer, which needs a plain file while it is open (protected, erased on close)
  and has a share button. With MemoCore they are read from the encrypted copy instead.
- The Release build also shows made-up data until MemoCore is connected. It goes to nobody before that.
- Not tried: the camera (a simulator has none), real Face ID, real phones, a server.

## For the next task
- MemoCore (45414d60) links on the Mac and its 50 iOS tests pass. Merge lane 2's branch, add the Gradle build phase, write
  the four Apple parts and a `MemoService` over `MemoCore`; the screens stay. Then the workflow needs Java, the Android SDK
  and `shared/**` in its paths.
- `iPhone`'s own name is hidden from apps since iOS 16, so "Farhana's iPhone" has to be put together by the connect page.
