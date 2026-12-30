#!/bin/sh
# Pre-commit ktlint over the staged Kotlin files only ({staged_files} from lefthook); CI still runs the full
# `ktlintCheck`. It runs the ktlint CLI the build resolves (`ktlintCli` in backend/build.gradle.kts): the version
# `ktlintCheck` uses (gradle/libs.versions.toml), with its graph locked in backend/gradle.lockfile, and the same rules
# (ktlint's defaults; an .editorconfig would apply to both). Gradle is asked for the classpath only the first time and
# when the versions or the lock change, so a commit costs seconds, not a Gradle build.
set -eu

# Only the files `ktlintCheck` covers: the Kotlin projects in settings.gradle.kts and mobile/settings.gradle.kts, without
# build output (memo.quality) or the generated jOOQ classes (backend/build.gradle.kts).
for f; do
  shift
  case "$f" in
    */build/* | backend/src/main/jooq/*) ;;
    backend/* | mobile/* | shared/* | perf/*) set -- "$@" "$f" ;;
  esac
done
[ "$#" -gt 0 ] || exit 0

cache=build/ktlint-cli.classpath # the root build/ is git-ignored
key=$(cat gradle/libs.versions.toml backend/gradle.lockfile | git hash-object --stdin)
sep=:
[ "${OS:-}" = Windows_NT ] && sep=';'

classpath() {
  [ -f "$cache" ] && [ "$(head -n 1 "$cache")" = "$key" ] || return 1
  cp=
  set -f
  IFS='
'
  for jar in $(tail -n +2 "$cache"); do
    [ -f "$jar" ] || return 1 # the Gradle cache was cleaned
    cp="$cp${cp:+$sep}$jar"
  done
  unset IFS
  set +f
  [ -n "$cp" ]
}

if ! classpath; then
  unset IFS
  set +f
  mkdir -p build
  ./gradlew --quiet :backend:printKtlintCliClasspath > "$cache.gradle"
  jars=$(tr -d '\r' < "$cache.gradle" | grep '\.jar$')
  rm -f "$cache.gradle"
  printf '%s\n%s\n' "$key" "$jars" > "$cache"
  classpath || { echo "ktlint-staged: no ktlint classpath from Gradle" >&2; exit 1; }
fi

exec "${JAVA_HOME:+$JAVA_HOME/bin/}java" -cp "$cp" com.pinterest.ktlint.Main --relative "$@"
