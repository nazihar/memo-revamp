#!/usr/bin/env bash
# The tests on a running emulator or phone (mobile/android/src/androidTest). The journeys among them (E05 T3) need a memo
# server on this computer: `ci/e2e-stack.sh start` first. The phone reaches it as its own localhost:8080.
#   ci/android-emulator-tests.sh [log file]
set -euo pipefail
cd "$(dirname "$0")/.."
# The phone's own log, from before the first test: once its connection is lost, nothing can be asked any more.
[ -z "${1:-}" ] || adb logcat -v threadtime >"$1" 2>&1 &

secret() { sed -n "s/^$1=//p" deploy/compose/.env; }
# Made by scripts/dev.mjs for this one server; hidden in GitHub's log all the same.
password=$(secret MEMO_DEMO_PASSWORD) authenticator=$(secret MEMO_DEMO_TOTP_SECRET)
[ -z "${GITHUB_ACTIONS:-}" ] || printf '::add-mask::%s\n' "$password" "$authenticator"

# Typing comes from the tests. The keyboard on the screen would open late on a slow machine and move what is pressed next.
adb shell settings put secure show_ime_with_hard_keyboard 0
adb reverse tcp:8080 tcp:8080
argument=-Pandroid.testInstrumentationRunnerArguments
./gradlew -p mobile :android:connectedDebugAndroidTest --console=plain \
  "$argument.demoPassword=$password" "$argument.demoAuthenticator=$authenticator"
