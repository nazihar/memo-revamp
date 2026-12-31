---
status: accepted
date: 2026-12-30
deciders: Product owner (phase 6 overview approved 2026-12-30), Claude (agent)
---

# 0093 — Sending push notifications, and who holds the keys (extends ADR-0030)

## Context and problem statement
ADR-0030 fixed a push payload without content and left the sending to Phase 6. Apple and Google deliver only for whoever holds the app's keys, and memo runs on the customer's own servers. A removed phone should also learn of it soon.

## Considered options
1. Each installation sends straight to Apple (APNs) and Google (FCM) with keys in its own configuration
2. Everything through Firebase, iOS too
3. A relay run by the app's publisher, which alone holds the keys
4. No push: the apps poll

## Decision outcome
Option 1.
- iOS goes straight to Apple, so no Google code or account is involved for iPhones. Android has no way around FCM for a normal app.
- No new library: both are HTTP calls with a signed token, which the JDK and Nimbus (already here) do.
- Android is addressed by Firebase installation ID. Registration tokens are deprecated.
- Messages carry a count or "contact your server". The second one never orders anything: the app asks its own server, and only that answer erases.
- Keys are files that the operator mounts. Without them everything else works and nothing is sent.

### Consequences
- Good: no third party sees who gets what, no service of ours to run, and an installation without internet access simply has no push.
- Bad: an installation needs the publisher's keys, or its own build of the app under its own accounts. Who publishes the app is asked before the first client; if one publisher serves several customers, option 3 is worth another look, and only the two clients change.
- Bad: iOS may delay a background message or drop it, so removal still relies on the phone's own time limit.

### Confirmation
`PushIT`, `PushClientsTest`.

## More information
Accessed 2026-12-30:
- https://firebase.google.com/docs/cloud-messaging/migrate/tokens-to-fids
- https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages
- https://firebase.google.com/docs/cloud-messaging/scale-fcm
- https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns
- https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns
- https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
