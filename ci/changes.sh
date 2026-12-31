#!/usr/bin/env bash
# Which jobs of the PR stage a pull request needs (ci.yml, `changes`). Reads the changed paths, one per line, on stdin and
# prints code=, backend=, web= and mobile= (true or false) for $GITHUB_OUTPUT; the paths that decided it go to stderr.
#   git diff --name-only --no-renames HEAD^1 HEAD | ci/changes.sh
#   gh pr diff 307 --name-only | ci/changes.sh      # try the rules on a pull request
#
# - docs/ and Markdown are no job's input: a pull request of nothing else runs the docs job only.
# - Mobile: the phone apps' own build (mobile/ and shared/core/, ADR-0091). mobile/ios/ has its own workflow.
# - Backend: the Gradle build (its sources, build logic, version catalog, wrapper, detekt and SpotBugs config).
# - Web: web/ and the pnpm workspace files. The backend test that reads web/src/i18n/messages (ApprovalWordingTest) has a
#   web twin (approval-wording.test.ts), so the catalogues are web-only.
# - The version catalog, build logic, wrapper and detekt's rules are the mobile build's too. So are the web's English
#   catalogue and the backend's list of notifications: the Android app takes its notification sentences from the one, and
#   a test of it reads the other. And the phones' sign-in on the server, which the emulator journeys go through.
# - Every other path counts for all: contracts/ (the backend's contract test and the web client's drift check),
#   deploy/ (read by backend tests and the e2e stack), .github/, ci/, scripts/ and anything not listed here.
# security runs for every pull request with code; e2e and images for every one that changes the backend or the web.
set -euo pipefail

DOCS='^docs/|\.md$'
IOS='^mobile/ios/'
MOBILE='^(mobile|shared/core)/'
BACKEND='^(backend|shared|perf|build-logic|config|gradle)/|^(gradlew|gradlew\.bat|gradle\.properties|settings-gradle\.lockfile|[^/]+\.gradle\.kts)$'
WEB='^web/|^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.node-version)$'
ALSO_MOBILE='^(build-logic|gradle|config/detekt)/|^gradlew$|^web/src/i18n/messages/en\.json$|/com/memo/notification/Notifications\.kt$|^backend/src/main/.*/com/memo/identity/app/'

code=false backend=false web=false mobile=false
while IFS= read -r path || [ -n "$path" ]; do
  path=${path%$'\r'}
  [ -n "$path" ] || continue
  if [[ $path =~ $DOCS ]]; then
    echo "docs     $path" >&2
    continue
  fi
  code=true
  if [[ $path =~ $ALSO_MOBILE ]]; then
    mobile=true
    echo "mobile   $path" >&2
  fi
  if [[ $path =~ $IOS ]]; then
    echo "ios      $path" >&2
  elif [[ $path =~ $MOBILE ]]; then
    mobile=true
    echo "mobile   $path" >&2
  elif [[ $path =~ $BACKEND ]]; then
    backend=true
    echo "backend  $path" >&2
  elif [[ $path =~ $WEB ]]; then
    web=true
    echo "web      $path" >&2
  else
    backend=true web=true mobile=true
    echo "all      $path" >&2
  fi
done

printf 'code=%s\nbackend=%s\nweb=%s\nmobile=%s\n' "$code" "$backend" "$web" "$mobile"
