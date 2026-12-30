#!/bin/bash
# Builds the app and runs its checks on simulators; the ios workflow runs the same script.
#   mobile/ios/test.sh iphone     unit tests and journeys on an iPhone
#   mobile/ios/test.sh ipad       journeys on an iPad
#   mobile/ios/test.sh release    the build that people get, and the string catalog being up to date
#   mobile/ios/test.sh strings    adds new wording to the string catalog (run it after changing words)
set -euo pipefail
cd "$(dirname "$0")"
out="${MEMO_IOS_OUT:-build}"
mkdir -p "$out"

run() { # run <log name> <xcodebuild arguments>: the whole log goes to a file, the problems to the screen
  local log="$out/$1.log"
  shift
  if ! xcodebuild -project Memo.xcodeproj -scheme Memo -derivedDataPath "$out/derived" CODE_SIGNING_ALLOWED="${SIGN:-YES}" "$@" > "$log" 2>&1; then
    grep -E "error:|✘|Test Case .* failed|AUDIT|FAILED" "$log" | sort -u | head -60
    echo "The whole log: $log"
    return 1
  fi
  grep -E "^\*\*|Executed [1-9]|Test run with" "$log" | sort -u
}

sync() { # sync <catalog>: brings a catalog in line with the words in the code
  run strings -configuration Release -destination "generic/platform=iOS Simulator" build
  local data=()
  while IFS= read -r file; do data+=(--stringsdata "$file"); done < <(find "$out/derived/Build/Intermediates.noindex/Memo.build/Release-iphonesimulator/Memo.build" -path "*arm64*" -name "*.stringsdata")
  xcrun xcstringstool sync "$1" "${data[@]}"
}

case "${1:-}" in
  iphone) run iphone -destination "platform=iOS Simulator,name=${MEMO_IPHONE:-iPhone 17}" -resultBundlePath "$out/iphone-$(date +%s).xcresult" test ;;
  ipad) run ipad -destination "platform=iOS Simulator,name=${MEMO_IPAD:-iPad Pro 11-inch (M5)}" -resultBundlePath "$out/ipad-$(date +%s).xcresult" -only-testing:MemoUITests test ;;
  strings) sync Memo/Localizable.xcstrings ;;
  release)
    copy="$out/Localizable.xcstrings"
    cp Memo/Localizable.xcstrings "$copy"
    sync "$copy"
    diff Memo/Localizable.xcstrings "$copy" > /dev/null || { echo "The string catalog is out of date: run mobile/ios/test.sh strings and commit it."; exit 1; }
    SIGN=NO run release -configuration Release -destination "generic/platform=iOS" build
    ;;
  *) sed -n '2,7p' "$0"; exit 2 ;;
esac
