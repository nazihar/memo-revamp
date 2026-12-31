# E04 Notifications and removal, server side — design

> Decision: ADR-0093. This file is the contract the two apps build against. The notifications tab uses the addresses that exist already (`/api/v1/me/notifications…`). Saved memos and erasing are the apps' own work (E04 in lanes 2 and 3); `savedMemoDays` comes from `GET /api/v1/app/device`.

## 1. Registering for push

- `PUT /api/v1/app/device/push` with `{address}` answers 204. Call it after connecting, whenever the system gives a new address, and at the first start of each week.
- `DELETE /api/v1/app/device/push` answers 204: the person refused notifications in the phone's settings.
- `GET /api/v1/app/device` also answers `pushAvailable`: this installation can send to this platform and the organisation allows it. When false, the app does not ask for permission.

| Platform | `address` |
|---|---|
| Android | The Firebase **installation ID** (`onRegistered`, `firebase-messaging` 25.1.2 or later with `firebase_messaging_installation_id_enabled`). Not a registration token: Google deprecated those |
| iOS | The APNs device token, hexadecimal. No Firebase in the iOS app |

Up to 512 characters of `A-Z a-z 0-9 _ : . -`; no fixed length is assumed.

## 2. What is sent

Two messages, and neither says what happened, where, or to whom.

| | NEWS | CHECK |
|---|---|---|
| Says | "You have n new items", n being the person's unread notifications | Nothing visible: "contact your server" |
| iOS | `alert`, priority 10, `apns-collapse-id: news`, badge n | `background`, priority 5, `{"aps":{"content-available":1},"memo":"check"}` |
| Android | `notification` with tag `news`, channel `news`, count n, visibility `PRIVATE`, priority `HIGH` | `data` `{"memo":"check"}`, priority `HIGH` |
| Kept by Apple or Google | 1 day | 28 days on Android, 30 on iOS |

- **CHECK is a hint, not an order.** The app renews its token. Only `invalid_grant` from its own server makes it erase itself (E01 design §2). A forged CHECK therefore erases nothing.
- Opening NEWS opens the notifications tab, which then fetches.
- The text is in the person's language, else the organisation's.

## 3. When NEWS is sent

When an in-app notification is written, and all of these hold:
1. the installation has a key for the phone's platform,
2. the organisation allows phone notifications (`security.app.push`, on by default),
3. the person has not switched the category off for phones. Security notices cannot be switched off.

Each notice asks for a message 10 seconds later; a phone told since then is not told again unless the count has grown. The count is read when it is sent; at zero nothing is sent.

## 4. When CHECK is sent

When a device ends for any reason (E01 design §4). Its address is kept only until the message is accepted or refused, then deleted.

iOS delivers background messages when it sees fit, and not to an app the person has force-closed. So the message only makes erasing quicker. The guarantee stays with the phone: it erases at its next contact, or by itself once the saved period ends.

## 5. Answers from Apple and Google

| Answer | We |
|---|---|
| 200 | Done |
| FCM 404 `UNREGISTERED`, FCM 400 naming the field `message.fid`; APNs 410, 400 `BadDeviceToken` or `DeviceTokenNotForTopic` | Delete the address, unless the phone registered a new one meanwhile |
| 429, 5xx, no connection | Retry with the jobs' backoff, 5 attempts |
| Anything else (a wrong key, a wrong topic) | Give up, log the reason and count it; the address stays |

Metric: `memo.push.sent` by platform, message and outcome. Logs name the device id, never the address.

## 6. Settings of an installation

| Setting | Value |
|---|---|
| `MEMO_PUSH_FCM_CREDENTIALS_FILE` | Path of the Firebase service account file |
| `MEMO_PUSH_APNS_KEY_FILE`, `…_KEY_ID`, `…_TEAM_ID`, `…_TOPIC` | Apple's signing key (`.p8`), its id, the team, the app's bundle id |
| `MEMO_PUSH_APNS_SANDBOX` | `true` for development builds |

Each platform is on only when its settings are complete. A setting that is present but unreadable stops the start. The server needs to reach `fcm.googleapis.com`, `oauth2.googleapis.com` and `api.push.apple.com` on port 443.

## 7. Data (`notification/V5`)

`notification_push_target`: device id, person, platform, address, when registered, when and of how many items it was last told, when ended. Forced RLS. An address belongs to one device: registering it again moves it.

## 8. Web

- Notification settings: a **Phone** column beside "In memo" and "Email", shown when the person has a phone that can get them.
- Security settings, "Phones and tablets": "Notifications on phones" on or off.
