# E05 T2 to T5 — iPhone and iPad: fixes, journeys, removal, accessibility (2026-12-31)

- **`ServerTests`** runs on simulators on the Mac (`mobile/ios/test.sh server`), with the simulator's own Keychain, Secure Enclave
  keys and files, against the server of `ci/e2e-stack.sh`. People at a computer are played over the web's addresses
  (`Colleague`); the page "Connect this phone?" is the real one.
  1. Connect, turn Face ID on, read an attachment, return with a reason; the author sends version 2; approve while the server's
     answer is lost; "Try again" confirms the one approval; sign out.
  2. Offline: the memo and its file open from the device, and no file of the app holds the subject in plain text. Then the device
     is removed on the web: at its next contact its saved files are gone, and of its secrets only the note that it was signed out
     is left. `OnDisk` looks at the folder and the Keychain from outside the app.
  3. With the server's Word converter (`E2E_DOCUMENTS=1`, 2027-01-02): a Word document of two pages opens, is approved, and the
     signed copy opens with its cover page and the document behind it. Passed on iPhone and iPad.
- **`Line`** is the app's connection, which the test can cut or let lose one answer.
- **Without contact:** tested in the core with a moved clock, as for Android.
- **Accessibility:** Apple's own audit now runs on every kind of page, in GitHub's checks too. Largest text, dark and mirrored
  layouts had their journeys already. VoiceOver itself cannot be run by a test: a person does that in T6.
- **Fixed from the review (T2):** a document's text can no longer be copied, shared or searched for; a device key that is gone
  is an error and no crash (`AppleDeviceKey.sign` may return null); the privacy file.
- **Found and fixed on the way:** after signing out, the app could say "This phone was signed out" as if someone had removed it,
  because a call on its way failed (`MemoService.ended`); letters of a hint showed behind the boxes for the code; the Back button
  of the search was too small to press well; `Steps.tsx` and `steps.ts` in the web were one file to a Mac.
- **For the next one:** a synchronous test with `now { }`: an asynchronous one that stops at a failure hangs. Nobody can sign in
  more than ten times in a quarter of an hour, so repeated runs have to wait.
- **Not tried:** a real Face ID with its bound key, the camera, real devices.
- **Other companies' keyboards** (2027-01-02): refused in the app, as the owner chose. Tried with a keyboard made for it on a
  simulator: without the change it shows in memo, with it Apple's does, also right after an app that uses the other one. Not
  tried: the sign-in page, which is the system's window.
