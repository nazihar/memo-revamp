# E04 Notifications and offline reading — the Android part

The server's side and the contract are in `design.md` and ADR-0093.

## How it works
- **Asking:** "Know when something needs you?" (board 10) comes once for each person, after the fingerprint page and before Android's own question. The switch on You (board 9) is there afterwards. Neither is shown when the server's `pushAvailable` is false, the phone has no Google Play services, or the build has no `google-services.json`.
- **Android said no:** the switch says "Turned off in your phone's settings", and touching it opens them. These words are not in the drawings.
- **The address** is the Firebase installation ID. The app asks for it at every start and return while the person wants notifications, and each answer goes to the server (`Push.register`). A failed one is repeated at the next start.
- **News** is shown by Android from the message alone. Touching it opens the Notifications tab. Coming into the app clears it.
- **Check** renews the sign-in (`Push.check`). Only the own server's `invalid_grant` erases the phone, so a forged message does nothing. This works while the phone is locked; the saved memos cannot be read then.
- **Turning off** tells the server first. If that fails, the switch stays on and says why.
- **Signing out** forgets the answer, so the next person is asked.

## Acceptance
- Given a new sign-in, when the person says "Not now", then Google is never asked for an address.
- Given a notification, when it is touched, then the Notifications tab opens.
- Given a removed phone that lies locked, when the check arrives, then its sign-in and its saved memos are gone.
- Given a locked phone, when anything asks for the key to the saved memos, then it is refused, and the memos are there again after unlocking.

## Not checked yet
Real messages: they need the owner's Firebase project. Until then the tests use a line of their own.
