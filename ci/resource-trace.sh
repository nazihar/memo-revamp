#!/usr/bin/env bash
# The runner's memory and disk once a minute, printed into the step's own log (ci.yml, backend tests and e2e): a runner
# that runs out of either is shut down without reports ("The runner has received a shutdown signal", PR #404), and the
# live log is then all that is left. One line: used/available memory and swap in MiB, free disk on / in GiB, the three
# largest processes by resident memory.
#   ci/resource-trace.sh & tracer=$!; trap 'kill "$tracer"' EXIT
# Stops on TERM at once (its sleep too, so nothing holds the step's output open) or within a minute of its parent shell.
set -u
parent=$PPID
sleeper=
trap 'kill $sleeper 2>/dev/null; exit 0' TERM INT
while kill -0 "$parent" 2>/dev/null; do
  mem=$(free -m | awk '/^Mem:/ {printf "mem %s used %s avail", $3, $7} /^Swap:/ {printf ", swap %s", $3}')
  disk=$(df -BG --output=avail / | awk 'NR==2 {gsub(/ /, ""); print $0}')
  top=$(ps -eo rss=,comm= --sort=-rss | head -3 | awk '{printf "%s %dM; ", $2, $1 / 1024}')
  echo "[resources $(date -u +%H:%M:%S)] $mem, disk / ${disk} free; $top"
  sleep 60 & sleeper=$!
  wait "$sleeper"
done
