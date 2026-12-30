# E02 App foundations — test plan

| Layer | What | Where |
|---|---|---|
| Core, common | Connecting, tokens, confirming, lists, decisions, documents, saved memos, the vault, due words, against a made-up server and phone | `shared/core/src/commonTest`; on the JVM in CI, on the iOS simulator on the Mac |
| Core, JVM | Real P-256 and AES-256-GCM; 50 MB measured | `shared/core/src/jvmTest` |
| Android, Robolectric | Each screen in its states, light, dark, large text and right to left | `mobile/android/src/test` |
| Android, emulator | The app starts; Keystore keys; a PDF drawn from an encrypted file. Android 10 and 16, in CI | `mobile/android/src/androidTest` |
| Core, real server | The whole way from connecting to removal against E01's server; run by hand on 2026-12-30, script and test in the project's files (`mobile-apps/real-server-check/`) | See `log/T04.md` |

**Not covered here:** the Android screens against a real server (E05's journey), real notifications (E04), MASTG checks (E05), the owner's phones (E05).
