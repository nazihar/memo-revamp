#!/bin/bash
# Builds the app and runs its checks on simulators; the ios workflow runs the same script.
#   mobile/ios/test.sh iphone     unit tests and journeys on an iPhone
#   mobile/ios/test.sh ipad       journeys on an iPad
#   mobile/ios/test.sh server     journeys on both against a real server on this computer: `ci/e2e-stack.sh start`, then
#                                 `pnpm build:e2e && pnpm preview` in web/ (MEMO_SERVER for another address);
#                                 with E2E_DOCUMENTS=1 for both scripts a Word document too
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

ready() { # ready <name>: starts the newest simulator of that name, waits until it has started, and prints its id
  # Without this a new simulator goes through its first start while the tests run, and the test tool loses the app.
  local id
  id="$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = [([int(n) for n in re.findall(r"\d+", runtime)[:2]], -len(runtime), device["udid"])
         for runtime, devices in json.load(sys.stdin)["devices"].items() if "SimRuntime.iOS" in runtime
         for device in devices if device["name"] == sys.argv[1]]
print(max(found)[2] if found else "")' "$1")"
  [ -n "$id" ] || { echo "There is no simulator called $1" >&2; return 1; }
  xcrun simctl bootstatus "$id" -b >&2
  echo "$id"
}

sync() { # sync <catalog>: brings a catalog in line with the words in the code
  run strings -configuration Release -destination "generic/platform=iOS Simulator" build
  local data=()
  while IFS= read -r file; do data+=(--stringsdata "$file"); done < <(find "$out/derived/Build/Intermediates.noindex/Memo.build/Release-iphonesimulator/Memo.build" -path "*arm64*" -name "*.stringsdata")
  xcrun xcstringstool sync "$1" "${data[@]}"
}

case "${1:-}" in
  iphone)
    device="$(ready "${MEMO_IPHONE:-iPhone 17}")"
    run iphone -destination "id=$device" -resultBundlePath "$out/iphone-$(date +%s).xcresult" test
    ;;
  ipad)
    device="$(ready "${MEMO_IPAD:-iPad Pro 11-inch (M5)}")"
    run ipad -destination "id=$device" -resultBundlePath "$out/ipad-$(date +%s).xcresult" -only-testing:MemoUITests test
    ;;
  server)
    env="${MEMO_ENV:-../../deploy/compose/.env}"
    # What starts with TEST_RUNNER_ reaches the tests, without it.
    TEST_RUNNER_MEMO_DEMO_PASSWORD="$(sed -n 's/^MEMO_DEMO_PASSWORD=//p' "$env")"
    TEST_RUNNER_MEMO_DEMO_TOTP_SECRET="$(sed -n 's/^MEMO_DEMO_TOTP_SECRET=//p' "$env")"
    export TEST_RUNNER_MEMO_DEMO_PASSWORD TEST_RUNNER_MEMO_DEMO_TOTP_SECRET
    [ -z "${E2E_DOCUMENTS:-}" ] || export TEST_RUNNER_MEMO_DOCUMENTS=1
    export TEST_RUNNER_MEMO_SERVER="${MEMO_SERVER:-http://localhost:4173}"
    for name in "${MEMO_IPHONE:-iPhone 17}" "${MEMO_IPAD:-iPad Pro 11-inch (M5)}"; do
      device="$(ready "$name")"
      xcrun simctl uninstall "$device" com.memo.app 2> /dev/null || true
      run server -destination "id=$device" -resultBundlePath "$out/server-$(date +%s).xcresult" -only-testing:MemoUITests/ServerTests test
    done
    ;;
  strings) sync Memo/Localizable.xcstrings ;;
  release)
    copy="$out/Localizable.xcstrings"
    cp Memo/Localizable.xcstrings "$copy"
    sync "$copy"
    diff Memo/Localizable.xcstrings "$copy" > /dev/null || { echo "The string catalog is out of date: run mobile/ios/test.sh strings and commit it."; exit 1; }
    SIGN=NO run release -configuration Release -destination "generic/platform=iOS" build
    ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
