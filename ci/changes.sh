#!/usr/bin/env bash
# Which jobs of the PR stage a pull request needs (ci.yml, `changes`). Reads the changed paths, one per line, on stdin and
# prints code=, backend= and web= (true or false) for $GITHUB_OUTPUT; the paths that decided it go to stderr.
#   git diff --name-only --no-renames HEAD^1 HEAD | ci/changes.sh
#   gh pr diff 307 --name-only | ci/changes.sh      # try the rules on a pull request
#
# - docs/ and Markdown are no job's input: a pull request of nothing else runs the docs job only.
# - Backend: the Gradle build (its sources, build logic, version catalog, wrapper, detekt and SpotBugs config).
# - Web: web/ and the pnpm workspace files. The backend test that reads web/src/i18n/messages (ApprovalWordingTest) has a
#   web twin (approval-wording.test.ts), so the catalogues are web-only.
# - Every other path counts for both: contracts/ (the backend's contract test and the web client's drift check),
#   deploy/ (read by backend tests and the e2e stack), .github/, ci/, scripts/ and anything not listed here.
# e2e, security and images run for every pull request with code, whichever of backend and web it needs.
set -euo pipefail

DOCS='^docs/|\.md$'
BACKEND='^(backend|shared|perf|build-logic|config|gradle)/|^(gradlew|gradlew\.bat|gradle\.properties|settings-gradle\.lockfile|[^/]+\.gradle\.kts)$'
WEB='^web/|^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.node-version)$'

code=false backend=false web=false
while IFS= read -r path || [ -n "$path" ]; do
  path=${path%$'\r'}
  [ -n "$path" ] || continue
  if [[ $path =~ $DOCS ]]; then
    echo "docs     $path" >&2
    continue
  fi
  code=true
  if [[ $path =~ $BACKEND ]]; then
    backend=true
    echo "backend  $path" >&2
  elif [[ $path =~ $WEB ]]; then
    web=true
    echo "web      $path" >&2
  else
    backend=true web=true
    echo "both     $path" >&2
  fi
done

printf 'code=%s\nbackend=%s\nweb=%s\n' "$code" "$backend" "$web"
