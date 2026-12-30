# E02 App foundations — test plan

| Layer | What | Where |
|---|---|---|
| Core, common | Connecting, tokens, confirming, lists, decisions, documents, saved memos, the vault, due words, against a made-up server and phone | `shared/core/src/commonTest`; on the JVM in CI, on the iOS simulator on the Mac |
| Core, JVM | Real P-256 and AES-256-GCM; 50 MB measured | `shared/core/src/jvmTest` |
| Android, Robolectric | Each screen in its states, light, dark, large text and right to left | `mobile/android/src/test` |
| Android, emulator | Keystore keys, the app lock, the PDF viewer; the journey against a real server once E01 is on the branch | `mobile/android/src/androidTest` |

**Not covered here:** real notifications (E04), MASTG checks (E05), the owner's phones (E05).
