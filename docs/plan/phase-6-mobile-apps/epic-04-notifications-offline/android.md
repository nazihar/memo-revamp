# E04 Notifications and offline reading — the Android part

**Built:** the Notifications tab and its settings, saved memos (ADR-0092), erasing on sign-out, removal and after the saved days.

**Waits for push** (E04's server side and a free Firebase project from the owner)
- "Allowing notifications" (board 10) and "Notifications on this phone" (board 9).
- Registering the phone's push address, and opening the app from "You have n new items".

**Acceptance for what waits**
- Given a notification, when it arrives, then it holds a count and nothing about a memo.
- Given the organisation switched push off, when the settings open, then the switch is not offered.
