# Android app

The Memo & Meetings app for Android phones and tablets, in Jetpack Compose, on the shared core (`shared/core`). Boards: `docs/design/mobile/`.

```sh
export ANDROID_HOME=…   # platform android-37.0, build-tools 36.0.0
./gradlew -p mobile :android:testDebugUnitTest :android:assembleDebug
```
