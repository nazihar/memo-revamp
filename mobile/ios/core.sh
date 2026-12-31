#!/bin/bash
# What Xcode runs before it compiles the app: links the shared core (shared/core) for this build, and takes the words of
# the notifications from the web's catalog, so that a notification says the same on the web and on every device.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"

# Xcode does not read the shell's profile.
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$PATH:/opt/homebrew/bin"
if [ -z "${JAVA_HOME:-}" ] && ! java -version > /dev/null 2>&1; then
  JAVA_HOME="$(/usr/libexec/java_home 2> /dev/null || echo /opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home)"
  export JAVA_HOME
fi

"$root/gradlew" -p "$root/mobile" --quiet :core:embedAndSignAppleFrameworkForXcode

folder="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
mkdir -p "$folder"
/usr/bin/python3 - "$root/web/src/i18n/messages/en.json" "$folder/notification-words.json" << 'PY'
import json, sys
words = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = "notificationKinds."
kinds = {key[len(prefix):]: text for key, text in words.items() if key.startswith(prefix)}
if not kinds:
    sys.exit("error: no notification words in " + sys.argv[1])
json.dump(kinds, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, sort_keys=True)
PY
