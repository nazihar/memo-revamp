#!/usr/bin/env bash
# The parts of the Android SDK the phone apps' build needs (mobile/), at the versions of gradle/libs.versions.toml. A
# hosted runner has the SDK and its licences accepted, but not every platform. Finds the SDK by ANDROID_HOME.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?ANDROID_HOME is not set}"
version() { sed -n "s/^$1 = \"\(.*\)\"$/\1/p" gradle/libs.versions.toml; }
platform="platforms;android-$(version android-compile-sdk).$(version android-compile-minor)"
sdkmanager=$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager
[ -x "$sdkmanager" ] || { echo "no sdkmanager in $ANDROID_HOME/cmdline-tools/latest" >&2; exit 1; }
"$sdkmanager" --install "$platform" "build-tools;36.0.0" >/dev/null
echo "$platform is installed"
